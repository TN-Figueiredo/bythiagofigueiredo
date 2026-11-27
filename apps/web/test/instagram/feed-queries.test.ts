import { describe, it, expect, vi, beforeEach } from 'vitest'

function mockMemoizingCache() {
  vi.doMock('next/cache', () => ({
    unstable_cache: <A extends unknown[], R>(fn: (...a: A) => Promise<R>) => {
      const memo = new Map<string, R>()
      return async (...args: A): Promise<R> => {
        const k = JSON.stringify(args)
        if (memo.has(k)) return memo.get(k) as R
        const v = await fn(...args)
        memo.set(k, v)
        return v
      }
    },
  }))
}

function builder(result: { data: unknown; error: unknown }) {
  const b: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'in', 'order', 'limit']) b[m] = () => b
  b.maybeSingle = () => Promise.resolve(result)
  b.then = (r: (v: unknown) => unknown) => r(result)
  return b
}

describe('getInstagramFeedData (H5, erro não cacheado)', () => {
  beforeEach(() => vi.resetModules())

  it('erro de consulta lança; conta ausente sem erro devolve vazio', async () => {
    vi.doMock('@/lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({ from: () => builder({ data: null, error: { message: 'x' } }) }),
    }))
    const { getInstagramFeedData } = await import('@/lib/instagram/queries')
    await expect(getInstagramFeedData('s', 'pt-BR')).rejects.toThrow()

    vi.resetModules()
    vi.doMock('@/lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({ from: () => builder({ data: null, error: null }) }),
    }))
    const m = await import('@/lib/instagram/queries')
    expect(await m.getInstagramFeedData('s', 'pt-BR')).toEqual({ account: null, slots: [] })
  })

  it('getInstagramFeedDataCached: erro vira vazio + Sentry e a 2ª chamada consulta de novo', async () => {
    mockMemoizingCache()
    const capture = vi.fn()
    vi.doMock('@sentry/nextjs', () => ({ captureException: capture }))
    let calls = 0
    vi.doMock('@/lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({
        from: () => {
          calls++
          return builder({ data: null, error: { message: 'x' } })
        },
      }),
    }))
    const { getInstagramFeedDataCached } = await import('@/lib/instagram/queries')
    expect(await getInstagramFeedDataCached('s', 'pt-BR')).toEqual({ account: null, slots: [] })
    expect(await getInstagramFeedDataCached('s', 'pt-BR')).toEqual({ account: null, slots: [] })
    expect(calls).toBe(2)
    expect(capture).toHaveBeenCalledTimes(2)
  })
})
