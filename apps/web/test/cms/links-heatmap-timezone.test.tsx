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
vi.mock('@/lib/links/insights', () => ({ getAiInsightsForLink: async () => [] }))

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

async function dashboardHeatmap(): Promise<number[][]> {
  const el = await LinksDashboardPage({ searchParams: Promise.resolve({}) })
  return (el as { props: { analytics: { heatmap: number[][] } } }).props.analytics.heatmap
}

function findHeatmap(node: ReactNode): number[][] | null {
  if (Array.isArray(node)) return node.map(findHeatmap).find(Boolean) ?? null
  if (!isValidElement(node)) return null
  const props = node.props as { data?: { heatmap?: number[][] }; children?: ReactNode }
  return props.data?.heatmap ?? findHeatmap(props.children)
}

async function analyticsHeatmap(): Promise<number[][]> {
  tables.tracked_links = [{ id: 'l1', code: 'abc', title: null, created_at: AT, total_clicks: 2, unique_visitors: 1 }]
  return findHeatmap(await LinkAnalyticsPage({ params: Promise.resolve({ id: 'l1' }) }))!
}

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

  it('fetches whole site days of clicks and UTC days of daily rows', async () => {
    await analyticsHeatmap()
    const bound = (table: string, method: string, column: string) =>
      calls.find((c) => c.table === table && c.method === method && c.args[0] === column)?.args[1]
    expect(bound('link_clicks', 'gte', 'clicked_at')).toBe('2026-11-23T03:00:00.000Z')
    expect(bound('link_clicks', 'lt', 'clicked_at')).toBe('2026-12-24T03:00:00.000Z')
    expect(bound('link_daily_metrics', 'gte', 'date')).toBe('2026-11-24')
    expect(bound('link_daily_metrics', 'lte', 'date')).toBe('2026-12-24')
  })
})
