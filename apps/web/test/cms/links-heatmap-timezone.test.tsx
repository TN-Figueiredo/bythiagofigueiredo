// @vitest-environment node
/** Click day/hour maps are stored and fetched in UTC; on screen they follow the site's timezone. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { isValidElement, type ReactNode } from 'react'
import LinksDashboardPage from '@/app/cms/(authed)/links/page'
import LinkAnalyticsPage from '@/app/cms/(authed)/links/[id]/analytics/page'

const tables: Record<string, unknown[]> = {}
const calls: Array<{ table: string; method: string; args: unknown[] }> = []
const site = { siteId: 'site-1', orgId: 'org-1', defaultLocale: 'pt-BR', timezone: 'America/Sao_Paulo' }

vi.mock('@/lib/cms/site-context', () => ({ getSiteContext: async () => site }))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({ requireSiteScope: async () => ({ ok: true }) }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock('@/lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({
    from: (table: string) => {
      let one = false
      const query: unknown = new Proxy({}, {
        get: (_, prop) => {
          if (prop === 'then') {
            const rows = tables[table] ?? []
            return (resolve: (v: unknown) => void) => resolve({ data: one ? (rows[0] ?? null) : rows, error: null })
          }
          return (...args: unknown[]) => {
            calls.push({ table, method: String(prop), args })
            if (prop === 'single') one = true
            return query
          }
        },
      })
      return query
    },
  }),
}))
vi.mock('@/app/go/linktree/_lib/queries', () => ({
  getLatestPost: async () => null,
  getLatestVideos: async () => [],
  pickLatestVideo: () => null,
}))
vi.mock('@/app/cms/(authed)/links/_hub', () => ({ LinksHub: () => null }))
vi.mock('@/app/cms/(authed)/links/_components/analytics-view', () => ({ AnalyticsView: () => null }))
const insightsFor = vi.fn(async (_id: string, _timeZone: string): Promise<string[]> => [])
vi.mock('@/lib/links/insights', () => ({ getAiInsightsForLink: (id: string, tz: string) => insightsFor(id, tz) }))

// 00:10 of Thursday Dec 24 UTC = 21:10 of Wednesday Dec 23 in São Paulo.
const AT = '2026-12-24T00:10:00+00:00'
const WED = 2
const THU = 3
const originalTz = process.env.TZ

beforeEach(() => {
  process.env.TZ = 'UTC'
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-24T00:33:00Z'))
  for (const key of Object.keys(tables)) delete tables[key]
  calls.length = 0
  site.timezone = 'America/Sao_Paulo'
})

afterEach(() => {
  vi.useRealTimers()
  if (originalTz === undefined) delete process.env.TZ
  else process.env.TZ = originalTz
})

const total = (grid: number[][]) => grid.flat().reduce((s, v) => s + v, 0)

type Analytics = {
  heatmap: number[][]
  byDay: number[]
  totalClicks: number
  unique: number
  prevClicks: number | null
  prevUnique: number | null
  prevCtr: number | null
  countries: Array<{ code: string; v: number }>
  devices: Array<{ k: string }>
  browsers: Array<{ k: string }>
  os: Array<{ k: string }>
  referrers: Array<{ k: string }>
}

async function dashboard(): Promise<Analytics> {
  const el = await LinksDashboardPage({ searchParams: Promise.resolve({}) })
  return (el as { props: { analytics: Analytics } }).props.analytics
}

const dashboardHeatmap = async () => (await dashboard()).heatmap
const sum = (days: number[]) => days.reduce((s, v) => s + v, 0)

function findData(node: ReactNode): Analytics | null {
  if (Array.isArray(node)) return node.map(findData).find(Boolean) ?? null
  if (!isValidElement(node)) return null
  const props = node.props as { data?: Analytics; children?: ReactNode }
  return props.data ?? findData(props.children)
}

async function analytics(): Promise<Analytics> {
  tables.tracked_links = [{ id: 'l1', code: 'abc', title: null, created_at: AT, total_clicks: 2, unique_visitors: 1 }]
  return findData(await LinkAnalyticsPage({ params: Promise.resolve({ id: 'l1' }) }))!
}

const analyticsHeatmap = async () => (await analytics()).heatmap
const bound = (table: string, method: string, column: string) =>
  calls.find((c) => c.table === table && c.method === method && c.args[0] === column)?.args[1]

describe('links dashboard heatmap', () => {
  beforeEach(() => {
    // weekday as the cron writes it (getUTCDay, Sunday=0)
    tables.link_daily_metrics = [
      { link_id: 'l1', date: '2026-12-24', weekday: 4, clicks: 5, hourly_clicks: { '0': 3, '12': 2 } },
    ]
    tables.linktree_events = [{ created_at: AT }]
  })

  it('puts hourly rows and linktree events in the site day and hour, keeping the sum', async () => {
    const grid = await dashboardHeatmap()
    expect(grid[WED]![21]).toBe(4)
    expect(grid[THU]![9]).toBe(2)
    expect(total(grid)).toBe(6)
  })

  it('sums the same 30 UTC days as the daily chart, for rows and events', async () => {
    tables.link_daily_metrics!.push(
      // first day inside, first day outside, and 45 days ago
      { link_id: 'l1', date: '2026-11-25', clicks: 1, hourly_clicks: { '12': 1 } },
      { link_id: 'l1', date: '2026-11-24', clicks: 7, hourly_clicks: { '12': 7 } },
      { link_id: 'l1', date: '2026-11-09', clicks: 9, hourly_clicks: { '12': 9 } },
    )
    tables.linktree_events!.push(
      { created_at: '2026-11-25T00:00:00+00:00' },
      // less than 30 x 24h before now, but on the day outside
      { created_at: '2026-11-24T23:59:00+00:00' },
      { created_at: '2026-11-09T12:00:00+00:00' },
    )
    const { heatmap, byDay } = await dashboard()
    expect(total(heatmap)).toBe(8)
    expect(sum(byDay)).toBe(8)
  })

  it('counts clicks, visitors and countries of the 30 days only', async () => {
    tables.tracked_links = [{ id: 'l1', code: 'abc', created_at: AT, total_clicks: 500, unique_visitors: 400 }]
    tables.link_daily_metrics = [
      { link_id: 'l1', date: '2026-12-24', clicks: 5, unique_visitors: 2, hourly_clicks: {} },
      // 45 days ago
      { link_id: 'l1', date: '2026-11-09', clicks: 9, unique_visitors: 9, hourly_clicks: {} },
    ]
    tables.linktree_events = [
      { created_at: AT, country: 'BR' },
      { created_at: '2026-11-09T12:00:00+00:00', country: 'PT' },
    ]
    tables.linktree_daily_metrics = [
      { date: '2026-12-23', pageviews: 4, unique_visitors: 3 },
      { date: '2026-11-09', pageviews: 50, unique_visitors: 40 },
    ]
    const data = await dashboard()
    expect(data.totalClicks).toBe(6)
    expect(data.unique).toBe(5)
    expect(data.countries.map((c) => [c.code, c.v])).toEqual([['BR', 100]])
  })

  it('breaks down device, browser, system and origin over the 30 days only', async () => {
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()
    tables.linktree_events = [
      { created_at: daysAgo(0), device_type: 'mobile', browser: 'Safari', os: 'iOS', referrer_source: 'social' },
      { created_at: daysAgo(45), device_type: 'desktop', browser: 'Opera', os: 'Linux', referrer_source: 'search' },
    ]
    const data = await dashboard()
    expect(data.devices.map((d) => d.k)).toEqual(['Mobile'])
    expect(data.browsers.map((d) => d.k)).toEqual(['Safari'])
    expect(data.os.map((d) => d.k)).toEqual(['iOS'])
    expect(data.referrers.map((d) => d.k)).toEqual(['Social'])
  })

  it('shows no CTR delta without views in the previous period', async () => {
    expect((await dashboard()).prevCtr).toBeNull()
  })

  it('reads newest first, up to the instant of the request', async () => {
    await dashboard()
    const orders = calls.filter((c) => c.method === 'order' && (c.table === 'link_daily_metrics' || c.table === 'linktree_events'))
    expect(orders.filter((c) => c.args[0] === 'date' || c.args[0] === 'created_at').map((c) => c.args[1]))
      .not.toContainEqual({ ascending: true })
    expect(bound('linktree_events', 'lte', 'created_at')).toBe('2026-12-24T00:33:00.000Z')
  })

  it('reads daily rows and events past the 1000-row cap', async () => {
    await dashboard()
    const paged = new Set(calls.filter((c) => c.method === 'range').map((c) => c.table))
    expect(paged).toEqual(new Set(['link_daily_metrics', 'linktree_events']))
  })

  it('follows a site in Tokyo', async () => {
    site.timezone = 'Asia/Tokyo'
    const grid = await dashboardHeatmap()
    expect(grid[THU]![9]).toBe(4)
    expect(grid[THU]![21]).toBe(2)
    expect(total(grid)).toBe(6)
  })
})

describe('single link heatmap', () => {
  it('puts clicks in the site day and hour, keeping the sum', async () => {
    tables.link_clicks = [{ clicked_at: AT }, { clicked_at: '2026-12-23T12:00:00+00:00' }]
    const grid = await analyticsHeatmap()
    expect(grid[WED]![21]).toBe(1)
    expect(grid[WED]![9]).toBe(1)
    expect(total(grid)).toBe(2)
  })

  it('asks for the insights on the site clock', async () => {
    await analyticsHeatmap()
    expect(insightsFor).toHaveBeenLastCalledWith('l1', 'America/Sao_Paulo')
  })

  it('fetches clicks from the site midnight up to now, and UTC days of daily rows', async () => {
    await analyticsHeatmap()
    expect(bound('link_clicks', 'gte', 'clicked_at')).toBe('2026-11-24T03:00:00.000Z')
    expect(bound('link_clicks', 'lte', 'clicked_at')).toBe('2026-12-24T00:33:00.000Z')
    expect(bound('link_daily_metrics', 'gte', 'date')).toBe('2026-11-25')
    expect(bound('link_daily_metrics', 'lte', 'date')).toBe('2026-12-24')
  })

  it('counts 30 site days across a clock change', async () => {
    site.timezone = 'America/New_York'
    // 00:30 of April 5, after the clocks moved forward on March 8.
    vi.setSystemTime(new Date('2026-04-05T04:30:00Z'))
    await analyticsHeatmap()
    expect(bound('link_clicks', 'gte', 'clicked_at')).toBe('2026-03-07T05:00:00.000Z')
  })

  it('shows no delta, having no previous period', async () => {
    const data = await analytics()
    expect([data.prevClicks, data.prevUnique, data.prevCtr]).toEqual([null, null, null])
  })
})
