// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
let translation: Record<string, unknown> = {}

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
vi.mock('@/lib/social/actions/_shared', () => ({
  requireEditAccess: vi.fn(async () => ({ siteId: 's1', userId: 'u1' })),
  revalidateSocialPaths: vi.fn(),
  SENTRY_TAG: {},
  zodError: () => 'invalid',
}))
// Returns only the translation columns named in the select, as PostgREST does.
vi.mock('@/lib/supabase/service', () => ({
  getSupabaseServiceClient: () => {
    let cols: string[] = []
    const chain = {
      select: (s: string) => {
        cols = /blog_translations\(([^)]*)\)/.exec(s)![1]!.split(',').map((c) => c.trim())
        return chain
      },
      eq: () => chain,
      limit: async () => ({
        data: [{
          id: ID,
          cover_image_url: null,
          blog_translations: [Object.fromEntries(cols.map((c) => [c, translation[c] ?? null]))],
        }],
        error: null,
      }),
    }
    return { from: () => chain }
  },
}))

import { getContentForSocialPost } from '@/lib/social/actions/content'

describe('getContentForSocialPost: blog excerpt', () => {
  it.each([
    ['meta_description wins', { meta_description: 'meta', excerpt: 'resumo' }, 'meta'],
    ['falls back to excerpt', { meta_description: null, excerpt: 'resumo' }, 'resumo'],
    ['empty meta_description falls back', { meta_description: '', excerpt: 'resumo' }, 'resumo'],
    ['nothing gives null', { meta_description: null, excerpt: '' }, null],
  ])('%s', async (_name, fields, expected) => {
    translation = { title: 't', slug: 's', locale: 'pt-BR', ...fields }
    const res = await getContentForSocialPost('blog', ID)
    expect(res.ok && res.data.excerpt).toBe(expected)
  })
})
