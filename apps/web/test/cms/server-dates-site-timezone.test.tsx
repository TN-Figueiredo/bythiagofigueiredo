// @vitest-environment node
/**
 * Server components run in UTC. Just after UTC midnight the site is still on
 * the previous day, and every date on screen must say so.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { isValidElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import PlaylistsPage from '@/app/cms/(authed)/playlists/page'
import StoryDetailPage from '@/app/cms/(authed)/social/stories/[id]/page'
import LinksDashboardPage from '@/app/cms/(authed)/links/page'
import { CalendarViewLoader } from '@/app/cms/(authed)/social/_components/calendar-view-loader'

const POST_ID = '00000000-0000-4000-8000-000000000001'
// 21:10 of Dec 23 on the site.
const AT = '2026-12-24T00:10:00+00:00'

const tables: Record<string, unknown[]> = {}
const site = { siteId: 'site-1', orgId: 'org-1', defaultLocale: 'pt-BR', timezone: 'America/Sao_Paulo' }
const listCalendarEvents = vi.fn()

vi.mock('@/lib/cms/site-context', () => ({
  getSiteContext: async () => site,
  tryGetSiteContext: async () => site,
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({ requireSiteScope: async () => ({ ok: true }) }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock('@tn-figueiredo/cms-ui/client', () => ({ CmsTopbar: () => null }))
vi.mock('@/lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({
    from: (table: string) => {
      let one = false
      const query: unknown = new Proxy({}, {
        get: (_, prop) => {
          if (prop === 'then') {
            const rows = tables[table] ?? []
            return (resolve: (v: unknown) => void) =>
              resolve({ data: one ? (rows[0] ?? null) : rows, error: null, count: rows.length })
          }
          return () => {
            if (prop === 'single' || prop === 'maybeSingle') one = true
            return query
          }
        },
      })
      return query
    },
    rpc: async () => ({ data: [], error: null }),
  }),
}))
vi.mock('@/lib/playlists/queries', () => ({
  listPlaylists: async () => [{
    id: 'pl-1', name_pt: 'Lista', name_en: 'List', status: 'draft', updated_at: AT,
    category: null, slug: 'lista', description_pt: null, description_en: null,
  }],
  getPlaylistItemCounts: async () => new Map(),
}))
vi.mock('@/lib/social/actions', () => ({ listCalendarEvents: (...a: unknown[]) => listCalendarEvents(...a) }))
vi.mock('@/app/cms/(authed)/social/_components/calendar-week-view', () => ({ CalendarWeekView: () => null }))
vi.mock('@/lib/social/actions/story-publish', () => ({
  saveStoryDraft: vi.fn(), publishStoryNow: vi.fn(), scheduleStory: vi.fn(),
}))
vi.mock('@/lib/social/actions/story-metrics', () => ({ getStoryInsights: async () => ({ ok: false }) }))
vi.mock('@/app/cms/(authed)/social/stories/_components/story-preview', () => ({ StoryPreview: () => null }))
vi.mock('@/app/cms/(authed)/social/stories/_components/story-insights', () => ({ StoryInsightsPanel: () => null }))
vi.mock('@/app/cms/(authed)/social/stories/_components/highlights-tip', () => ({ HighlightsTip: () => null }))
vi.mock('@/app/cms/(authed)/social/stories/[id]/_components/publish-dialog-client', () => ({
  PublishDialogClient: () => null,
}))
vi.mock('@/app/go/linktree/_lib/queries', () => ({
  getLatestPost: async () => ({ title: 'Post', publishedAt: AT, readingTimeMin: 3, tagName: null }),
  getLatestVideos: async () => [],
  pickLatestVideo: () => ({ title: 'Video', publishedAt: AT, duration: '1:00', viewCount: 1 }),
}))
vi.mock('@/app/cms/(authed)/links/_hub', () => ({ LinksHub: () => null }))

const originalTz = process.env.TZ

beforeEach(() => {
  process.env.TZ = 'UTC'
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('UTC')
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-24T00:33:00Z'))
  for (const key of Object.keys(tables)) delete tables[key]
  listCalendarEvents.mockReset()
})

afterEach(() => {
  vi.useRealTimers()
  if (originalTz === undefined) delete process.env.TZ
  else process.env.TZ = originalTz
})

describe('server pages format dates on the site timezone', () => {
  it('playlists: updated day', async () => {
    const html = renderToStaticMarkup(await PlaylistsPage({ searchParams: Promise.resolve({}) }))
    expect(html).toContain('12/23/2026')
  })

  it('story detail: publish and creation times', async () => {
    tables.social_posts = [{
      id: POST_ID, story_slides: [], status: 'completed', scheduled_at: AT, published_at: AT,
      source_content_type: null, source_content_id: null, created_at: AT, site_id: 'site-1', content: {},
    }]
    const html = renderToStaticMarkup(await StoryDetailPage({ params: Promise.resolve({ id: POST_ID }) }))
    expect(html.match(/23 de dez\. de 2026/g)).toHaveLength(2) // published (or scheduled) and created
    expect(html).toContain('21:10')
    expect(html).not.toContain('00:10')
  })

  it('links dashboard: link, latest post and latest video', async () => {
    tables.tracked_links = [{ id: 'l1', code: 'abc', created_at: AT }]
    const element = await LinksDashboardPage({ searchParams: Promise.resolve({}) })
    const props = (element as ReactElement<{
      links: Array<{ created: string }>
      latestPost: { meta: string }
      latestVideo: { meta: string }
    }>).props
    expect(props.links[0]!.created).toBe('23 de dez. de 2026')
    expect(props.latestPost.meta).toContain('23 de dez. de 2026')
    expect(props.latestVideo.meta).toContain('23 de dez. de 2026')
  })

  it('social calendar: today, event day, event time and queried range', async () => {
    listCalendarEvents.mockResolvedValue({
      ok: true,
      data: [{ postId: 'p1', title: 'T', scheduledAt: AT, tint: null, status: 'scheduled', provider: 'bluesky' }],
    })
    const element = await CalendarViewLoader({ siteId: 'site-1' })
    expect(isValidElement(element)).toBe(true)
    const { days } = (element as ReactElement<{
      days: Array<{ dateStr: string; dayNum: number; isToday: boolean; events: Array<{ time: string }> }>
    }>).props
    expect(days[0]).toMatchObject({ dateStr: '2026-12-23', dayNum: 23, isToday: true })
    expect(days[0]!.events.map(e => e.time)).toEqual(['21:10'])
    expect(listCalendarEvents).toHaveBeenCalledWith('site-1', '2026-12-23T03:00:00.000Z', '2026-12-30T02:59:59.999Z')
  })
})
