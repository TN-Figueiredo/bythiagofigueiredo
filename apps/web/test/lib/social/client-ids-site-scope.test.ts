// recordFanInteraction e createAutoDraft usam o cliente de serviço e gravam no
// próprio site: um id citado pelo cliente precisa ser desse site.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeSiteDb, type Row } from '../../helpers/fake-site-db'

const SITE_A = '00000000-0000-4000-a000-00000000000a'
const SITE_B = '00000000-0000-4000-a000-00000000000b'
const POST_A = '00000000-0000-4000-a000-0000000000a2'
const POST_B = '00000000-0000-4000-a000-0000000000b2'
const LINK_A = '00000000-0000-4000-a000-0000000000a3'
const LINK_B = '00000000-0000-4000-a000-0000000000b3'
const BLOG_A = '00000000-0000-4000-a000-0000000000a4'
const BLOG_B = '00000000-0000-4000-a000-0000000000b4'
const NEWS_A = '00000000-0000-4000-a000-0000000000a5'
const CAMPAIGN_A = '00000000-0000-4000-a000-0000000000a6'

const ctx = vi.hoisted(() => ({ siteId: '', client: vi.fn() }))

vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: ctx.client }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn() }))
vi.mock('next/server', () => ({ after: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({
  getSiteContext: vi.fn(async () => ({ siteId: ctx.siteId, orgId: 'org-1', defaultLocale: 'pt-BR' })),
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: vi.fn().mockResolvedValue({ ok: true, user: { id: 'user-a' } }),
}))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))

import { recordFanInteraction } from '@/lib/social/actions/fans'
import { createAutoDraft, createSocialPost } from '@/lib/social/actions/posts'
import * as Sentry from '@sentry/nextjs'

let tables: Record<string, Row[]>

beforeEach(() => {
  tables = {
    social_posts: [
      { id: POST_A, site_id: SITE_A },
      { id: POST_B, site_id: SITE_B },
    ],
    tracked_links: [
      { id: LINK_A, site_id: SITE_A },
      { id: LINK_B, site_id: SITE_B },
    ],
    blog_posts: [
      { id: BLOG_A, site_id: SITE_A },
      { id: BLOG_B, site_id: SITE_B },
    ],
    newsletter_editions: [{ id: NEWS_A, site_id: SITE_A }],
    campaigns: [{ id: CAMPAIGN_A, site_id: SITE_A }],
    fan_interactions: [],
  }
  ctx.siteId = SITE_A
  ctx.client.mockImplementation(() => fakeSiteDb(tables))
})

const like = (ids: { post_id?: string; link_id?: string }) =>
  recordFanInteraction(SITE_A, {
    visitor_hash: 'v',
    platform: 'instagram',
    interaction_type: 'like',
    ...ids,
  })

describe('recordFanInteraction — separação por site', () => {
  it.each([
    ['post_id', { post_id: POST_B }, 'Post not found'],
    ['link_id', { link_id: LINK_B }, 'Link not found'],
    ['link_id junto de post_id próprio', { post_id: POST_A, link_id: LINK_B }, 'Link not found'],
  ])('recusa %s de outro site sem gravar', async (_nome, ids, erro) => {
    await expect(like(ids)).rejects.toThrow(erro)
    expect(tables.fan_interactions).toEqual([])
  })

  it('grava com ids do próprio site e sem ids', async () => {
    await like({ post_id: POST_A, link_id: LINK_A })
    await like({})
    expect(tables.fan_interactions).toHaveLength(2)
  })
})

describe('createAutoDraft — separação por site', () => {
  it('recusa conteúdo de outro site sem criar post', async () => {
    const before = tables.social_posts!.length

    expect(await createAutoDraft(BLOG_B, ['facebook'])).toEqual({ ok: false, error: 'Content not found' })

    expect(tables.social_posts).toHaveLength(before)
  })

  it.each([
    ['blog', BLOG_A],
    ['newsletter', NEWS_A],
    ['campanha', CAMPAIGN_A],
  ])('cria para %s do próprio site', async (_nome, contentId) => {
    await createAutoDraft(contentId, ['facebook'])

    expect(tables.social_posts!.at(-1)).toMatchObject({ site_id: SITE_A, source_content_id: contentId })
  })
})

describe('createSocialPost — separação por site', () => {
  const create = (sourceContentId: string, sourceContentType?: 'blog' | 'newsletter' | 'campaign' | 'video') =>
    createSocialPost({
      type: 'text',
      content: { title: 't' },
      platforms: ['bluesky'],
      sourceContentId,
      sourceContentType,
    })

  it.each(['blog', undefined] as const)('recusa conteúdo de outro site (tipo %s) sem gravar', async (tipo) => {
    const antes = tables.social_posts!.length

    expect(await create(BLOG_B, tipo)).toEqual({ ok: false, error: 'Content not found' })

    expect(tables.social_posts).toHaveLength(antes)
  })

  // O compositor manda campanha como 'blog'.
  it.each([
    ['blog', BLOG_A],
    ['blog', CAMPAIGN_A],
    ['campaign', CAMPAIGN_A],
    ['newsletter', NEWS_A],
  ] as const)('aceita %s do próprio site', async (tipo, id) => {
    expect(await create(id, tipo)).toMatchObject({ ok: true })
    expect(tables.social_posts!.at(-1)).toMatchObject({ site_id: SITE_A, source_content_id: id })
  })
})

describe('isSiteContent — erro de consulta', () => {
  const dbError = { code: '57014', message: 'statement timeout' }

  // Só a tabela indicada responde erro; as outras seguem no banco falso.
  const failOn = (broken: string) => {
    const db = fakeSiteDb(tables)
    const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: null, error: dbError }) }
    ctx.client.mockImplementation(() => ({ from: (t: string) => (t === broken ? q : db.from(t)) }))
  }

  it('createSocialPost lança o erro em vez de dizer que o conteúdo não existe', async () => {
    failOn('blog_posts')
    const antes = tables.social_posts!.length

    await expect(
      createSocialPost({
        type: 'text',
        content: { title: 't' },
        platforms: ['bluesky'],
        sourceContentId: BLOG_A,
        sourceContentType: 'blog',
      }),
    ).rejects.toBe(dbError)

    expect(Sentry.captureException).toHaveBeenCalledWith(dbError, expect.anything())
    expect(tables.social_posts).toHaveLength(antes)
  })

  it('createAutoDraft devolve falha e reporta, sem "Content not found"', async () => {
    failOn('blog_posts')

    expect(await createAutoDraft(BLOG_A, ['facebook'])).toEqual({ ok: false, error: 'Failed to create auto draft' })

    expect(Sentry.captureException).toHaveBeenCalledWith(dbError, expect.anything())
  })

  it('erro numa tabela não atrapalha quando outra confirma o conteúdo', async () => {
    failOn('blog_posts')

    expect(
      await createSocialPost({
        type: 'text',
        content: { title: 't' },
        platforms: ['bluesky'],
        sourceContentId: CAMPAIGN_A,
        sourceContentType: 'blog',
      }),
    ).toMatchObject({ ok: true })
  })
})
