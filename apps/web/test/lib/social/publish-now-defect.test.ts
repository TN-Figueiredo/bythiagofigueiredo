// DEFEITO ATUAL (não consertado, decisão do dono): publishStoryNow, publishDraftPost e
// createSocialPost com publishNow gravam 'publishing' antes de chamar publishSocialPost,
// que só assume post em 'draft' ou 'scheduled' e retorna sem publicar.
// Estes testes descrevem o comportamento de hoje; quem consertar deve invertê-los.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeSiteDb, type Row } from '../../helpers/fake-site-db'

const SITE = '00000000-0000-4000-a000-00000000000a'
const POST = '00000000-0000-4000-a000-0000000000a2'

const ctx = vi.hoisted(() => ({ client: vi.fn(), tasks: [] as Promise<unknown>[] }))

vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: ctx.client }))
vi.mock('next/server', () => ({ after: (p: Promise<unknown>) => ctx.tasks.push(p) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({
  getSiteContext: vi.fn(async () => ({ siteId: SITE, orgId: 'org-1', defaultLocale: 'pt-BR' })),
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: vi.fn().mockResolvedValue({ ok: true, user: { id: 'user-a' } }),
}))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))

import { publishStoryNow } from '@/lib/social/actions/story-publish'
import { createSocialPost, publishDraftPost } from '@/lib/social/actions/posts'
import { publishSocialPost } from '@/lib/social/workflows'

const SLIDE = {
  version: 1 as const,
  canvas: { width: 1080, height: 1920, aspectRatio: '9:16' },
  background: { type: 'solid' as const, color: '#000000' },
  elements: [] as [],
}

let tables: Record<string, Row[]>
let touched: string[]

beforeEach(() => {
  ctx.tasks.length = 0
  touched = []
  tables = {
    social_posts: [{ id: POST, site_id: SITE, status: 'draft', type: 'text', content: {} }],
    social_deliveries: [{ id: 'd1', post_id: POST, connection_id: 'conn-a', provider: 'instagram', format: 'story', status: 'pending' }],
    social_connections: [{ id: 'conn-a', site_id: SITE, provider: 'instagram', revoked_at: null }],
  }
  const db = fakeSiteDb(tables)
  ctx.client.mockImplementation(() => ({
    from: (table: string) => {
      touched.push(table)
      return db.from(table)
    },
  }))
})

/** Roda o que foi para o after() e confirma que nada saiu do lugar. */
async function expectStuck(postId: string) {
  expect(ctx.tasks).toHaveLength(1)
  touched = []
  await Promise.all(ctx.tasks)
  expect(tables.social_posts!.find((p) => p.id === postId)).toMatchObject({ status: 'publishing' })
  expect(tables.social_deliveries!.filter((d) => d.post_id === postId).map((d) => d.status)).toEqual(['pending'])
}

describe('DEFEITO ATUAL: "publicar agora" nunca publica', () => {
  it('publishStoryNow responde ok e o post fica em publishing', async () => {
    expect(await publishStoryNow(SITE, POST, [SLIDE])).toMatchObject({ ok: true })
    await expectStuck(POST)
  })

  it('publishDraftPost responde ok e o post fica em publishing', async () => {
    expect(await publishDraftPost(POST)).toEqual({ ok: true, data: undefined })
    await expectStuck(POST)
  })

  it('createSocialPost com publishNow responde ok e o post fica em publishing', async () => {
    const result = await createSocialPost({
      type: 'text',
      content: { title: 't' },
      platforms: ['instagram'],
      publishNow: true,
    })
    expect(result.ok).toBe(true)
    await expectStuck((result as { data: { id: string } }).data.id)
  })

  it('a recuperação do cron (mesmo publishSocialPost) não destrava nem lê as entregas', async () => {
    tables.social_posts![0]!.status = 'publishing'

    await publishSocialPost(tables.social_posts![0] as never)

    expect(touched).toEqual(['social_posts'])
    expect(tables.social_posts![0]).toMatchObject({ status: 'publishing' })
  })

  it('controle: em draft o mesmo publishSocialPost assume o post e segue', async () => {
    // Sem entregas o fluxo para antes de renderizar ou falar com qualquer provedor.
    tables.social_deliveries = []

    await publishSocialPost(tables.social_posts![0] as never)

    expect(touched).toContain('social_deliveries')
    expect(tables.social_posts![0]).toMatchObject({ status: 'failed' })
  })
})
