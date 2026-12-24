// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Escrita que não pega nenhuma linha é erro, não "salvo".
const db = vi.hoisted(() => ({
  rows: {} as Record<string, unknown[]>,
  calls: [] as string[],
}))

vi.mock('@/lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({
    from: (table: string) => {
      let op = 'select'
      let single = false
      const chain: unknown = new Proxy({}, {
        get(_t, prop: string) {
          if (prop === 'then') {
            const rows = db.rows[`${table}.${op}`] ?? []
            return (resolve: (v: unknown) => void) => resolve({ data: single ? rows[0] ?? null : rows, error: null })
          }
          return () => {
            if (prop === 'insert' || prop === 'update' || prop === 'delete') {
              op = prop
              db.calls.push(`${table}.${op}`)
            }
            if (prop === 'single' || prop === 'maybeSingle') single = true
            return chain
          }
        },
      })
      return chain
    },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn() }))
vi.mock('next/headers', () => ({ cookies: () => Promise.resolve({ getAll: () => [], set: vi.fn() }) }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@tn-figueiredo/auth-nextjs', () => ({
  createServerClient: () => ({ auth: { getUser: () => Promise.resolve({ data: { user: { id: 'user-1' } } }) } }),
}))
vi.mock('@/lib/cms/site-context', () => ({ getSiteContext: () => Promise.resolve({ siteId: 'site-1' }) }))
vi.mock('@/app/cms/(authed)/blog/_shared/server-utils', () => ({
  requireEditScope: vi.fn(), revalidateBlogHub: vi.fn(), generateTagSlug: () => 'titulo',
}))
vi.mock('@/lib/pipeline/draft-to-blog', () => ({ prepareBlogTranslationPatch: () => Promise.resolve(null) }))
vi.mock('@/lib/pipeline/blog-link', () => ({ linkPostToItem: () => Promise.resolve({ ok: true }) }))

import {
  bulkChangeAuthor, createPostFromPipeline, reassignTag, removeTranslationLocale,
} from '@/app/cms/(authed)/blog/actions'

const item = { id: 'i1', title_pt: 'Título', hook: 'resumo', category: 'ai', sections: null }

beforeEach(() => {
  db.calls = []
  db.rows = {}
})

describe('0 linhas é erro', () => {
  it('bulkChangeAuthor', async () => {
    db.rows = { 'authors.select': [{ id: 'a1' }], 'blog_posts.update': [] }
    expect(await bulkChangeAuthor(['p1'], 'a1')).toEqual({ ok: false, error: 'no_posts_updated' })
  })

  it('removeTranslationLocale: o idioma principal não trocou', async () => {
    db.rows = {
      'blog_posts.select': [{ id: 'p1', locale: 'en' }],
      'blog_translations.select': [{ locale: 'en' }, { locale: 'pt-BR' }],
      'blog_posts.update': [],
    }
    expect(await removeTranslationLocale('p1', 'en')).toEqual({ ok: false, error: 'not_found' })
  })

  it.each([
    ['o conteúdo', { 'blog_translations.update': [], 'blog_posts.update': [{ id: 'p1' }] }],
    ['a categoria', { 'blog_translations.update': [{ id: 't1' }], 'blog_posts.update': [] }],
  ])('createPostFromPipeline: %s não gravou, o post criado é apagado', async (_what, writes) => {
    db.rows = {
      'content_pipeline.select': [item],
      'authors.select': [{ id: 'a1' }],
      'blog_posts.insert': [{ id: 'p1' }],
      ...writes,
    }
    expect(await createPostFromPipeline('site-1', 'i1', 'pt-BR')).toEqual({ ok: false, error: 'content_not_saved' })
    expect(db.calls).toContain('blog_posts.delete')
  })

  it('reassignTag', async () => {
    db.rows = { 'blog_tags.select': [{ id: 'tag-1' }], 'blog_posts.update': [] }
    expect(await reassignTag('p1', 'tag-1')).toEqual({ ok: false, error: 'not_found' })
    expect(await reassignTag('p1', null)).toEqual({ ok: false, error: 'not_found' })
  })
})
