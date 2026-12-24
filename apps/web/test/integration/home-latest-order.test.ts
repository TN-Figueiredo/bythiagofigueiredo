// @vitest-environment node
/**
 * H4 I1: destaque, recentes e demais listas do blog seguem a ordem da lista, seja qual for a de inserção.
 *   HAS_LOCAL_DB=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421 SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54422/postgres \
 *   npx vitest run test/integration/home-latest-order.test.ts --no-file-parallelism
 */
import { describe, it, expect, afterAll, vi } from 'vitest'
import { skipIfNoLocalDb } from '../helpers/db-skip'
import { seedSite } from '../helpers/db-seed'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { apagarSitesDeTeste } from '../helpers/limpa-cena'
import { getFeaturedPost, getLatestPosts, getMostReadPosts, getTagGroups } from '@/lib/home/queries'
import { getAdjacentPosts } from '@/lib/blog/adjacent-posts'
import { getRelatedPosts } from '@/lib/blog/related-posts'
import { getLatestPost } from '@/app/go/linktree/_lib/queries'

vi.mock('next/cache', () => ({ unstable_cache: <T,>(fn: T) => fn }))
vi.setConfig({ testTimeout: 60_000 })

const DAY = 86_400_000

describe.skipIf(skipIfNoLocalDb())('Home H4 I1: ordem por data de publicação', () => {
  const siteIds: string[] = []

  /** `blog_posts.author_id` é NOT NULL sem default. */
  async function seedCena(): Promise<{ siteId: string; authorId: string; tag: string }> {
    const db = getSupabaseServiceClient()
    const { siteId } = await seedSite(db)
    siteIds.push(siteId)
    const tag = siteId.slice(0, 8)
    const { data, error } = await db
      .from('authors')
      .insert({ site_id: siteId, name: `a-${tag}`, slug: `a-${tag}` })
      .select('id')
      .single()
    if (error || !data) throw new Error(`authors: ${error?.message}`)
    return { siteId, authorId: data.id as string, tag }
  }

  async function seedPost(
    siteId: string,
    authorId: string,
    slug: string,
    daysAgo: number,
    isFeatured = false,
    publishedAt = new Date(Date.now() - daysAgo * DAY).toISOString(),
  ): Promise<string> {
    const db = getSupabaseServiceClient()
    const { data: post, error } = await db
      .from('blog_posts')
      .insert({
        site_id: siteId,
        author_id: authorId,
        status: 'published',
        published_at: publishedAt,
        is_featured: isFeatured,
      })
      .select('id')
      .single()
    if (error || !post) throw new Error(`blog_posts: ${error?.message}`)
    const { error: te } = await db.from('blog_translations').insert({
      post_id: post.id, locale: 'pt-BR', slug, title: slug, content_mdx: '# x', excerpt: 'x',
      reading_time_min: 1, content_toc: [],
    })
    if (te) throw new Error(`blog_translations: ${te.message}`)
    return post.id as string
  }

  afterAll(async () => {
    const db = getSupabaseServiceClient()
    for (const id of siteIds) {
      // posts antes do autor (FK RESTRICT), autor antes do site
      for (const tabela of ['blog_posts', 'authors']) {
        const { error } = await db.from(tabela).delete().eq('site_id', id)
        if (error) throw new Error(`limpeza de ${tabela}: ${error.message}`)
      }
      await apagarSitesDeTeste('id = $1', [id])
    }
  })

  it.each([
    ['o novo inserido antes do antigo', ['novo', 'antigo']],
    ['o antigo inserido antes do novo', ['antigo', 'novo']],
  ])('%s', async (_caso, ordem) => {
    const { siteId, authorId, tag } = await seedCena()
    for (const nome of ordem) await seedPost(siteId, authorId, `${nome}-${tag}`, nome === 'novo' ? 1 : 30)

    expect((await getFeaturedPost(siteId, 'pt-BR'))?.slug).toBe(`novo-${tag}`)
    expect((await getLatestPosts(siteId, 'pt-BR', 1)).map((p) => p.slug)).toEqual([`novo-${tag}`])
    expect((await getLatestPosts(siteId, 'pt-BR', 7)).map((p) => p.slug)).toEqual([`novo-${tag}`, `antigo-${tag}`])
  })

  it('com destacados, o destaque é o destacado mais novo, não o post mais novo', async () => {
    const { siteId, authorId, tag } = await seedCena()
    await seedPost(siteId, authorId, `destaque-antigo-${tag}`, 30, true)
    await seedPost(siteId, authorId, `destaque-novo-${tag}`, 10, true)
    await seedPost(siteId, authorId, `comum-${tag}`, 1)

    expect((await getFeaturedPost(siteId, 'pt-BR'))?.slug).toBe(`destaque-novo-${tag}`)
  })

  it('com o mesmo published_at, o maior post_id vem primeiro', async () => {
    const { siteId, authorId, tag } = await seedCena()
    const instante = new Date(Date.now() - DAY).toISOString()
    const posts: { id: string; slug: string }[] = []
    for (const nome of ['um', 'dois', 'tres']) {
      const slug = `${nome}-${tag}`
      posts.push({ id: await seedPost(siteId, authorId, slug, 1, false, instante), slug })
    }
    const esperado = posts.sort((a, b) => (a.id < b.id ? 1 : -1)).map((p) => p.slug)

    expect((await getFeaturedPost(siteId, 'pt-BR'))?.slug).toBe(esperado[0])
    expect((await getLatestPosts(siteId, 'pt-BR', 7)).map((p) => p.slug)).toEqual(esperado)
  })

  it('relacionados, vizinhos, linktree, tag e mais lidos seguem a ordem da lista', async () => {
    const db = getSupabaseServiceClient()
    const { siteId, authorId, tag } = await seedCena()
    const { data: blogTag, error: tagError } = await db
      .from('blog_tags')
      .insert({ site_id: siteId, name: `t-${tag}`, slug: `t-${tag}`, color: '#000000', sort_order: 0 })
      .select('id')
      .single()
    if (tagError || !blogTag) throw new Error(`blog_tags: ${tagError?.message}`)
    const at = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY).toISOString()
    const datas = { meio: at(10), antigo: at(30), novo: at(1) }
    const ids: Record<string, string> = {}
    // ordem de inserção diferente da ordem de data; views na ordem inversa da data
    for (const [nome, views] of [['meio', 2_000_000], ['antigo', 3_000_000], ['novo', 1_000_000]] as const) {
      ids[nome] = await seedPost(siteId, authorId, `${nome}-${tag}`, 0, false, datas[nome])
      const { error } = await db.from('blog_posts').update({ tag_id: blogTag.id, view_count: views }).eq('id', ids[nome]!)
      if (error) throw new Error(`blog_posts: ${error.message}`)
    }
    const slugs = (posts: Array<{ slug: string }>) => posts.map((p) => p.slug.replace(`-${tag}`, ''))

    expect(slugs(await getRelatedPosts(siteId, 'pt-BR', ids.antigo!, null, 1))).toEqual(['novo'])
    expect((await getAdjacentPosts(siteId, 'pt-BR', datas.novo)).prev?.slug).toBe(`meio-${tag}`)
    expect((await getAdjacentPosts(siteId, 'pt-BR', datas.antigo)).next?.slug).toBe(`meio-${tag}`)
    expect((await getLatestPost(siteId, 'pt-BR'))?.slug).toBe(`novo-${tag}`)
    expect(slugs((await getTagGroups(siteId, 'pt-BR', 4, 2))[0]!.posts)).toEqual(['novo', 'meio'])
    expect(slugs(await getMostReadPosts(siteId, 'pt-BR', 2))).toEqual(['antigo', 'meio'])
  })
})
