// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeSupabase } from '../helpers/filtering-supabase'

const SITE = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const MINE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const THEIRS = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const MINE_2 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'

const guard = vi.hoisted(() => ({ siteAdmin: true, pageModes: [] as string[], scopeModes: [] as string[] }))

vi.mock('next/cache', () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn(), updateTag: vi.fn(), unstable_cache: (f: unknown) => f }))
vi.mock('next/headers', () => ({ cookies: vi.fn(async () => ({ getAll: () => [], set: vi.fn(), get: () => undefined, delete: vi.fn() })) }))
vi.mock('next/navigation', () => ({ redirect: vi.fn(() => { throw new Error('redirect') }), notFound: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({
  getSiteContext: vi.fn(async () => ({ siteId: SITE, orgId: 'org-1', defaultLocale: 'pt-BR', timezone: 'UTC' })),
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  createServerClient: vi.fn(),
  requireArea: vi.fn(async () => undefined),
  requireUser: vi.fn(),
  UnauthenticatedError: class extends Error {},
  requireSiteScope: vi.fn(async ({ mode }: { mode: string }) => {
    guard.scopeModes.push(mode)
    return { ok: true, user: { id: 'u1' } }
  }),
}))
vi.mock('@/lib/cms/auth-guards', () => ({
  requireSiteAdminScope: vi.fn(async (siteId: string) => ({ ok: guard.siteAdmin && siteId === SITE })),
  denyUnlessSiteAdmin: vi.fn(async () => (guard.siteAdmin ? null : { ok: false, error: 'admin only' })),
  requireSiteAdminForRow: vi.fn(),
  siteAdminOnlyMessage: vi.fn(),
}))
vi.mock('@/lib/cms/require-cms-page', () => ({
  requireCmsPage: vi.fn(async (mode: string) => {
    guard.pageModes.push(mode)
    throw new Error('redirect')
  }),
}))
vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ rpc: async () => ({ data: true, error: null }) }) }))
vi.mock('@/app/admin/(authed)/users/user-directory', () => ({ resolveUserIdentities: vi.fn(async () => new Map()), userLabel: () => '' }))
vi.mock('@/lib/playlists/snapshot-middleware', () => ({
  withSnapshot: (_p: unknown, _s: unknown, _u: unknown, _t: unknown, _d: unknown, fn: () => unknown) => fn(),
  createSnapshot: vi.fn(),
}))
vi.mock('@/lib/pipeline/helpers', () => ({
  authenticateRead: vi.fn(async () => ({ auth: { siteId: SITE } })),
}))
vi.mock('@/lib/pipeline/auth', async (orig) => ({
  ...(await orig<object>()),
  buildRateLimitHeaders: () => ({}),
}))
vi.mock('@/lib/media/track-usage', () => ({
  trackMediaUsage: vi.fn(),
  removeMediaUsage: vi.fn(),
  getAssetUsages: vi.fn(async () => []),
}))
vi.mock('@/lib/pipeline/blog-link', () => ({ searchBlogPostsForLink: vi.fn(async () => ['found']) }))

import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { updateAuthorAbout, getAuthorAboutTranslations } from '@/app/cms/(authed)/authors/actions'
import { trackMediaUsageAction, removeMediaUsageAction, getAssetUsagesAction } from '@/app/cms/(authed)/media/actions'
import { getPostHashtags } from '@/app/cms/(authed)/blog/[id]/edit/hashtag-actions'
import { createAnnotation, createGoal, createAlert, saveAlertRule, deleteAlertRule } from '@/app/cms/(authed)/links/actions'
import { pinWorkingToday, getWorkingTodayPins } from '@/app/cms/(authed)/pipeline/working-today-actions'
import { searchBlogPostsAction } from '@/app/cms/(authed)/pipeline/actions'
import { updateResearchFoco } from '@/app/cms/(authed)/pipeline/research/foco-actions'
import { refreshStats } from '@/app/cms/(authed)/analytics/actions'
import CmsContactsPage from '@/app/cms/(authed)/contacts/page'
import AdminUsersPage from '@/app/admin/(authed)/users/page'
import { updateSiteBranding, updateSiteIdentity, updateSiteCmsEnabled, updateSiteSeoDefaults } from '@/app/admin/(authed)/sites/actions'
import { createEdgeService, bulkCreateEdgesService } from '@/lib/pipeline/services/playlists'
import { addResearchLink } from '@/lib/pipeline/services/research'
import { graduateItem } from '@/lib/pipeline/services/items'
import { GET as getPipelineRoot } from '@/app/api/pipeline/route'

let db: ReturnType<typeof fakeSupabase>

beforeEach(() => {
  guard.siteAdmin = true
  guard.pageModes = []
  guard.scopeModes = []
  const pair = () => [{ id: MINE, site_id: SITE }, { id: THEIRS, site_id: OTHER }]
  db = fakeSupabase({
    authors: pair(),
    author_about_translations: [{ author_id: MINE, locale: 'en' }, { author_id: THEIRS, locale: 'en' }],
    media_assets: pair(),
    blog_posts: pair(),
    post_hashtags: [MINE, THEIRS].map((id) => ({ post_id: id, hashtags: { id, name: id, slug: id } })),
    tracked_links: pair(),
    content_pipeline: pair(),
    working_today: [SITE, OTHER].map((site, i) => ({
      user_id: 'u1', pinned_at: `2026-01-0${i + 1}`, content_pipeline: { id: site, site_id: site, title_pt: site },
    })),
    research_focos: [{ id: MINE, site_id: SITE }],
    research_themes: [{ id: 'ia', site_id: SITE }, { id: 'dev', site_id: OTHER }],
    research_items: pair(),
    playlists: pair(),
    playlist_items: [
      { id: MINE, playlist_id: MINE }, { id: MINE_2, playlist_id: MINE }, { id: THEIRS, playlist_id: THEIRS },
    ],
    sites: [{ id: SITE, org_id: 'org-1', supported_locales: ['en'] }, { id: OTHER, org_id: 'org-2' }],
    reference_content: [
      { key: '_system/a', version: 1, content_compact: 'mine', site_id: SITE },
      { key: '_system/b', version: 1, content_compact: 'theirs', site_id: OTHER },
    ],
  })
  db.client.rpc = vi.fn(async (name: string) => {
    db.rpcCalls.push(name)
    return { data: { status: 'pinned' }, error: null }
  }) as never
  vi.mocked(getSupabaseServiceClient).mockReturnValue(db.client as never)
})

describe('authors', () => {
  it('about translations of another site are neither written nor read', async () => {
    expect(await updateAuthorAbout(THEIRS, 'en', { headline: 'x' })).toEqual({ ok: false, error: 'not_found' })
    expect(db.writes()).toEqual([])
    expect(await getAuthorAboutTranslations(THEIRS)).toEqual({})
  })
  it('own author still works', async () => {
    expect(await updateAuthorAbout(MINE, 'en', { headline: 'x' })).toEqual({ ok: true })
    expect(Object.keys(await getAuthorAboutTranslations(MINE))).toEqual(['en'])
  })
})

describe('media usage', () => {
  const actions = (id: string) => [
    trackMediaUsageAction(id, 'blog_post', MINE, 'f'),
    removeMediaUsageAction(id, 'blog_post', MINE, 'f'),
    getAssetUsagesAction(id),
  ]
  it('rejects an asset of another site', async () => {
    for (const res of await Promise.all(actions(THEIRS))) expect(res).toEqual({ ok: false, error: 'not_found' })
  })
  it('accepts an own asset', async () => {
    for (const res of await Promise.all(actions(MINE))) expect(res.ok).toBe(true)
  })
})

describe('hashtags and links', () => {
  it('lists hashtags of own posts only', async () => {
    expect(await getPostHashtags(THEIRS)).toEqual([])
    expect(await getPostHashtags(MINE)).toHaveLength(1)
  })
  it('creates annotations and goals only on own links', async () => {
    expect(await createAnnotation({ link_id: THEIRS, label: 'x' })).toEqual({ ok: false, error: 'not_found' })
    expect(await createGoal({ link_id: THEIRS, metric: 'clicks', target_value: 1 })).toEqual({ ok: false, error: 'not_found' })
    expect(db.writes()).toEqual([])
    expect((await createAnnotation({ link_id: MINE, label: 'x' })).ok).toBe(true)
    expect((await createGoal({ link_id: MINE, metric: 'clicks', target_value: 1 })).ok).toBe(true)
  })
})

describe('link alerts', () => {
  const alert = (link_id: string) => ({ link_id, alert_type: 'threshold', metric: 'clicks', condition: {} })
  const rule = (link_id: string) => ({ link_id, metric: 'clicks' as const, operator: 'gt' as const, threshold: 1, window_minutes: 60 })
  it('creates alerts only on own links', async () => {
    expect(await createAlert(alert(THEIRS))).toEqual({ ok: false, error: 'not_found' })
    expect(await saveAlertRule(rule(THEIRS))).toEqual({ ok: false, error: 'not_found' })
    expect(db.writes()).toEqual([])
    expect((await createAlert(alert(MINE))).ok).toBe(true)
    expect((await saveAlertRule(rule(MINE))).ok).toBe(true)
    expect(db.tables.link_alerts?.map((r) => [r.link_id, r.site_id])).toEqual([[MINE, SITE], [MINE, SITE]])
  })

  it('answers not_found when the rule to change or delete is not of this site', async () => {
    db.tables.link_alerts = [{ id: MINE, site_id: SITE }, { id: THEIRS, site_id: OTHER }]
    expect(await saveAlertRule({ ...rule(MINE), id: THEIRS })).toEqual({ ok: false, error: 'not_found' })
    expect(await deleteAlertRule(THEIRS)).toEqual({ ok: false, error: 'not_found' })
    expect(db.tables.link_alerts).toEqual([{ id: MINE, site_id: SITE }, { id: THEIRS, site_id: OTHER }])
    expect((await saveAlertRule({ ...rule(MINE), id: MINE })).ok).toBe(true)
    expect((await deleteAlertRule(MINE)).ok).toBe(true)
    expect(db.tables.link_alerts).toEqual([{ id: THEIRS, site_id: OTHER }])
  })
})

describe('pipeline actions', () => {
  it('pins and lists items of the current site only', async () => {
    expect(await pinWorkingToday(THEIRS)).toEqual({ ok: false, error: 'Item not found' })
    expect(db.rpcCalls).toEqual([])
    expect((await pinWorkingToday(MINE)).ok).toBe(true)
    expect((await getWorkingTodayPins()).map((p) => p.itemId)).toEqual([SITE])
  })
  it('does not search posts of a site given by the client', async () => {
    expect(await searchBlogPostsAction(OTHER, 'q')).toEqual([])
    expect(await searchBlogPostsAction(SITE, 'q')).toEqual(['found'])
  })
  it('links only themes of the current site to a focus', async () => {
    await updateResearchFoco(MINE, { theme_ids: ['ia', 'dev'] })
    expect(db.tables.research_foco_themes?.map((r) => r.theme_id)).toEqual(['ia'])
  })
})

describe('pipeline API', () => {
  const ctx = () => ({ siteId: SITE, supabase: db.client }) as never
  it('research link rejects a pipeline item of another site', async () => {
    await expect(addResearchLink(ctx(), MINE, { pipeline_item_id: THEIRS })).rejects.toMatchObject({ status: 404 })
    expect(db.writes()).toEqual([])
    await expect(addResearchLink(ctx(), MINE, { pipeline_item_id: MINE })).resolves.toMatchObject({ status: 201 })
  })
  it('edge rejects items outside the playlist', async () => {
    const edge = (target: string) => ({ source_item_id: MINE, target_item_id: target, edge_type: 'sequence' })
    await expect(createEdgeService(ctx(), MINE, edge(THEIRS))).rejects.toMatchObject({ status: 404 })
    expect(db.writes()).toEqual([])
    await expect(createEdgeService(ctx(), MINE, edge(MINE_2))).resolves.toMatchObject({ data: { already_existed: false } })
  })
  it('bulk edges skips items outside the playlist and adds the valid one', async () => {
    const edge = (target: string) => ({ source_item_id: MINE, target_item_id: target, edge_type: 'sequence' })
    const res = await bulkCreateEdgesService(ctx(), MINE, { edges: [edge(THEIRS), edge(MINE_2)] })
    expect(res.data.created).toBe(1)
    expect(res.data.errors).toMatchObject([{ index: 0, code: 'INVALID_REFERENCE' }])
    expect(db.tables.playlist_edges?.map((e) => e.target_item_id)).toEqual([MINE_2])
  })

  it('course graduation refuses a lesson that points to an item of another site', async () => {
    const lesson = (ref: string) => ({
      id: ref, title: 't', type: 'video', sort_order: 1, production_status: 'ready', pipeline_ref: ref,
    })
    const curriculum = (ref: string) => ({
      curriculum_shared: { content: { modules: [{ id: 'm', title: 'm', sort_order: 1, lessons: [lesson(ref)] }] } },
    })
    const course = db.tables.content_pipeline!.find((r) => r.id === MINE)!
    Object.assign(course, { title_pt: 'curso', sections: curriculum(THEIRS) })
    const writer = () => ({ siteId: SITE, permissions: ['write'] }) as never
    await expect(graduateItem(writer(), MINE, { target: 'course' })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(db.writes()).toEqual([])
    course.sections = curriculum(MINE)
    await expect(graduateItem(writer(), MINE, { target: 'course' })).resolves.toMatchObject({ data: { graduated: true } })
  })
  it('root loads directives of the key site, not of the host', async () => {
    const body = await (await getPipelineRoot({} as never)).json()
    expect(Object.keys(body.data.directives)).toEqual(['a'])
  })
})

describe('admin', () => {
  const updates = (siteId: string) => [
    updateSiteBranding({ siteId, primaryColor: '#000000' }),
    updateSiteIdentity({ siteId, identityType: 'person' }),
    updateSiteCmsEnabled({ siteId, cmsEnabled: true }),
    updateSiteSeoDefaults({ siteId, defaultOgImage: null }),
  ]
  it('refuses a site the caller does not administer', async () => {
    for (const res of await Promise.all(updates(OTHER))) expect(res).toEqual({ ok: false, error: 'forbidden' })
    expect(db.writes()).toEqual([])
  })
  it('lists site memberships of the org sites only', async () => {
    await AdminUsersPage({ searchParams: Promise.resolve({}) })
    const q = db.queries.find((x) => x.table === 'site_memberships')
    expect(q?.filters).toContainEqual(['in', 'site_id', [SITE]])
  })
})

describe('role level', () => {
  it('refreshStats asks for edit access', async () => {
    await refreshStats()
    expect(guard.scopeModes).toEqual(['edit'])
  })
  it('contacts page asks for edit access before reading', async () => {
    await expect(CmsContactsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('redirect')
    expect(guard.pageModes).toEqual(['edit'])
    expect(db.queries).toEqual([])
  })
})
