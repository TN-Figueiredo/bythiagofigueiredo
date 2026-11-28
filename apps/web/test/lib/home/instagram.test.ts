import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { ResolvedSlot } from '@/lib/instagram/types'

function slot(over: Partial<ResolvedSlot['post']>, pinned = false): ResolvedSlot {
  return {
    position: 1,
    pinned,
    post: {
      id: 'p1', igMediaId: 'm1', mediaType: 'IMAGE', cachedImageUrl: 'https://x/a.jpg',
      caption: 'oi', permalink: 'https://instagram.com/p/1', likeCount: 3, commentsCount: 0,
      igTimestamp: '2026-11-01T10:00:00Z', ...over,
    },
  }
}

function builder(result: { data: unknown; error: unknown }) {
  const b: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'in', 'order', 'limit']) b[m] = () => b
  b.maybeSingle = () => Promise.resolve(result)
  b.then = (r: (v: unknown) => unknown) => r(result)
  return b
}

describe('toHomeInstagramPosts', () => {
  it('mapeia slot com foto, sem foto e fixado', async () => {
    const { toHomeInstagramPosts } = await import('../../../lib/home/instagram')
    const out = toHomeInstagramPosts([
      slot({}),
      slot({ id: 'p2', cachedImageUrl: null }),
      slot({ id: 'p3' }, true),
    ])
    expect(out[0]).toEqual({
      id: 'p1', cachedImageUrl: 'https://x/a.jpg', caption: 'oi',
      permalink: 'https://instagram.com/p/1', likeCount: 3,
      igTimestamp: '2026-11-01T10:00:00Z', pinned: false,
    })
    expect(out[1].cachedImageUrl).toBeNull()
    expect(out[2].pinned).toBe(true)
  })
})

describe('profileUrlFromHandle', () => {
  it('@thiago, thiago e URL dão a mesma URL; vazio dá null', async () => {
    const { profileUrlFromHandle } = await import('../../../lib/home/instagram')
    const u = 'https://instagram.com/thiago'
    expect(profileUrlFromHandle('@thiago')).toBe(u)
    expect(profileUrlFromHandle('thiago')).toBe(u)
    expect(profileUrlFromHandle('https://www.instagram.com/thiago/')).toBe(u)
    expect(profileUrlFromHandle('')).toBeNull()
    expect(profileUrlFromHandle('thi ago')).toBe('https://instagram.com/thi%20ago')
  })
})

describe('getHomeInstagram', () => {
  beforeEach(() => vi.resetModules())

  it('erro na conta: posts [] e profileUrl null', async () => {
    vi.doMock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
    vi.doMock('@/lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({ from: () => builder({ data: null, error: { message: 'x' } }) }),
    }))
    const { getHomeInstagram } = await import('../../../lib/home/instagram')
    expect(await getHomeInstagram('s', 'pt-BR')).toEqual({ posts: [], profileUrl: null })
  })

  it('conta ausente: profileUrl null', async () => {
    vi.doMock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
    vi.doMock('@/lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({ from: () => builder({ data: null, error: null }) }),
    }))
    const { getHomeInstagram } = await import('../../../lib/home/instagram')
    expect(await getHomeInstagram('s', 'pt-BR')).toEqual({ posts: [], profileUrl: null })
  })

  it('compõe posts e profileUrl lendo com o teto 50', async () => {
    const spy = vi.fn().mockResolvedValue({
      account: { handle: '@thiago' },
      slots: [slot({}), slot({ id: 'p2' }, true)],
    })
    vi.doMock('@/lib/instagram/queries', () => ({ getInstagramFeedDataCached: spy }))
    const { getHomeInstagram } = await import('../../../lib/home/instagram')
    const out = await getHomeInstagram('s', 'pt-BR')
    expect(spy).toHaveBeenCalledWith('s', 'pt-BR', 50)
    expect(out.posts.map((p) => p.id)).toEqual(['p1', 'p2'])
    expect(out.posts[1].pinned).toBe(true)
    expect(out.profileUrl).toBe('https://instagram.com/thiago')
  })
})
