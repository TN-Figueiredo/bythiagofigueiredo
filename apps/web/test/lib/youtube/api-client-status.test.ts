import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fetchVideoDetails, fetchVideoBatch } from '@/lib/youtube/api-client'

function item(id: string, extra: Record<string, unknown> = {}, snippetExtra: Record<string, unknown> = {}) {
  return {
    id,
    snippet: { title: 't', description: 'd', publishedAt: '2026-01-01T00:00:00Z', thumbnails: {}, ...snippetExtra },
    contentDetails: { duration: 'PT1M' },
    statistics: {},
    ...extra,
  }
}

function mockFetch(items: unknown[]) {
  const fn = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ items }) })
  vi.stubGlobal('fetch', fn)
  return fn
}

describe('fetchVideoDetails status', () => {
  beforeEach(() => { vi.restoreAllMocks() })
  afterEach(() => { vi.unstubAllGlobals() })

  it('pede part com status', async () => {
    const fn = mockFetch([])
    await fetchVideoDetails(['a'], 'k')
    const url = String(fn.mock.calls[0][0])
    expect(decodeURIComponent(url)).toContain('part=snippet,contentDetails,statistics,status')
  })

  it('lê status.privacyStatus, embeddable, uploadStatus e snippet.liveBroadcastContent', async () => {
    mockFetch([item('a', { status: { privacyStatus: 'unlisted', embeddable: false, uploadStatus: 'processed' } }, { liveBroadcastContent: 'none' })])
    const [v] = await fetchVideoDetails(['a'], 'k')
    expect(v.privacyStatus).toBe('unlisted')
    expect(v.embeddable).toBe(false)
    expect(v.uploadStatus).toBe('processed')
    expect(v.liveBroadcastContent).toBe('none')
  })

  it('status ausente → os 4 null', async () => {
    mockFetch([item('a')])
    const [v] = await fetchVideoDetails(['a'], 'k')
    expect([v.privacyStatus, v.embeddable, v.uploadStatus, v.liveBroadcastContent]).toEqual([null, null, null, null])
  })

  it('privacyStatus fora do conjunto → null', async () => {
    mockFetch([item('a', { status: { privacyStatus: 'madeForKids' } })])
    const [v] = await fetchVideoDetails(['a'], 'k')
    expect(v.privacyStatus).toBeNull()
  })

  it('fetchVideoBatch com 51 ids lança', async () => {
    mockFetch([])
    const ids = Array.from({ length: 51 }, (_, i) => `v${i}`)
    await expect(fetchVideoBatch(ids, 'k')).rejects.toThrow()
  })

  it('fetchVideoBatch com exatamente 50 ids → 1 chamada, não lança', async () => {
    const fn = mockFetch([])
    const ids = Array.from({ length: 50 }, (_, i) => `v${i}`)
    await expect(fetchVideoBatch(ids, 'k')).resolves.toEqual([])
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('fetchVideoBatch([]) → [] sem chamar fetch', async () => {
    const fn = mockFetch([])
    await expect(fetchVideoBatch([], 'k')).resolves.toEqual([])
    expect(fn).not.toHaveBeenCalled()
  })

  it('fetchVideoDetails com 120 ids → 3 chamadas de 50, 50 e 20, resultado na ordem', async () => {
    const fn = vi.fn().mockImplementation(async (url: string) => {
      const idList = (new URL(String(url)).searchParams.get('id') ?? '').split(',')
      return { ok: true, status: 200, json: async () => ({ items: idList.map((id) => item(id)) }) }
    })
    vi.stubGlobal('fetch', fn)
    const ids = Array.from({ length: 120 }, (_, i) => `v${i}`)
    const out = await fetchVideoDetails(ids, 'k')
    expect(fn).toHaveBeenCalledTimes(3)
    const sizes = fn.mock.calls.map((c) => (new URL(String(c[0])).searchParams.get('id') ?? '').split(',').length)
    expect(sizes).toEqual([50, 50, 20])
    expect(out.map((v) => v.youtubeVideoId)).toEqual(ids)
  })
})
