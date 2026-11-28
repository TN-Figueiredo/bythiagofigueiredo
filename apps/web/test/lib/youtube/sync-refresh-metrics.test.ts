import { describe, it, expect, vi } from 'vitest'
import type { YouTubeChannelRow } from '@/lib/youtube/types'

vi.mock('@/lib/youtube/api-client', () => ({
  fetchRecentVideoIds: vi.fn(),
  fetchVideoDetails: vi.fn(),
  fetchChannelStats: vi.fn(),
  lookupChannelByHandle: vi.fn(),
  YouTubeQuotaError: class YouTubeQuotaError extends Error {
    constructor() { super('quotaExceeded') }
  },
}))
// O passo de privacidade (T5) tem testes próprios; aqui só o refreshMetrics.
vi.mock('@/lib/youtube/privacy-sync', () => ({ refreshPrivacy: vi.fn(async () => ({ quotaUsed: 0, anomalias: [] })) }))
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn(), captureException: vi.fn() }))
vi.mock('@/lib/youtube/auto-categorize', () => ({ autoCategorize: vi.fn(() => null) }))

import { syncChannel } from '@/lib/youtube/sync'
import { fetchVideoDetails } from '@/lib/youtube/api-client'

const channel = { id: 'ch-1', site_id: 'site-1', channel_id: 'UC_x', locale: 'pt', handle: '@c', name: 'C',
  uploads_playlist_id: 'UU_x', subscriber_count: 1, video_count: 2, sync_enabled: true, sync_schedules: [] } as unknown as YouTubeChannelRow

const det = (id: string, v: number, l: number, c: number) =>
  ({ youtubeVideoId: id, title: '', description: '', publishedAt: '', tags: [], thumbnailUrl: null, thumbnailHqUrl: null, duration: '', durationSeconds: 0, viewCount: v, likeCount: l, commentCount: c })

function mk(updateError: { message: string } | null, counts: number[] = [1, 1]) {
  const upsert = vi.fn()
  const eq = vi.fn()
  counts.forEach((c) => eq.mockResolvedValueOnce({ error: updateError, count: c }))
  eq.mockResolvedValue({ error: updateError, count: 1 })
  const update = vi.fn().mockReturnValue({ eq })
  const supabase = {
    from: vi.fn((t: string) => t === 'youtube_videos' ? {
      select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ gte: vi.fn().mockResolvedValue({
        data: [{ id: 'pk-1', youtube_video_id: 'vid-1' }, { id: 'pk-2', youtube_video_id: 'vid-2' }], error: null }) }) }),
      upsert, update,
    } : {}),
  } as unknown as Parameters<typeof syncChannel>[0]
  return { supabase, upsert, update, eq }
}

describe('refreshMetrics', () => {
  it('não chama upsert; faz um update por vídeo', async () => {
    const m = mk(null)
    vi.mocked(fetchVideoDetails).mockResolvedValue([det('vid-1', 500, 50, 10), det('vid-2', 200, 20, 5)])
    const r = await syncChannel(m.supabase, channel, 'key', 'metrics')
    expect(m.upsert).not.toHaveBeenCalled()
    expect(m.update).toHaveBeenCalledTimes(2)
    expect(m.update).toHaveBeenCalledWith({ view_count: 500, like_count: 50, comment_count: 10 }, { count: 'exact' })
    expect(m.update).toHaveBeenCalledWith({ view_count: 200, like_count: 20, comment_count: 5 }, { count: 'exact' })
    expect(m.update).toHaveBeenCalledWith(expect.anything(), { count: 'exact' })
    expect(m.eq.mock.calls).toEqual(expect.arrayContaining([['id', 'pk-1'], ['id', 'pk-2']]))
    expect(r.videosUpdated).toBe(2)
    expect(r.videosFound).toBe(2)
    expect(r.quotaUsed).toBe(1)
    expect(r.avisos ?? []).toEqual([])
  })

  it('update de 0 linhas não conta e gera aviso', async () => {
    const m = mk(null, [1, 0])
    vi.mocked(fetchVideoDetails).mockResolvedValue([det('vid-1', 5, 5, 5), det('vid-2', 6, 6, 6)])
    const r = await syncChannel(m.supabase, channel, 'key', 'metrics')
    expect(r.videosUpdated).toBe(1)
    expect(r.avisos?.some((a) => a.includes('sumiram'))).toBe(true)
  })

  it('vídeo que a API não devolve gera aviso', async () => {
    const m = mk(null)
    vi.mocked(fetchVideoDetails).mockResolvedValue([det('vid-1', 5, 5, 5)])
    const r = await syncChannel(m.supabase, channel, 'key', 'metrics')
    expect(r.videosFound).toBe(2)
    expect(r.videosUpdated).toBe(1)
    expect(r.avisos?.some((a) => a.includes('não voltaram'))).toBe(true)
  })

  it('update com erro faz syncChannel lançar', async () => {
    const m = mk({ message: 'disk full' })
    vi.mocked(fetchVideoDetails).mockResolvedValue([det('vid-1', 1, 1, 1)])
    await expect(syncChannel(m.supabase, channel, 'key', 'metrics')).rejects.toThrow('Failed to update video metrics: disk full')
  })
})
