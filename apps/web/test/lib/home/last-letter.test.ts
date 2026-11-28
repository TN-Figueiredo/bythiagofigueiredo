import { describe, it, expect, vi, beforeEach } from 'vitest'

const captureMessage = vi.fn()
vi.mock('@sentry/nextjs', () => ({ captureMessage: (...a: unknown[]) => captureMessage(...a), captureException: vi.fn() }))

type Result = { data: unknown; error: { message: string; code?: string } | null }

/** Builder encadeável que registra as chamadas e resolve (thenable) no resultado dado. */
function makeBuilder(result: Result, calls: Array<[string, unknown[]]>) {
  const b: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'order', 'limit', 'not', 'is', 'gt']) {
    b[m] = (...args: unknown[]) => { calls.push([m, args]); return b }
  }
  b.then = (res: (v: Result) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej)
  return b
}

async function load(result: Result) {
  const calls: Array<[string, unknown[]]> = []
  vi.resetModules()
  vi.doMock('../../../lib/supabase/service', () => ({
    getSupabaseServiceClient: () => ({ from: () => makeBuilder(result, calls) }),
  }))
  const mod = await import('../../../lib/home/last-letter')
  return { mod, calls }
}

describe('getHomeNewsletters', () => {
  beforeEach(() => { captureMessage.mockReset() })

  it('erro de leitura vira null e 1 Sentry com a tag do leitor', async () => {
    const { mod } = await load({ data: null, error: { message: 'boom', code: '42703' } })
    expect(await mod.getHomeNewsletters('site-1', 'pt-BR')).toBeNull()
    expect(captureMessage).toHaveBeenCalledTimes(1)
    expect(captureMessage.mock.calls[0]![1].tags.leitor).toBe('home: getHomeNewsletters')
  })

  it('nenhum tipo ativo vira [] sem Sentry', async () => {
    const { mod } = await load({ data: [], error: null })
    expect(await mod.getHomeNewsletters('site-1', 'pt-BR')).toEqual([])
    expect(captureMessage).not.toHaveBeenCalled()
  })

  it('filtra por site_id e is_internal e desempata por id; mapeia cadence_label', async () => {
    const row = { id: 'a', slug: 'a-slug', locale: 'pt-BR', name: 'A', tagline: null, cadence_label: 'semanal', color: '#fff' }
    const { mod, calls } = await load({ data: [row], error: null })
    const out = await mod.getHomeNewsletters('site-1', 'pt-BR')
    expect(out).toEqual([{ id: 'a', slug: 'a-slug', locale: 'pt-BR', name: 'A', tagline: null, cadence: 'semanal', color: '#fff' }])
    expect(calls).toContainEqual(['eq', ['site_id', 'site-1']])
    expect(calls).toContainEqual(['eq', ['locale', 'pt-BR']])
    expect(calls).toContainEqual(['eq', ['active', true]])
    expect(calls).toContainEqual(['eq', ['is_internal', false]])
    const orders = calls.filter(([m]) => m === 'order').map(([, a]) => a[0])
    expect(orders).toEqual(['sort_order', 'id'])
  })
})

describe('pickPrimaryNewsletter', () => {
  it('primeiro da lista, ou null', async () => {
    const { mod } = await load({ data: [], error: null })
    const n = { id: 'x', slug: 'x', name: 'X', tagline: null, cadence: null, color: '#000', locale: 'pt-BR' }
    expect(mod.pickPrimaryNewsletter([n, { ...n, id: 'y' }])).toBe(n)
    expect(mod.pickPrimaryNewsletter([])).toBeNull()
  })
})

// ── getLatestPublicEdition ───────────────────────────────────────────────────

type Ed = Record<string, unknown>

/** Mini-banco em memória: aplica eq/not/gt/is/order/limit sobre as linhas e registra as chamadas. */
function makeEditionsDb(rows: Ed[], error: { message: string } | null = null) {
  const calls: Array<[string, unknown[]]> = []
  const from = () => {
    let list = [...rows]
    const b: Record<string, unknown> = {}
    b.select = (...a: unknown[]) => { calls.push(['select', a]); return b }
    b.eq = (c: string, v: unknown) => { calls.push(['eq', [c, v]]); list = list.filter(r => r[c] === v); return b }
    b.not = (c: string, op: string, v: unknown) => { calls.push(['not', [c, op, v]]); if (op === 'is' && v === null) list = list.filter(r => r[c] !== null && r[c] !== undefined); return b }
    b.gt = (c: string, v: number) => { calls.push(['gt', [c, v]]); list = list.filter(r => (r[c] as number) > v); return b }
    b.is = (c: string, v: unknown) => { calls.push(['is', [c, v]]); list = list.filter(r => (r[c] ?? null) === v); return b }
    b.order = (c: string, o?: { ascending?: boolean }) => { calls.push(['order', [c, o]]); list.sort((x, y) => String(y[c]).localeCompare(String(x[c])) * (o?.ascending === false ? 1 : -1)); return b }
    b.limit = (n: number) => { calls.push(['limit', [n]]); list = list.slice(0, n); return b }
    b.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
      Promise.resolve(error ? { data: null, error } : { data: list, error: null }).then(res, rej)
    return b
  }
  return { from, calls }
}

async function loadEditions(rows: Ed[], error: { message: string } | null = null) {
  const db = makeEditionsDb(rows, error)
  vi.resetModules()
  vi.doMock('../../../lib/supabase/service', () => ({ getSupabaseServiceClient: () => ({ from: db.from }) }))
  const mod = await import('../../../lib/home/last-letter')
  return { mod, calls: db.calls }
}

const ed = (o: Ed): Ed => ({
  id: 'e', subject: 's', site_id: 'site-1', newsletter_type_id: 'main-pt', status: 'sent',
  sent_at: '2026-10-01T10:00:00Z', send_count: 5, web_archive_enabled: true, ab_parent_id: null, ...o,
})

describe('getLatestPublicEdition', () => {
  beforeEach(() => { captureMessage.mockReset() })

  it('aplica todos os filtros e seleciona só id, subject, sent_at', async () => {
    const { mod, calls } = await loadEditions([ed({})])
    await mod.getLatestPublicEdition('site-1', 'main-pt')
    expect(calls).toContainEqual(['select', ['id, subject, sent_at']])
    expect(calls).toContainEqual(['eq', ['newsletter_type_id', 'main-pt']])
    expect(calls).toContainEqual(['eq', ['site_id', 'site-1']])
    expect(calls).toContainEqual(['eq', ['status', 'sent']])
    expect(calls).toContainEqual(['not', ['sent_at', 'is', null]])
    expect(calls).toContainEqual(['gt', ['send_count', 0]])
    expect(calls).toContainEqual(['eq', ['web_archive_enabled', true]])
    expect(calls).toContainEqual(['is', ['ab_parent_id', null]])
    expect(calls).toContainEqual(['order', ['sent_at', { ascending: false }]])
    expect(calls).toContainEqual(['limit', [1]])
  })

  it('as 4 linhas de produção: main-pt → null', async () => {
    const prod = [
      ed({ id: 'p1', newsletter_type_id: 'test-daily-validation' }),
      ed({ id: 'p2', newsletter_type_id: 'test-daily-validation' }),
      ed({ id: 'p3', newsletter_type_id: 'test-daily-validation' }),
      ed({ id: 'p4', subject: 'Teste Edition', status: 'ready', sent_at: null, send_count: 0 }),
    ]
    const { mod } = await loadEditions(prod)
    expect(await mod.getLatestPublicEdition('site-1', 'main-pt')).toBeNull()
  })

  it('sent com send_count = 0 → null', async () => {
    const { mod } = await loadEditions([ed({ send_count: 0 })])
    expect(await mod.getLatestPublicEdition('site-1', 'main-pt')).toBeNull()
  })

  it('uma sent válida → ela, no formato HomeLetter', async () => {
    const { mod } = await loadEditions([ed({ id: 'ok', subject: 'Olá' })])
    expect(await mod.getLatestPublicEdition('site-1', 'main-pt')).toEqual({ id: 'ok', subject: 'Olá', sentAt: '2026-10-01T10:00:00Z' })
  })

  it('variante A/B mais nova → a mãe', async () => {
    const { mod } = await loadEditions([
      ed({ id: 'mae', sent_at: '2026-10-01T10:00:00Z' }),
      ed({ id: 'var', sent_at: '2026-10-02T10:00:00Z', ab_parent_id: 'mae' }),
    ])
    expect((await mod.getLatestPublicEdition('site-1', 'main-pt'))?.id).toBe('mae')
  })

  it('erro → null + 1 Sentry com a tag do leitor', async () => {
    const { mod } = await loadEditions([], { message: 'boom' })
    expect(await mod.getLatestPublicEdition('site-1', 'main-pt')).toBeNull()
    expect(captureMessage).toHaveBeenCalledTimes(1)
    expect(captureMessage.mock.calls[0]![1].tags.leitor).toBe('home: getLatestPublicEdition')
  })
})
