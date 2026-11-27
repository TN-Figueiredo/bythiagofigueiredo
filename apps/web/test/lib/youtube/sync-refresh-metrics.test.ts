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
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn(), captureException: vi.fn() }))
vi.mock('@/lib/youtube/auto-categorize', () => ({ autoCategorize: vi.fn(() => null) }))

import { syncChannel } from '@/lib/youtube/sync'
import { fetchVideoDetails } from '@/lib/youtube/api-client'

const channel = { id: 'ch-1', site_id: 'site-1', channel_id: 'UC_x', locale: 'pt', handle: '@c', name: 'C',
  uploads_playlist_id: 'UU_x', subscriber_count: 1, video_count: 2, sync_enabled: true, sync_schedules: [] } as unknown as YouTubeChannelRow

const det = (id: string, v: number, l: number, c: number) =>
  ({ youtubeVideoId: id, title: '', description: '', publishedAt: '', tags: [], thumbnailUrl: null, thumbnailHqUrl: null, duration: '', durationSeconds: 0, viewCount: v, likeCount: l, commentCount: c })

function mk(updateError: { message: string } | null) {
  const upsert = vi.fn()
  const eq2 = vi.fn().mockResolvedValue({ error: updateError })
  const eq1 = vi.fn().mockReturnValue({ eq: eq2 })
  const update = vi.fn().mockReturnValue({ eq: eq1 })
  const supabase = {
    from: vi.fn((t: string) => t === 'youtube_videos' ? {
      select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ gte: vi.fn().mockResolvedValue({
        data: [{ youtube_video_id: 'vid-1' }, { youtube_video_id: 'vid-2' }], error: null }) }) }),
      upsert, update,
    } : {}),
  } as unknown as Parameters<typeof syncChannel>[0]
  return { supabase, upsert, update, eq1, eq2 }
}

describe('refreshMetrics', () => {
  it('não chama upsert; faz um update por vídeo', async () => {
    const m = mk(null)
    vi.mocked(fetchVideoDetails).mockResolvedValue([det('vid-1', 500, 50, 10), det('vid-2', 200, 20, 5)])
    const r = await syncChannel(m.supabase, channel, 'key', 'metrics')
    expect(m.upsert).not.toHaveBeenCalled()
    expect(m.update).toHaveBeenCalledTimes(2)
    expect(m.update).toHaveBeenCalledWith({ view_count: 500, like_count: 50, comment_count: 10 })
    expect(m.update).toHaveBeenCalledWith({ view_count: 200, like_count: 20, comment_count: 5 })
    expect(m.eq1).toHaveBeenCalledWith('site_id', 'site-1')
    expect(m.eq2).toHaveBeenCalledWith('youtube_video_id', 'vid-2')
    expect(r.videosUpdated).toBe(2)
  })

  it('update com erro faz syncChannel lançar', async () => {
    const m = mk({ message: 'disk full' })
    vi.mocked(fetchVideoDetails).mockResolvedValue([det('vid-1', 1, 1, 1)])
    await expect(syncChannel(m.supabase, channel, 'key', 'metrics')).rejects.toThrow('Failed to update video metrics: disk full')
  })
})
