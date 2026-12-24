/**
 * Integração (banco local): o segundo idioma do post é gravado, só em post fora do ar.
 *
 * Run: HAS_LOCAL_DB=1 npx vitest run test/integration/blog-novo-idioma.test.ts
 * CI:  pulado (HAS_LOCAL_DB ausente)
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { skipIfNoLocalDb } from '../helpers/db-skip'
import { SUPABASE_URL, SERVICE_KEY, seedSite } from '../helpers/db-seed'

let siteId = 'unset'
vi.mock('@/lib/cms/auth-guards', () => ({ requireSiteAdminForRow: async () => ({ siteId }) }))
vi.mock('@/lib/cms/site-context', () => ({ getSiteContext: async () => ({ siteId, defaultLocale: 'pt-BR' }) }))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({ requireSiteScope: async () => ({ ok: true }) }))
vi.mock('@/lib/seo/cache-invalidation', () => ({ revalidateBlogPostSeo: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import { savePost, publishPost } from '../../src/app/cms/(authed)/blog/[id]/edit/actions'

import { removeTranslationLocale } from '../../src/app/cms/(authed)/blog/actions'

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'body' }] }] }

describe.skipIf(skipIfNoLocalDb())('segundo idioma do post', () => {
  const posts: string[] = []
  let authorId = ''
  const suffix = Math.random().toString(36).slice(2, 8)
  const pt = { locale: 'pt-BR', title: 'Olá', slug: `ola-${suffix}`, content_mdx: 'corpo' }

  async function novoPost(status: 'draft' | 'published'): Promise<string> {
    const { data, error } = await db
      .from('blog_posts')
      .insert({ site_id: siteId, author_id: authorId, locale: 'pt-BR', status: 'draft' })
      .select('id')
      .single()
    if (error) throw error
    const id = data.id as string
    posts.push(id)
    const tx = await db.from('blog_translations').insert({ post_id: id, ...pt, slug: `${pt.slug}-${posts.length}` })
    if (tx.error) throw tx.error
    if (status === 'published') {
      const up = await db.from('blog_posts').update({ status, published_at: new Date().toISOString() }).eq('id', id)
      if (up.error) throw up.error
    }
    return id
  }

  const linhas = async (id: string) => {
    const { data, error } = await db.from('blog_translations').select('locale, title, content_html').eq('post_id', id).order('locale')
    if (error) throw error
    return data
  }

  beforeAll(async () => {
    siteId = (await seedSite(db, { domains: ['x.test'] })).siteId
    const { data, error } = await db
      .from('authors')
      .insert({ site_id: siteId, name: 'Autora', display_name: 'Autora', slug: `autora-${suffix}`, sort_order: 0 })
      .select('id')
      .single()
    if (error) throw error
    authorId = data.id as string
  })

  afterAll(async () => {
    if (posts.length) await db.from('blog_posts').delete().in('id', posts)
    if (authorId) await db.from('authors').delete().eq('id', authorId)
  })

  it('cria EN em rascunho e regrava, sem tocar no PT nem no idioma principal', async () => {
    const id = await novoPost('draft')
    const en = { title: 'Hello', slug: `hello-${suffix}`, content_mdx: '', content_json: doc }
    expect(await savePost(id, 'en', en)).toMatchObject({ ok: true })
    expect(await savePost(id, 'en', { ...en, title: 'Hello again' })).toMatchObject({ ok: true })

    const rows = await linhas(id)
    expect(rows.map((r) => [r.locale, r.title])).toEqual([['en', 'Hello again'], ['pt-BR', 'Olá']])
    expect(rows[0]!.content_html).toContain('body')
    const { data: post } = await db.from('blog_posts').select('locale').eq('id', id).single()
    expect(post!.locale).toBe('pt-BR')
  })

  it('post publicado recusa e nada é gravado', async () => {
    const id = await novoPost('published')
    const r = await savePost(id, 'en', { title: 'Hi', slug: `hi-${suffix}`, content_mdx: '', content_json: doc })
    expect(r).toEqual({ ok: false, error: 'post_live' })
    expect((await linhas(id)).map((l) => l.locale)).toEqual(['pt-BR'])
  })

  it('remover o EN e publicar deixa só o pt-BR', async () => {
    const id = await novoPost('draft')
    const en = { title: 'Bye', slug: `bye-${suffix}`, content_mdx: '', content_json: doc }
    expect(await savePost(id, 'en', en)).toMatchObject({ ok: true })
    expect(await removeTranslationLocale(id, 'en')).toEqual({ ok: true })
    expect(await publishPost(id)).toBeUndefined()
    expect((await linhas(id)).map((l) => l.locale)).toEqual(['pt-BR'])
    const { data: post } = await db.from('blog_posts').select('status').eq('id', id).single()
    expect(post!.status).toBe('published')
  })
})
