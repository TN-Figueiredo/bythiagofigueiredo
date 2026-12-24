// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

const scope = vi.fn()
const from = vi.fn()

vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: (...args: unknown[]) => scope(...args),
}))
vi.mock('@/lib/cms/site-context', () => ({
  getSiteContext: async () => ({ siteId: 'site-1', orgId: 'org-1', defaultLocale: 'en' }),
}))
vi.mock('@/lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({ from }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import { searchPosts } from '@/app/cms/(authed)/blog/[id]/edit/actions'
import { getTagWithLink } from '@/app/cms/(authed)/blog/tag-actions'

function chain(result: { data: unknown; error: null }) {
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'neq', 'ilike', 'limit']) q[m] = () => q
  q.maybeSingle = async () => result
  q.then = (resolve: (v: unknown) => unknown) => resolve(result)
  return q
}

const DENIALS = ['unauthenticated', 'insufficient_access'] as const

beforeEach(() => {
  scope.mockReset()
  from.mockReset()
  from.mockImplementation((table: string) => {
    if (table === 'blog_translations') return chain({ data: [{ post_id: 'p1', title: 'T', slug: 's' }], error: null })
    if (table === 'blog_tags') return chain({ data: { id: 't1', name: 'Tag' }, error: null })
    return chain({ data: [{ id: 'n1', name: 'N', locale: 'en' }], error: null })
  })
})

describe('searchPosts access', () => {
  it.each(DENIALS)('returns an empty list and reads nothing when %s', async (reason) => {
    scope.mockResolvedValue({ ok: false, reason })
    expect(await searchPosts('site-1', 'en', 'T', null)).toEqual([])
    expect(from).not.toHaveBeenCalled()
  })

  it('returns matches for a user with edit access on the site', async () => {
    scope.mockResolvedValue({ ok: true, user: { id: 'u1' } })
    expect(await searchPosts('site-1', 'en', 'T', 'p0')).toEqual([{ id: 'p1', title: 'T', slug: 's' }])
    expect(scope).toHaveBeenCalledWith({ area: 'cms', siteId: 'site-1', mode: 'edit' })
  })
})

describe('getTagWithLink access', () => {
  it.each(DENIALS)('returns null and reads nothing when %s', async (reason) => {
    scope.mockResolvedValue({ ok: false, reason })
    expect(await getTagWithLink('t1')).toBeNull()
    expect(from).not.toHaveBeenCalled()
  })

  it('returns the tag for a user with edit access on the site', async () => {
    scope.mockResolvedValue({ ok: true, user: { id: 'u1' } })
    const tag = await getTagWithLink('t1')
    expect(tag).toMatchObject({ id: 't1', linkedNewsletterTypes: [{ id: 'n1' }] })
    expect(scope).toHaveBeenCalledWith({ area: 'cms', siteId: 'site-1', mode: 'edit' })
  })
})
