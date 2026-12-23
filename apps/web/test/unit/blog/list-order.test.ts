// @vitest-environment node
/**
 * `.order('x', { referencedTable: 'blog_posts' })` ordena só o embutido; a lista sai sem
 * ordem definida e o `limit` corta os posts errados. A ordem da lista é `blog_posts(x)`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
vi.mock('next/cache', () => ({ unstable_cache: <T,>(fn: T) => fn, revalidateTag: vi.fn() }))
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-locale': 'pt-BR', host: 'exemplo.test' }) }))
vi.mock('@/lib/cms/site-context', () => ({
  tryGetSiteContext: async () => ({ siteId: 's1', primaryDomain: 'exemplo.test' }),
}))
vi.mock('@/lib/seo/config', () => ({ getSiteSeoConfig: async () => null }))

/** Uma entrada por consulta a `blog_translations`: os `.order()` na ordem em que foram pedidos. */
const queries: unknown[][][] = []
/** Paralelos a `queries`: o `select` e os `.lte()` de cada uma. */
const selects: string[] = []
const ltes: unknown[][][] = []
let tableRows: Record<string, unknown[]> = {}

function fakeDb() {
  return {
    from(table: string) {
      const orders: unknown[][] = []
      const upper: unknown[][] = []
      const tracked = table === 'blog_translations'
      if (tracked) { queries.push(orders); ltes.push(upper) }
      const rows = tableRows[table] ?? []
      const b: Record<string, unknown> = {}
      for (const m of ['eq', 'neq', 'lt', 'gt', 'not', 'in', 'limit']) b[m] = () => b
      b.select = (columns: string) => { if (tracked) selects.push(columns); return b }
      b.lte = (...args: unknown[]) => { upper.push(args); return b }
      b.order = (...args: unknown[]) => { orders.push(args); return b }
      b.single = b.maybeSingle = () => Promise.resolve({ data: rows[0] ?? null, error: null })
      b.then = (r: (v: unknown) => unknown, j: (e: unknown) => unknown) =>
        Promise.resolve({ data: rows, error: null }).then(r, j)
      return b
    },
  }
}
vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: () => fakeDb() }))

const desc = (column: string) => [[`blog_posts(${column})`, { ascending: false }], ['post_id', { ascending: false }]]
const asc = (column: string) => [[`blog_posts(${column})`, { ascending: true }], ['post_id', { ascending: true }]]

/** Sem `!inner` o PostgREST não filtra nem ordena a lista pela tabela ligada. */
function expectInner() {
  expect(selects).toHaveLength(queries.length)
  for (const columns of selects) expect(columns).toContain('blog_posts!inner')
}

beforeEach(() => {
  queries.length = 0
  selects.length = 0
  ltes.length = 0
  tableRows = {}
})

describe('consultas de lista do blog: ordenam a lista, não a tabela embutida', () => {
  it('relacionados: a da categoria e o fallback', async () => {
    const { getRelatedPosts } = await import('@/lib/blog/related-posts')
    await getRelatedPosts('s1', 'pt-BR', 'p1', 'code')
    expect(queries).toEqual([desc('published_at'), desc('published_at')])
    expectInner()
  })

  it('vizinhos: anterior decrescente, próximo crescente', async () => {
    const { getAdjacentPosts } = await import('@/lib/blog/adjacent-posts')
    await getAdjacentPosts('s1', 'pt-BR', '2026-01-01T00:00:00Z')
    expect(queries).toEqual([desc('published_at'), asc('published_at')])
    expectInner()
  })

  it('arquivo /blog', async () => {
    const { default: BlogPage } = await import('@/app/(public)/blog/page')
    await BlogPage()
    expect(queries).toEqual([desc('published_at')])
    expectInner()
  })

  it('feed RSS', async () => {
    const { GET } = await import('@/app/(public)/feed.xml/route')
    await GET()
    expect(queries).toEqual([desc('published_at')])
    expectInner()
  })

  it('último post do linktree', async () => {
    const { getLatestPost } = await import('@/app/go/linktree/_lib/queries')
    vi.useFakeTimers({ now: new Date('2026-03-10T12:00:00.000Z') })
    try {
      await getLatestPost('s1', 'pt-BR')
    } finally {
      vi.useRealTimers()
    }
    expect(queries).toEqual([desc('published_at')])
    expectInner()
    expect(ltes).toEqual([[['blog_posts.published_at', '2026-03-10T12:00:00.000Z']]])
  })

  it('posts por tag da home', async () => {
    tableRows = { blog_tags: [{ id: 't1', name: 'T', slug: 't', color: '#000', color_dark: null }] }
    tableRows.blog_posts = [{ tag_id: 't1' }]
    const { getTagGroups } = await import('@/lib/home/queries')
    await getTagGroups('s1', 'pt-BR')
    expect(queries).toEqual([desc('published_at')])
    expectInner()
  })

  it('mais lidos da home, por view_count', async () => {
    tableRows = { blog_posts: [{ view_count: 1_000_000 }] }
    const { getMostReadPosts } = await import('@/lib/home/queries')
    await getMostReadPosts('s1', 'pt-BR', 5)
    expect(queries).toEqual([desc('view_count')])
    expectInner()
  })
})
