// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeSupabase, type Row } from './helpers/filtering-supabase'

const SITE = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const MY_POST = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const THEIR_POST = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const C1 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const C2 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'

vi.mock('next/server', () => ({ after: vi.fn() }))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: vi.fn() }))
vi.mock('@/lib/social/actions/_shared', () => ({
  requireEditAccess: vi.fn(async () => ({ siteId: SITE, userId: 'u1' })),
  revalidateSocialPaths: vi.fn(),
  SENTRY_TAG: {},
  zodError: () => 'invalid',
}))
vi.mock('@/lib/social/workflows', () => ({ publishSocialPost: vi.fn(async () => ({ status: 'completed' })) }))

import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { saveStoryDraft, publishStoryNow, scheduleStory } from '@/lib/social/actions/story-publish'
import { getStoryInsights } from '@/lib/social/actions/story-metrics'
import { getBestTimes } from '@/lib/social/actions/content'

const SLIDE = {
  version: 1, canvas: { width: 1080, height: 1920, aspectRatio: '9:16' },
  background: { type: 'solid', color: '#000000' }, elements: [],
}
const LATER = new Date(Date.now() + 86400000).toISOString()

let db: ReturnType<typeof fakeSupabase>

beforeEach(() => {
  const post = (id: string, site: string): Row => ({ id, site_id: site, status: 'draft' })
  db = fakeSupabase({
    social_posts: [post(MY_POST, SITE), post(THEIR_POST, OTHER)],
    social_deliveries: [],
    social_connections: [
      { id: C1, site_id: SITE, provider: 'instagram' },
      { id: C2, site_id: OTHER, provider: 'youtube' },
    ],
    post_metrics: [
      { post_id: MY_POST, slide_index: null, reach: 1 },
      { post_id: THEIR_POST, slide_index: null, reach: 2 },
    ],
    sites: [{ id: SITE, social_defaults: { best_times: { instagram: ['19:00'], youtube: ['10:00'] } } }],
  })
  vi.mocked(getSupabaseServiceClient).mockReturnValue(db.client as never)
})

const actions: [string, (postId: string) => Promise<{ ok: boolean }>][] = [
  ['saveStoryDraft', (p) => saveStoryDraft(SITE, p, [SLIDE])],
  ['publishStoryNow', (p) => publishStoryNow(SITE, p, [SLIDE])],
  ['scheduleStory', (p) => scheduleStory(SITE, p, [SLIDE], LATER)],
]

describe('story actions: post ownership', () => {
  it.each(actions)('%s answers not found for a post of another site', async (_name, run) => {
    const before = structuredClone(db.tables)
    expect(await run(THEIR_POST)).toEqual({ ok: false, error: 'Post não encontrado' })
    expect(db.tables).toEqual(before)
  })

  it.each(actions)('%s still works on an own post', async (_name, run) => {
    expect((await run(MY_POST)).ok).toBe(true)
  })

  it('getStoryInsights reads metrics of own posts only', async () => {
    expect(await getStoryInsights(SITE, THEIR_POST)).toBeNull()
    expect(db.queries.some((q) => q.table === 'post_metrics')).toBe(false)
    expect((await getStoryInsights(SITE, MY_POST))?.aggregate.reach).toBe(1)
  })

  it('getBestTimes ignores connections of another site', async () => {
    const res = await getBestTimes([C1, C2])
    expect(res.ok && Object.keys(res.data)).toEqual(['instagram'])
  })
})
