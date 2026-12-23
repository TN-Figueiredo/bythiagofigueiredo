// @vitest-environment node
/**
 * H4 I1: destaque e recentes devolvem o post mais novo, seja qual for a ordem de inserção.
 *   HAS_LOCAL_DB=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421 SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54422/postgres \
 *   npx vitest run test/integration/home-latest-order.test.ts --no-file-parallelism
 */
import { describe, it, expect, afterAll, vi } from 'vitest'
import { skipIfNoLocalDb } from '../helpers/db-skip'
import { seedSite } from '../helpers/db-seed'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { apagarSitesDeTeste } from '../helpers/limpa-cena'
import { getFeaturedPost, getLatestPosts } from '@/lib/home/queries'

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
  ): Promise<void> {
    const db = getSupabaseServiceClient()
    const { data: post, error } = await db
      .from('blog_posts')
      .insert({
        site_id: siteId,
        author_id: authorId,
        status: 'published',
        published_at: new Date(Date.now() - daysAgo * DAY).toISOString(),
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
})
