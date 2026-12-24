import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as authGuards from '../../lib/cms/auth-guards'

vi.mock('../../lib/cms/auth-guards', () => ({
  requireSiteAdminForRow: vi.fn().mockResolvedValue({ siteId: 's1' }),
}))

vi.mock('../../lib/cms/site-context', () => ({
  getSiteContext: () => Promise.resolve({ siteId: 's1', orgId: 'o1', defaultLocale: 'pt-BR' }),
}))

const getByIdMock = vi.fn().mockResolvedValue({
  id: 'p1',
  site_id: 's1',
  status: 'draft',
  translations: [{ locale: 'pt-BR', slug: 'hello' }],
})
const updateMock = vi.fn().mockResolvedValue({
  id: 'p1',
  site_id: 's1',
  translations: [{ locale: 'pt-BR', slug: 'hello' }],
})
const publishMock = vi.fn().mockResolvedValue({
  id: 'p1',
  site_id: 's1',
  translations: [{ locale: 'pt-BR', slug: 'hello' }],
})
const unpublishMock = vi.fn().mockResolvedValue({
  id: 'p1',
  site_id: 's1',
  translations: [{ locale: 'pt-BR', slug: 'hello' }],
})
const archiveMock = vi.fn().mockResolvedValue({
  id: 'p1',
  site_id: 's1',
  translations: [{ locale: 'pt-BR', slug: 'hello' }],
})
const deleteMock = vi.fn().mockResolvedValue(undefined)
vi.mock('../../lib/cms/repositories', () => ({
  postRepo: () => ({
    getById: getByIdMock,
    update: updateMock,
    publish: publishMock,
    unpublish: unpublishMock,
    archive: archiveMock,
    delete: deleteMock,
  }),
}))

vi.mock('../../lib/cms/registry', () => ({ blogRegistry: {} }))

vi.mock('@tn-figueiredo/cms', async () => {
  const actual = await vi.importActual<object>('@tn-figueiredo/cms')
  return {
    ...actual,
    compileMdx: vi.fn().mockResolvedValue({ compiledSource: 'src', toc: [], readingTimeMin: 1 }),
  }
})

// SEO cache-invalidation helpers (introduced in PR-B). The action layer now
// calls these instead of raw `revalidatePath` per Sprint 5b PR-C plan.
const { revalidateBlogPostSeoMock } = vi.hoisted(() => ({
  revalidateBlogPostSeoMock: vi.fn(),
}))
vi.mock('@/lib/seo/cache-invalidation', () => ({
  revalidateBlogPostSeo: revalidateBlogPostSeoMock,
  revalidateCampaignSeo: vi.fn(),
  revalidateSiteBranding: vi.fn(),
}))

const { captureException } = vi.hoisted(() => ({ captureException: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException }))

const { createSocialMock } = vi.hoisted(() => ({ createSocialMock: vi.fn(() => Promise.resolve()) }))
vi.mock('@/lib/social/create-from-content', () => ({ createSocialPostFromContent: createSocialMock }))
vi.mock('@/lib/social/distribution-to-config', () => ({ distributionToSocialConfig: () => ({}) }))

vi.mock('next/cache', () => ({ updateTag: vi.fn(), revalidatePath: vi.fn(), revalidateTag: vi.fn() }))

const { syncPipelineMock } = vi.hoisted(() => ({ syncPipelineMock: vi.fn(() => Promise.resolve()) }))
vi.mock('@/lib/pipeline/blog-sync', () => ({ syncPipelineOnPostStatusChange: syncPipelineMock }))

// Service-client mock used for the seo_extras workaround (the cms package's
// UpdatePostInput.translation type doesn't include seo_extras, so the action
// applies it via a direct supabase update on blog_translations).
const { seoExtrasUpdateEqMock, seoExtrasUpdateBuilder, seoExtrasUpdateMock, fromMock } = vi.hoisted(() => {
  const seoExtrasUpdateEqMock = vi.fn(() => ({
    select: () => Promise.resolve({ data: [{ id: 'x' }], error: null }),
  }))
  const seoExtrasUpdateBuilder = {
    eq: vi.fn(() => ({ eq: seoExtrasUpdateEqMock })),
  }
  const seoExtrasUpdateMock = vi.fn(() => seoExtrasUpdateBuilder)
  // The fromMock returns the same object for any table — the read chain
  // (publishPost's distribution_plan fetch) lives alongside the update mock.
  const fromMock = vi.fn(() => ({
    update: seoExtrasUpdateMock,
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        single: vi.fn(() => Promise.resolve({ data: { distribution_plan: {} }, error: null })),
      })),
    })),
  }))
  return { seoExtrasUpdateEqMock, seoExtrasUpdateBuilder, seoExtrasUpdateMock, fromMock }
})
// Fim de um update: `.select('id')` devolve a linha gravada, ou o erro pedido.
const { gravou } = vi.hoisted(() => ({
  gravou: (res: { error: unknown } = { error: null }) => {
    const q = {
      eq: () => q,
      select: () => Promise.resolve({ data: res.error ? null : [{ id: 'x' }], error: res.error }),
    }
    return q
  },
}))
// A linha do idioma já existe nestes casos; a criação está em test/cms/blog-novo-idioma.test.ts.
vi.mock('@/lib/cms/blog-locale', async (orig) => ({
  ...(await orig<typeof import('@/lib/cms/blog-locale')>()),
  ensureTranslation: async () => ({ ok: true, created: false }),
  findIncompleteLanguages: async () => ({ ok: true, problems: new Map() }),
}))
vi.mock('../../lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({ from: fromMock }),
}))

import {
  savePost,
  publishPost,
  unpublishPost,
  archivePost,
  deletePost,
} from '../../src/app/cms/(authed)/blog/[id]/edit/actions'

describe('savePost', () => {
  beforeEach(() => {
    vi.mocked(authGuards.requireSiteAdminForRow).mockResolvedValue({ siteId: 's1' })
    revalidateBlogPostSeoMock.mockClear()
    updateMock.mockClear()
    seoExtrasUpdateMock.mockClear()
    seoExtrasUpdateBuilder.eq.mockClear()
    seoExtrasUpdateEqMock.mockClear()
    fromMock.mockClear()
  })

  it('returns ok for valid input', async () => {
    const result = await savePost('p1', 'pt-BR', {
      content_mdx: '# Hello',
      title: 'Hello',
      slug: 'hello',
    })
    expect(result.ok).toBe(true)
  })

  it('returns validation error for empty title', async () => {
    const result = await savePost('p1', 'pt-BR', { content_mdx: '', title: '', slug: 'x' })
    expect(result.ok).toBe(false)
    if (!result.ok && result.error === 'validation_failed') {
      expect(result.fields.title).toBeTruthy()
    }
  })

  it('returns validation error for empty slug', async () => {
    const result = await savePost('p1', 'pt-BR', { content_mdx: '', title: 'Ok', slug: '' })
    expect(result.ok).toBe(false)
    if (!result.ok && result.error === 'validation_failed') {
      expect(result.fields.slug).toBeTruthy()
    }
  })

  it('calls revalidateBlogPostSeo with site/post/locale/slug', async () => {
    await savePost('p1', 'pt-BR', {
      content_mdx: '# Hi',
      title: 'Hello',
      slug: 'hello',
    })
    expect(revalidateBlogPostSeoMock).toHaveBeenCalledWith('s1', 'p1', 'pt-BR', 'hello')
  })
})

describe('savePost: gravação do corpo que volta com {error}', () => {
  const corpo = { content_mdx: '', title: 'T', slug: 's', content_json: { type: 'doc', content: [] } }
  const falha = { error: { message: 'boom' } }
  const eqDuplo = () => gravou()

  beforeEach(() => {
    vi.mocked(authGuards.requireSiteAdminForRow).mockResolvedValue({ siteId: 's1' })
  })

  it.each([
    ['blog_translations.update', 'blog_translations', { update: () => gravou(falha) }],
    ['blog_posts.update', 'blog_posts', { update: () => gravou(falha) }],
    ['post_hashtags.delete', 'post_hashtags', { delete: () => ({ eq: () => Promise.resolve(falha) }) }],
    ['post_hashtags.insert', 'post_hashtags', { delete: () => ({ eq: () => Promise.resolve({ error: null }) }), insert: () => Promise.resolve(falha) }],
  ])('%s', async (_nome, alvo, builder) => {
    const padrao = fromMock.getMockImplementation()!
    fromMock.mockImplementation(((table: string) =>
      table === alvo ? builder : { update: eqDuplo }) as never)
    try {
      const result = await savePost('p1', 'pt-BR', { ...corpo, tag_id: 't1', hashtag_ids: ['h1'] })
      expect(result).toEqual({ ok: false, error: 'db_error', message: 'boom' })
    } finally {
      fromMock.mockImplementation(padrao)
    }
  })

  it('MDX: erro ao gravar seo_extras ou hashtags também volta', async () => {
    const padrao = fromMock.getMockImplementation()!
    fromMock.mockImplementation((() => ({
      update: eqDuplo,
      delete: () => ({ eq: () => Promise.resolve(falha) }),
    })) as never)
    try {
      const result = await savePost('p1', 'pt-BR', { content_mdx: '# a', title: 'T', slug: 's', hashtag_ids: [] })
      expect(result).toEqual({ ok: false, error: 'db_error', message: 'boom' })
    } finally {
      fromMock.mockImplementation(padrao)
    }
  })
})

describe('savePost MDX: cada escrita que volta com {error}', () => {
  const falha = { error: { message: 'boom' } }
  const ok = { error: null }
  // O update falha só quando o patch tem a coluna: separa seo_extras do txPatch na mesma tabela.
  const porColuna = (coluna?: string) => ({
    update: (patch: Record<string, unknown>) => {
      return gravou(coluna && coluna in patch ? falha : ok)
    },
    delete: () => ({ eq: () => Promise.resolve(ok) }),
    insert: () => Promise.resolve(ok),
  })
  const semFalha = porColuna()

  beforeEach(() => {
    vi.mocked(authGuards.requireSiteAdminForRow).mockResolvedValue({ siteId: 's1' })
  })

  it.each([
    ['seo_extras', 'blog_translations', porColuna('seo_extras')],
    ['txPatch', 'blog_translations', porColuna('colophon')],
    ['blog_posts.update', 'blog_posts', porColuna('tag_id')],
    ['post_hashtags.insert', 'post_hashtags', { ...semFalha, insert: () => Promise.resolve(falha) }],
  ])('%s', async (_nome, alvo, builder) => {
    const padrao = fromMock.getMockImplementation()!
    fromMock.mockImplementation(((table: string) => (table === alvo ? builder : semFalha)) as never)
    try {
      const result = await savePost('p1', 'pt-BR', {
        content_mdx: `---\nseo_extras:\n  faq:\n    - q: "Q1?"\n      a: "A1."\n---\n# Body`,
        title: 'T',
        slug: 's',
        colophon: 'c',
        tag_id: 't1',
        hashtag_ids: ['h1'],
      })
      expect(result).toEqual({ ok: false, error: 'db_error', message: 'boom' })
    } finally {
      fromMock.mockImplementation(padrao)
    }
  })
})

describe('savePost frontmatter parsing', () => {
  beforeEach(() => {
    vi.mocked(authGuards.requireSiteAdminForRow).mockResolvedValue({ siteId: 's1' })
    updateMock.mockClear()
    seoExtrasUpdateMock.mockClear()
    seoExtrasUpdateBuilder.eq.mockClear()
    seoExtrasUpdateEqMock.mockClear()
    fromMock.mockClear()
  })

  it('strips frontmatter from content_mdx and persists seo_extras', async () => {
    const mdx = `---\nseo_extras:\n  faq:\n    - q: "Q1?"\n      a: "A1."\n---\n# Body`
    const result = await savePost('p1', 'pt-BR', {
      content_mdx: mdx,
      title: 'T',
      slug: 'frontmatter-post',
    })
    expect(result.ok).toBe(true)
    // The cms-package update receives the stripped content (no `---`).
    const updateCall = updateMock.mock.calls[0]
    expect(updateCall).toBeDefined()
    const patch = updateCall![1] as { translation?: { content_mdx?: string } }
    expect(patch.translation?.content_mdx).toBeDefined()
    expect(patch.translation!.content_mdx).not.toMatch(/^---/)
    expect(patch.translation!.content_mdx).toContain('# Body')
    // seo_extras workaround: direct supabase update on blog_translations.
    expect(fromMock).toHaveBeenCalledWith('blog_translations')
    expect(seoExtrasUpdateMock).toHaveBeenCalledWith({
      seo_extras: { faq: [{ q: 'Q1?', a: 'A1.' }] },
    })
  })

  it('returns invalid_seo_extras error shape for malformed frontmatter', async () => {
    const mdx = `---\nseo_extras:\n  faq:\n    - q: ""\n      a: "x"\n---\n# Body`
    const result = await savePost('p1', 'pt-BR', {
      content_mdx: mdx,
      title: 'T',
      slug: 's',
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toBe('invalid_seo_extras')
    }
    // No DB write should happen on validation failure.
    expect(updateMock).not.toHaveBeenCalled()
  })

  it('leaves seo_extras null and content unchanged when no frontmatter', async () => {
    const mdx = '# Plain body, no frontmatter'
    const result = await savePost('p1', 'pt-BR', {
      content_mdx: mdx,
      title: 'T',
      slug: 's',
    })
    expect(result.ok).toBe(true)
    const updateCall = updateMock.mock.calls[0]
    expect(updateCall).toBeDefined()
    const patch = updateCall![1] as { translation?: { content_mdx?: string } }
    expect(patch.translation!.content_mdx).toBe(mdx)
    // Sem campo do post nem frontmatter: nada de update direto.
    expect(fromMock).not.toHaveBeenCalledWith('blog_posts')
    expect(fromMock).not.toHaveBeenCalledWith('blog_translations')
  })
})

describe('publishPost', () => {
  beforeEach(() => {
    vi.mocked(authGuards.requireSiteAdminForRow).mockResolvedValue({ siteId: 's1' })
    revalidateBlogPostSeoMock.mockClear()
  })

  it('calls postRepo.publish + revalidates each translation via SEO helper', async () => {
    publishMock.mockResolvedValueOnce({
      id: 'p1',
      site_id: 's1',
      translations: [
        { locale: 'pt-BR', slug: 'hello' },
        { locale: 'en', slug: 'hello-en' },
      ],
    })
    await publishPost('p1')
    expect(revalidateBlogPostSeoMock).toHaveBeenCalledWith('s1', 'p1', 'pt-BR', 'hello')
    expect(revalidateBlogPostSeoMock).toHaveBeenCalledWith('s1', 'p1', 'en', 'hello-en')
  })

  it('falha depois de publicado vai para o Sentry e não muda o resultado', async () => {
    revalidateBlogPostSeoMock.mockImplementationOnce(() => { throw new Error('revalidate') })
    fromMock.mockImplementationOnce(() => { throw new Error('distribution') })
    await expect(publishPost('p1')).resolves.toBeUndefined()
    for (const step of ['revalidate', 'distribution']) {
      expect(captureException).toHaveBeenCalledWith(
        expect.objectContaining({ message: step }),
        { tags: { context: 'blog-after-write', step }, extra: { postId: 'p1' } },
      )
    }
  })

  it('distribuição planejada ainda vira post social', async () => {
    createSocialMock.mockClear()
    const rows = { data: { distribution_plan: { instagram: 'now' } }, error: null }
    const chain = { eq: () => ({ single: () => Promise.resolve(rows), then: (r: (v: unknown) => void) => r({ data: [] }) }) }
    fromMock.mockImplementationOnce((() => ({ select: () => chain })) as never)
    fromMock.mockImplementationOnce((() => ({ select: () => chain })) as never)
    await publishPost('p1')
    expect(createSocialMock).toHaveBeenCalledWith(expect.objectContaining({ contentId: 'p1', origin: 'publish_modal' }))
  })

  it('social auto e pipeline-sync acontecem mesmo com o revalidate lançando', async () => {
    createSocialMock.mockClear()
    syncPipelineMock.mockClear()
    revalidateBlogPostSeoMock.mockImplementationOnce(() => { throw new Error('revalidate') })
    publishMock.mockResolvedValueOnce({
      id: 'p1', site_id: 's1', translations: [{ locale: 'pt-BR', slug: 'hello' }],
      social_config: { enabled: true, platforms: [] },
    })
    await publishPost('p1')
    await vi.waitFor(() => {
      expect(createSocialMock).toHaveBeenCalledWith(expect.objectContaining({ contentId: 'p1', origin: 'auto' }))
      expect(syncPipelineMock).toHaveBeenCalledWith('p1', 'published', 'draft')
    })
  })

  it('revalidate que lança no primeiro idioma não pula o segundo', async () => {
    revalidateBlogPostSeoMock.mockImplementationOnce(() => { throw new Error('revalidate') })
    publishMock.mockResolvedValueOnce({
      id: 'p1', site_id: 's1',
      translations: [{ locale: 'pt-BR', slug: 'hello' }, { locale: 'en', slug: 'hello-en' }],
    })
    await publishPost('p1')
    expect(revalidateBlogPostSeoMock).toHaveBeenCalledWith('s1', 'p1', 'en', 'hello-en')
  })

  const sentryDe = (step: string) => [
    expect.anything(),
    { tags: { context: 'blog-after-write', step }, extra: { postId: 'p1' } },
  ] as const

  it('post social que lança antes de devolver promessa vai para o Sentry', async () => {
    captureException.mockClear()
    createSocialMock.mockImplementationOnce(() => { throw new Error('sync') })
    publishMock.mockResolvedValueOnce({
      id: 'p1', site_id: 's1', translations: [], social_config: { enabled: true, platforms: [] },
    })
    await publishPost('p1')
    await vi.waitFor(() => expect(captureException).toHaveBeenCalledWith(...sentryDe('social')))
  })

  it.each([
    ['distribution_plan', 0],
    ['hashtags', 1],
  ])('erro na leitura de %s da distribuição vai para o Sentry', async (_nome, quebrada) => {
    captureException.mockClear()
    createSocialMock.mockClear()
    const chain = (i: number) => {
      const res = i === quebrada
        ? { data: null, error: { message: 'boom' } }
        : { data: { distribution_plan: { instagram: 'now' } }, error: null }
      return { eq: () => ({ single: () => Promise.resolve(res), then: (r: (v: unknown) => void) => r(res) }) }
    }
    fromMock.mockImplementationOnce((() => ({ select: () => chain(0) })) as never)
    if (quebrada === 1) fromMock.mockImplementationOnce((() => ({ select: () => chain(1) })) as never)
    await publishPost('p1')
    expect(captureException).toHaveBeenCalledWith(...sentryDe('distribution'))
    expect(createSocialMock).not.toHaveBeenCalled()
  })

  it('falha ao publicar continua falhando', async () => {
    publishMock.mockRejectedValueOnce(new Error('db'))
    await expect(publishPost('p1')).rejects.toThrow('db')
  })
})

describe('unpublishPost', () => {
  beforeEach(() => {
    vi.mocked(authGuards.requireSiteAdminForRow).mockResolvedValue({ siteId: 's1' })
    revalidateBlogPostSeoMock.mockClear()
  })

  it('revalidates per translation via SEO helper', async () => {
    await unpublishPost('p1')
    expect(revalidateBlogPostSeoMock).toHaveBeenCalledWith('s1', 'p1', 'pt-BR', 'hello')
  })

  it('despublicado: revalidate que lança não muda o resultado', async () => {
    revalidateBlogPostSeoMock.mockImplementationOnce(() => { throw new Error('revalidate') })
    await expect(unpublishPost('p1')).resolves.toBeUndefined()
  })

  it('despublicado: o segundo idioma revalida mesmo se o primeiro lançar', async () => {
    revalidateBlogPostSeoMock.mockImplementationOnce(() => { throw new Error('revalidate') })
    unpublishMock.mockResolvedValueOnce({
      id: 'p1', site_id: 's1',
      translations: [{ locale: 'pt-BR', slug: 'hello' }, { locale: 'en', slug: 'hello-en' }],
    })
    await unpublishPost('p1')
    expect(revalidateBlogPostSeoMock).toHaveBeenCalledWith('s1', 'p1', 'en', 'hello-en')
  })

  it('falha ao despublicar continua falhando', async () => {
    unpublishMock.mockRejectedValueOnce(new Error('db'))
    await expect(unpublishPost('p1')).rejects.toThrow('db')
  })
})

// Regression test for Sprint 5b PR-C bug fix: archivePost previously only
// revalidated the index `/blog/${locale}` page, missing the slug page. The
// new helper call ensures the slug page is also re-rendered after archiving.
describe('archivePost slug-page regression', () => {
  beforeEach(() => {
    vi.mocked(authGuards.requireSiteAdminForRow).mockResolvedValue({ siteId: 's1' })
    revalidateBlogPostSeoMock.mockClear()
  })

  it('revalidates BOTH the index and the slug page (was: index only)', async () => {
    archiveMock.mockResolvedValueOnce({
      id: 'p1',
      site_id: 's1',
      translations: [{ locale: 'pt-BR', slug: 'hello' }],
    })
    await archivePost('p1')
    // The helper covers /pt/blog + /pt/blog/hello + tag invalidations.
    expect(revalidateBlogPostSeoMock).toHaveBeenCalledWith('s1', 'p1', 'pt-BR', 'hello')
  })
})

describe('savePost URL-encodes slug when calling SEO helper', () => {
  beforeEach(() => {
    vi.mocked(authGuards.requireSiteAdminForRow).mockResolvedValue({ siteId: 's1' })
    revalidateBlogPostSeoMock.mockClear()
  })

  it('passes the raw slug through (helper handles encoding internally)', async () => {
    await savePost('p1', 'pt-BR', {
      content_mdx: '# Hi',
      title: 'Olá',
      slug: 'ação-e-reação',
    })
    expect(revalidateBlogPostSeoMock).toHaveBeenCalledWith(
      's1',
      'p1',
      'pt-BR',
      'ação-e-reação',
    )
  })
})

describe('deletePost discriminated result', () => {
  beforeEach(() => {
    vi.mocked(authGuards.requireSiteAdminForRow).mockResolvedValue({ siteId: 's1' })
    getByIdMock.mockReset()
    deleteMock.mockReset()
    deleteMock.mockResolvedValue(undefined)
    revalidateBlogPostSeoMock.mockClear()
  })

  it('returns ok:true when post is draft and delete succeeds', async () => {
    getByIdMock.mockResolvedValueOnce({
      id: 'p1',
      site_id: 's1',
      status: 'draft',
      translations: [{ locale: 'pt-BR', slug: 'hi' }],
    })
    const result = await deletePost('p1')
    expect(result).toEqual({ ok: true })
    expect(deleteMock).toHaveBeenCalledWith('p1')
    expect(revalidateBlogPostSeoMock).toHaveBeenCalledWith('s1', 'p1', 'pt-BR', 'hi')
  })

  it('returns not_found when repo returns null (stale id)', async () => {
    getByIdMock.mockResolvedValueOnce(null)
    const result = await deletePost('gone')
    expect(result).toEqual({ ok: false, error: 'not_found' })
    expect(deleteMock).not.toHaveBeenCalled()
  })

  it('returns already_published when status transitioned to published between list render and click', async () => {
    getByIdMock.mockResolvedValueOnce({
      id: 'p1',
      site_id: 's1',
      status: 'published',
      translations: [{ locale: 'pt-BR', slug: 'hi' }],
    })
    const result = await deletePost('p1')
    expect(result).toEqual({ ok: false, error: 'already_published' })
    expect(deleteMock).not.toHaveBeenCalled()
  })

  it('returns db_error when the delete call throws', async () => {
    getByIdMock.mockResolvedValueOnce({
      id: 'p1',
      site_id: 's1',
      status: 'draft',
      translations: [{ locale: 'pt-BR', slug: 'hi' }],
    })
    deleteMock.mockRejectedValueOnce(new Error('boom'))
    const result = await deletePost('p1')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toBe('db_error')
      expect(result.message).toBe('boom')
    }
  })
})

describe('authorization', () => {
  it('savePost throws when requireSiteAdminForRow throws forbidden', async () => {
    vi.mocked(authGuards.requireSiteAdminForRow).mockRejectedValueOnce(new Error('forbidden'))
    await expect(
      savePost('p1', 'pt-BR', { content_mdx: '', title: 'T', slug: 's' }),
    ).rejects.toThrow(/forbidden/)
  })

  it('publishPost throws when requireSiteAdminForRow throws forbidden', async () => {
    vi.mocked(authGuards.requireSiteAdminForRow).mockRejectedValueOnce(new Error('forbidden'))
    await expect(publishPost('p1')).rejects.toThrow(/forbidden/)
  })
})
