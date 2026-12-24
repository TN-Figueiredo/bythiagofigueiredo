// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const h = vi.hoisted(() => ({
  item: {} as Record<string, unknown>,
  defaultLocale: 'pt-BR',
  reads: [] as Array<Array<[string, unknown]>>,
  relinked: null as { blog_post_id: string } | null,
  createPost: vi.fn(),
  capture: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  },
  unstable_rethrow: (e: unknown) => {
    if (e instanceof Error && /^(REDIRECT:|NOT_FOUND)/.test(e.message)) throw e
  },
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({ requireSiteScope: async () => ({ ok: true, user: { id: 'u-1' } }) }))
vi.mock('@tn-figueiredo/cms-ui/client', () => ({ CmsTopbar: () => null }))
vi.mock('@/lib/cms/site-context', () => ({
  getSiteContext: async () => ({ siteId: 'site-1', defaultLocale: h.defaultLocale }),
}))
vi.mock('@/lib/cms/require-cms-page', () => ({ requireCmsPage: async () => ({ siteId: 'site-1', userId: 'u-1' }) }))
vi.mock('@/lib/pipeline/load-pipeline-detail', () => ({
  loadPipelineItemDetail: async () => ({ item: h.item, history: [], dependencies: [] }),
}))
vi.mock('@/app/cms/(authed)/pipeline/_components/pipeline-item-detail', () => ({
  PipelineItemDetail: () => <div>DETALHE</div>,
}))
vi.mock('@/lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({
    from: () => {
      const filters: Array<[string, unknown]> = []
      h.reads.push(filters)
      const q = {
        select: () => q,
        eq: (col: string, val: unknown) => {
          filters.push([col, val])
          return q
        },
        single: async () => ({ data: h.reads.length === 1 ? h.item : h.relinked }),
      }
      return q
    },
  }),
}))
vi.mock('@/app/cms/(authed)/blog/actions', () => ({ createPostFromPipeline: h.createPost }))
vi.mock('@/lib/sentry-wrap', () => ({ captureServerActionError: h.capture }))

import PipelineItemPage from '@/app/cms/(authed)/pipeline/items/[id]/page'
import { GET } from '@/app/cms/(authed)/blog/from-pipeline/[pipelineId]/route'

const AVISO = 'Não foi possível abrir o editor deste item.'
const RETRY = 'href="/cms/blog/from-pipeline/p-1"'
const open = async (query: Record<string, string> = {}) =>
  renderToStaticMarkup(
    await PipelineItemPage({ params: Promise.resolve({ id: 'p-1' }), searchParams: Promise.resolve(query) }),
  )
const bridge = () => GET(new Request('http://x'), { params: Promise.resolve({ pipelineId: 'p-1' }) })
const VOLTA = 'REDIRECT:/cms/pipeline/items/p-1?detalhe=1'

beforeEach(() => {
  vi.clearAllMocks()
  h.item = { id: 'p-1', blog_post_id: null, format: 'blog_post', language: 'pt-br', is_archived: false, code: 'c' }
  h.defaultLocale = 'pt-BR'
  h.reads = []
  h.relinked = null
})

describe('página do item sem laço', () => {
  it('arquivado sem post mostra o detalhe direto', async () => {
    h.item.is_archived = true
    const html = await open()
    expect(html).toContain('DETALHE')
    expect(html).not.toContain(AVISO)
  })

  it('arquivado com o marcador não oferece tentar de novo', async () => {
    h.item.is_archived = true
    const html = await open({ detalhe: '1' })
    expect(html).toContain('DETALHE')
    expect(html).not.toContain(RETRY)
  })

  it('com o marcador mostra detalhe, aviso e tentar de novo', async () => {
    const html = await open({ detalhe: '1' })
    expect(html).toContain('DETALHE')
    expect(html).toContain(AVISO)
    expect(html).toContain(RETRY)
  })

  it('aviso no idioma da tela', async () => {
    h.defaultLocale = 'en'
    const html = await open({ detalhe: '1' })
    expect(html).toContain('open the editor for this item.')
    expect(html).not.toContain(AVISO)
  })

  it('sem marcador, item de blog segue para a criação', async () => {
    await expect(open()).rejects.toThrow('REDIRECT:/cms/blog/from-pipeline/p-1')
  })

  it('post ligado segue ao editor, mesmo com marcador ou arquivado', async () => {
    h.item.blog_post_id = 'post-9'
    h.item.is_archived = true
    await expect(open({ detalhe: '1' })).rejects.toThrow('REDIRECT:/cms/blog/post-9/edit')
  })
})

describe('rota de criação, volta por falha', () => {
  it('falha genérica volta com marcador, registra só ids e relê no site', async () => {
    h.createPost.mockResolvedValue({ ok: false, error: 'db down' })
    await expect(bridge()).rejects.toThrow(VOLTA)
    expect(h.reads[1]).toContainEqual(['site_id', 'site-1'])
    expect(h.capture).toHaveBeenCalledWith(expect.any(Error), {
      action: 'create_post_from_pipeline',
      site_id: 'site-1',
      pipeline_id: 'p-1',
    })
  })

  it('quem só vê (a action lança) volta com marcador', async () => {
    h.createPost.mockRejectedValue(new Error('forbidden'))
    await expect(bridge()).rejects.toThrow(VOLTA)
    expect(h.capture).not.toHaveBeenCalled()
  })

  it('corrida perdida vai ao editor sem registrar erro', async () => {
    h.createPost.mockResolvedValue({ ok: false, error: 'Item already linked to a blog post' })
    h.relinked = { blog_post_id: 'post-9' }
    await expect(bridge()).rejects.toThrow('REDIRECT:/cms/blog/post-9/edit')
    expect(h.capture).not.toHaveBeenCalled()
  })

  it('arquivado vai ao detalhe sem marcador e sem criar', async () => {
    h.item.is_archived = true
    await expect(bridge()).rejects.toThrow(/^REDIRECT:\/cms\/pipeline\/items\/p-1$/)
    expect(h.createPost).not.toHaveBeenCalled()
    expect(h.capture).not.toHaveBeenCalled()
  })

  it('post ligado vai direto ao editor sem criar', async () => {
    h.item.blog_post_id = 'post-9'
    await expect(bridge()).rejects.toThrow('REDIRECT:/cms/blog/post-9/edit')
    expect(h.createPost).not.toHaveBeenCalled()
  })
})
