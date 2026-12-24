// getStoryInsights usa o cliente de serviço e post_metrics não tem site_id:
// a posse do post precisa ser provada em social_posts antes.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeSiteDb, type Row } from '../../helpers/fake-site-db'

const SITE_A = '00000000-0000-4000-a000-00000000000a'
const SITE_B = '00000000-0000-4000-a000-00000000000b'
const POST_A = '00000000-0000-4000-a000-0000000000a2'
const POST_B = '00000000-0000-4000-a000-0000000000b2'

const ctx = vi.hoisted(() => ({ siteId: '', client: vi.fn() }))

vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: ctx.client }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({
  getSiteContext: vi.fn(async () => ({ siteId: ctx.siteId, orgId: 'org-1', defaultLocale: 'pt-BR' })),
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: vi.fn().mockResolvedValue({ ok: true, user: { id: 'user-a' } }),
}))

import { getStoryInsights } from '@/lib/social/actions/story-metrics'

const metric = (post_id: string, reach: number): Row => ({
  post_id, slide_index: null, impressions: reach, reach, likes: 0, comments: 0, shares: 0, link_clicks: 0,
})

beforeEach(() => {
  const tables: Record<string, Row[]> = {
    social_posts: [
      { id: POST_A, site_id: SITE_A },
      { id: POST_B, site_id: SITE_B },
    ],
    post_metrics: [metric(POST_A, 10), metric(POST_B, 20)],
  }
  ctx.siteId = SITE_A
  ctx.client.mockImplementation(() => fakeSiteDb(tables))
})

describe('getStoryInsights — separação por site', () => {
  it('não lê métricas de post de outro site', async () => {
    expect(await getStoryInsights(SITE_A, POST_B)).toBeNull()
  })

  it('lê as métricas do post do próprio site', async () => {
    expect((await getStoryInsights(SITE_A, POST_A))?.aggregate.reach).toBe(10)
  })
})
