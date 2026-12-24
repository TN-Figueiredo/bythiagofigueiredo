import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

type Row = Record<string, unknown>
type Click = { id: string; link_id: string; site_id: string; clicked_at: string }
type Metric = Row & { link_id: string; date: string; clicks: number; hourly_clicks: Record<string, number> }

// Dublê com estado: marca, cliques e métricas diárias sobrevivem entre rodadas.
const db = {
  watermarks: [] as { id: string; last_processed_at: string }[],
  clicks: [] as Click[],
  metrics: new Map<string, Metric>(),
  wmReadError: null as null | { message: string },
  wmWriteError: null as null | { message: string },
  clickFilters: [] as [string, string][],
  metricWrites: 0,
  maxRows: 1000, // teto do PostgREST (supabase/config.toml)
  clickOrders: [] as string[],
}

const mockRpc = vi.fn()
// O import da rota sobe para o topo do arquivo: estes precisam existir antes dele.
const { recordCronSuccess, recordCronFailure } = vi.hoisted(() => ({
  recordCronSuccess: vi.fn(),
  recordCronFailure: vi.fn(),
}))

function watermarkTable() {
  const read = (rows: typeof db.watermarks) => {
    if (db.wmReadError) return { data: null, error: db.wmReadError }
    if (rows.length > 1) return { data: null, error: { message: 'multiple rows returned' } }
    return { data: rows[0] ?? null, error: null }
  }
  return {
    select: () => ({
      single: async () => read(db.watermarks),
      eq: (_col: string, id: string) => ({
        maybeSingle: async () => read(db.watermarks.filter((w) => w.id === id)),
      }),
    }),
    upsert: async (row: { id: string; last_processed_at: string }) => {
      if (db.wmWriteError) return { error: db.wmWriteError }
      db.watermarks = [...db.watermarks.filter((w) => w.id !== row.id), row]
      return { error: null }
    },
  }
}

// Os valores de teste têm todos o mesmo formato ISO, então comparar texto vale.
function clicksQuery() {
  const tests: ((c: Click) => boolean)[] = []
  let limit = db.maxRows
  const query = {
    gt(col: string, v: string) {
      db.clickFilters.push(['gt', v])
      tests.push((c) => c[col as 'clicked_at'] > v)
      return query
    },
    gte(col: string, v: string) {
      db.clickFilters.push(['gte', v])
      tests.push((c) => c[col as 'clicked_at'] >= v)
      return query
    },
    lte(col: string, v: string) {
      tests.push((c) => c[col as 'clicked_at'] <= v)
      return query
    },
    or(expr: string) {
      const m = /^clicked_at\.gt\."([^"]+)",and\(clicked_at\.eq\."([^"]+)",id\.gt\.([^)]+)\)$/.exec(expr)
      if (!m) throw new Error(`filtro or inesperado: ${expr}`)
      const [, after, at, id] = m as unknown as [string, string, string, string]
      tests.push((c) => c.clicked_at > after || (c.clicked_at === at && c.id > id))
      return query
    },
    order: (col: string) => {
      db.clickOrders.push(col)
      return query
    },
    limit(n: number) {
      limit = Math.min(n, db.maxRows)
      return query
    },
    then(resolve: (r: { data: Click[]; error: null }) => unknown) {
      const data = db.clicks
        .filter((c) => tests.every((t) => t(c)))
        .sort((a, b) => a.clicked_at.localeCompare(b.clicked_at) || a.id.localeCompare(b.id))
        .slice(0, limit)
      return Promise.resolve({ data, error: null }).then(resolve)
    },
  }
  return query
}

vi.mock('../../../lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({
    from: (table: string) => {
      if (table === 'link_aggregation_watermark') return watermarkTable()
      if (table === 'link_clicks') return { select: clicksQuery }
      if (table === 'link_daily_metrics') {
        return {
          upsert: async (rows: Metric[]) => {
            db.metricWrites++
            for (const r of rows) db.metrics.set(`${r.link_id}:${r.date}`, r)
            return { error: null }
          },
        }
      }
      return {}
    },
    rpc: mockRpc,
  }),
}))

vi.mock('../../../src/lib/cron-health', () => ({ recordCronSuccess, recordCronFailure }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

vi.stubEnv('CRON_SECRET', 'test-secret')

import { GET } from '../../../src/app/api/cron/links-aggregate-metrics/route'

let seq = 0
function click(clicked_at: string): Click {
  seq++
  return { id: String(seq).padStart(8, '0'), link_id: 'l1', site_id: 's1', clicked_at }
}

async function run(now: string) {
  vi.setSystemTime(new Date(now))
  const res = await GET(
    new Request('http://localhost/api/cron/links-aggregate-metrics', {
      headers: { authorization: 'Bearer test-secret' },
    }),
  )
  return { status: res.status, body: await res.json() }
}

const day = (date: string) => db.metrics.get(`l1:${date}`)
const mark = () => db.watermarks.find((w) => w.id === 'singleton')?.last_processed_at

describe('GET /api/cron/links-aggregate-metrics', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    mockRpc.mockResolvedValue({ data: true, error: null })
    db.watermarks = [
      { id: 'singleton', last_processed_at: '2026-05-10T09:00:00.000Z' },
      { id: 'linktree', last_processed_at: '2026-05-10T09:00:00.000Z' },
    ]
    db.clicks = []
    db.metrics = new Map()
    db.wmReadError = null
    db.wmWriteError = null
    db.clickFilters = []
    db.metricWrites = 0
    db.maxRows = 1000
    db.clickOrders = []
    seq = 0
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns 401 without valid CRON_SECRET', async () => {
    const res = await GET(
      new Request('http://localhost/api/cron/links-aggregate-metrics', {
        headers: { authorization: 'Bearer wrong' },
      }),
    )
    expect(res.status).toBe(401)
  })

  it('acquires cron lock before processing', async () => {
    await run('2026-05-10T12:00:00.000Z')
    expect(mockRpc).toHaveBeenCalledWith('cron_try_lock', expect.any(Object))
  })

  it('keeps earlier hours of the day when a later run sees new clicks', async () => {
    db.clicks = [click('2026-05-10T10:00:00.000Z'), click('2026-05-10T10:30:00.000Z')]
    await run('2026-05-10T10:45:00.000Z')
    db.clicks.push(click('2026-05-10T11:00:00.000Z'))
    await run('2026-05-10T11:45:00.000Z')

    expect(day('2026-05-10')?.clicks).toBe(3)
    expect(day('2026-05-10')?.hourly_clicks).toEqual({ '10': 2, '11': 1 })
  })

  it('leaves the row identical when run again with no new click', async () => {
    db.clicks = [click('2026-05-10T10:00:00.000Z')]
    await run('2026-05-10T10:45:00.000Z')
    const first = day('2026-05-10')
    await run('2026-05-10T11:45:00.000Z')

    expect(day('2026-05-10')).toEqual(first)
  })

  it('recounts yesterday when a late click arrives today', async () => {
    db.clicks = [click('2026-05-09T10:00:00.000Z'), click('2026-05-09T23:00:00.000Z')]
    await run('2026-05-09T23:30:00.000Z')
    // Hora anterior à marca que acabou de ser gravada.
    db.clicks.push(click('2026-05-09T22:00:00.000Z'))
    await run('2026-05-10T10:00:00.000Z')

    expect(day('2026-05-09')?.clicks).toBe(3)
  })

  it('uses the singleton watermark and reads whole days, not from 1970', async () => {
    await run('2026-05-10T12:00:00.000Z')

    expect(db.clickFilters).toEqual([['gte', '2026-05-07T00:00:00.000Z']])
  })

  it('fails without writing when the watermark read errors', async () => {
    db.clicks = [click('2026-05-10T10:00:00.000Z')]
    db.wmReadError = { message: 'timeout' }
    const { status, body } = await run('2026-05-10T12:00:00.000Z')

    expect(status).toBe(500)
    expect(body.error).toContain('timeout')
    expect(recordCronFailure).toHaveBeenCalled()
    expect(db.metricWrites).toBe(0)
    expect(mark()).toBe('2026-05-10T09:00:00.000Z')
  })

  it('counts past the 1000 row limit with a tie on the page boundary', async () => {
    const base = Date.parse('2026-05-10T00:00:00.000Z')
    db.clicks = Array.from({ length: 999 }, (_, i) => click(new Date(base + i * 1000).toISOString()))
    // Posições 1000 e 1001 no mesmo instante.
    db.clicks.push(click('2026-05-10T01:00:00.000Z'), click('2026-05-10T01:00:00.000Z'))
    const { body } = await run('2026-05-10T12:00:00.000Z')

    expect(body.clicksProcessed).toBe(1001)
    expect(day('2026-05-10')?.clicks).toBe(1001)
    expect(db.clickOrders.slice(0, 2)).toEqual(['clicked_at', 'id'])
  })

  it('reads every page when the API row limit is below the page size', async () => {
    db.maxRows = 500
    const base = Date.parse('2026-05-10T00:00:00.000Z')
    db.clicks = Array.from({ length: 1001 }, (_, i) => click(new Date(base + i * 1000).toISOString()))
    const { body } = await run('2026-05-10T12:00:00.000Z')

    expect(body.clicksProcessed).toBe(1001)
  })

  it('advances the watermark with zero clicks', async () => {
    const { status } = await run('2026-05-10T12:00:00.000Z')

    expect(status).toBe(200)
    expect(mark()).toBe('2026-05-10T12:00:00.000Z')
    expect(db.metricWrites).toBe(0)
  })

  it('fails when the watermark write errors and the next run gives the same result', async () => {
    db.clicks = [click('2026-05-10T10:00:00.000Z')]
    db.wmWriteError = { message: 'write failed' }
    const failed = await run('2026-05-10T12:00:00.000Z')
    const first = day('2026-05-10')

    expect(failed.status).toBe(500)
    expect(failed.body.error).toContain('write failed')
    expect(recordCronFailure).toHaveBeenCalled()

    db.wmWriteError = null
    await run('2026-05-10T13:00:00.000Z')
    expect(day('2026-05-10')).toEqual(first)
  })
})
