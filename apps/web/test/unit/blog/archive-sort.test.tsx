// @vitest-environment jsdom
/** "Recentes" e "não lidos" ordenam pelo instante completo da publicação, não pelo dia. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'

let search = ''
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search),
}))
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-locale': 'pt-BR', host: 'exemplo.test' }) }))
vi.mock('@/lib/cms/site-context', () => ({
  tryGetSiteContext: async () => ({ siteId: 's1', primaryDomain: 'exemplo.test' }),
}))
vi.mock('@/lib/seo/config', () => ({ getSiteSeoConfig: async () => null }))

/** Na ordem do servidor. Todos do mesmo dia; `p0` entra fora do lugar de propósito. */
const rows = [
  ['p0', '2026-03-10T08:00:00+00:00'],
  ['p3', '2026-03-10T18:00:00.5+00:00'],
  ['p2', '2026-03-10T18:00:00+00:00'],
  ['p1', '2026-03-10T09:00:00+00:00'],
].map(([id, publishedAt]) => ({
  slug: id,
  title: `Post ${id}`,
  excerpt: null,
  reading_time_min: 2,
  cover_image_url: null,
  blog_posts: {
    id,
    published_at: publishedAt,
    category: null,
    tag_id: null,
    previous_post_id: null,
    continues_in_next: false,
    cover_image_url: null,
    blog_tags: null,
    post_hashtags: null,
  },
}))

vi.mock('@/lib/supabase/service', () => ({
  getSupabaseServiceClient: () => {
    const b: Record<string, unknown> = {}
    for (const m of ['from', 'select', 'eq', 'lte', 'order']) b[m] = () => b
    b.then = (r: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(r)
    return b
  },
}))

async function renderArchive() {
  const { default: BlogPage } = await import('@/app/(public)/blog/page')
  return render(await BlogPage())
}

const titles = (text: string) => text.match(/Post p\d/g)

beforeEach(() => {
  sessionStorage.clear()
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('/blog: posts do mesmo dia', () => {
  for (const sort of ['recent', 'unread']) {
    it(`${sort}: o mais novo em cima`, async () => {
      search = sort === 'recent' ? '' : `sort=${sort}`
      sessionStorage.setItem('btf_blog_view', 'list')
      const { container } = await renderArchive()
      expect(titles(container.textContent ?? '')).toEqual(['Post p3', 'Post p2', 'Post p1', 'Post p0'])
    })
  }

  it('o texto da data na tela continua só com o dia', async () => {
    search = ''
    sessionStorage.setItem('btf_blog_view', 'list')
    const { container } = await renderArchive()
    const day = new Date('2026-03-10T08:00:00+00:00').toLocaleDateString('pt-BR', {
      year: 'numeric', month: 'short', day: 'numeric',
    })
    expect(container.textContent).toContain(day)
    expect(container.textContent).not.toMatch(/\d{2}:\d{2}/)
  })
})
