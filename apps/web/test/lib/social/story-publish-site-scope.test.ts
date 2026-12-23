// As ações de story usam o cliente de serviço (bypassa RLS): a separação entre sites
// depende do filtro por site_id em cada escrita e leitura.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeSiteDb, type Row } from '../../helpers/fake-site-db'

const SITE_A = '00000000-0000-4000-a000-00000000000a'
const SITE_B = '00000000-0000-4000-a000-00000000000b'
const POST_A = '00000000-0000-4000-a000-0000000000a2'
const POST_B = '00000000-0000-4000-a000-0000000000b2'
const POST_NEW = '00000000-0000-4000-a000-0000000000c3'

const ctx = vi.hoisted(() => ({ siteId: '', client: vi.fn(), after: vi.fn(), publish: vi.fn() }))

vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: ctx.client }))
vi.mock('next/server', () => ({ after: ctx.after }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({
  getSiteContext: vi.fn(async () => ({ siteId: ctx.siteId, orgId: 'org-1', defaultLocale: 'pt-BR' })),
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: vi.fn().mockResolvedValue({ ok: true, user: { id: 'user-a' } }),
}))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
vi.mock('@/lib/social/workflows', () => ({ publishSocialPost: ctx.publish }))

import * as Sentry from '@sentry/nextjs'
import { saveStoryDraft, publishStoryNow, scheduleStory } from '@/lib/social/actions/story-publish'

const SLIDE = {
  version: 1 as const,
  canvas: { width: 1080, height: 1920, aspectRatio: '9:16' },
  background: { type: 'solid' as const, color: '#000000' },
  elements: [] as [],
}

let tables: Record<string, Row[]>

const post = (id: string) => tables.social_posts!.find((r) => r.id === id)!
const future = () => new Date(Date.now() + 86_400_000).toISOString()

beforeEach(() => {
  vi.clearAllMocks()
  tables = {
    social_posts: [
      { id: POST_A, site_id: SITE_A, created_by: 'user-a', status: 'draft' },
      { id: POST_B, site_id: SITE_B, created_by: 'user-b', status: 'draft' },
    ],
    social_deliveries: [],
    social_connections: [
      { id: 'conn-a', site_id: SITE_A, provider: 'instagram', revoked_at: null },
      { id: 'conn-b', site_id: SITE_B, provider: 'instagram', revoked_at: null },
    ],
  }
  ctx.siteId = SITE_A
  ctx.client.mockImplementation(() => fakeSiteDb(tables))
  ctx.publish.mockResolvedValue({ status: 'completed' })
})

const actions = [
  ['saveStoryDraft', (id: string) => saveStoryDraft(ctx.siteId, id, [SLIDE]), 'draft', 0],
  ['publishStoryNow', (id: string) => publishStoryNow(ctx.siteId, id, [SLIDE]), 'publishing', 1],
  ['scheduleStory', (id: string) => scheduleStory(ctx.siteId, id, [SLIDE], future()), 'scheduled', 1],
] as const

describe.each(actions)('%s — separação por site', (name, run, status, deliveries) => {
  it.each(['draft', 'completed'])('não altera nem lê post %s de outro site', async (otherStatus) => {
    post(POST_B).status = otherStatus
    const before = { ...post(POST_B) }

    expect(await run(POST_B)).toEqual({ ok: false, error: 'Post não encontrado' })

    expect(post(POST_B)).toEqual(before)
    expect(tables.social_posts).toHaveLength(2)
    expect(tables.social_deliveries).toEqual([])
    expect(ctx.after).not.toHaveBeenCalled()
    expect(ctx.publish).not.toHaveBeenCalled()
  })

  it('a violação 23505 deixa rastro no Sentry sem id nem conteúdo', async () => {
    await run(POST_B)

    expect(vi.mocked(Sentry.captureMessage).mock.calls).toEqual([
      ['story: id de post já usado fora do site', { level: 'warning', tags: { component: expect.any(String), action: name } }],
    ])
  })

  it('atualiza o post do próprio site sem regravar site_id', async () => {
    expect(await run(POST_A)).toEqual({ ok: true, data: { id: POST_A } })

    expect(post(POST_A)).toMatchObject({ site_id: SITE_A, status })
    expect(tables.social_deliveries).toHaveLength(deliveries)
  })

  it('cria o post novo no site do contexto', async () => {
    expect(await run(POST_NEW)).toEqual({ ok: true, data: { id: POST_NEW } })

    expect(post(POST_NEW)).toMatchObject({ site_id: SITE_A, status })
    expect(tables.social_deliveries).toHaveLength(deliveries)
  })
})
