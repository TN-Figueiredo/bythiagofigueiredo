import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { YouTubeChannelRow } from '@/lib/youtube/types'

const Quota = vi.hoisted(() => class Quota extends Error {})
vi.mock('@/lib/youtube/api-client', () => ({
  fetchRecentVideoIds: vi.fn(),
  fetchVideoDetails: vi.fn(),
  fetchVideoBatch: vi.fn(),
  fetchChannelStats: vi.fn(async () => ({ subscriberCount: 0, videoCount: 0, thumbnailUrl: null, bannerUrl: null, subscriberCountRaw: null, viewCountRaw: null, videoCountRaw: null, hidden: false })),
  lookupChannelByHandle: vi.fn(),
  YouTubeQuotaError: Quota,
}))
vi.mock('@/lib/youtube/privacy-sync', () => ({ refreshPrivacy: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn(), captureException: vi.fn() }))
vi.mock('@/lib/youtube/auto-categorize', () => ({ autoCategorize: vi.fn(() => null) }))

import { syncChannel } from '@/lib/youtube/sync'
import { fetchRecentVideoIds, fetchVideoDetails, fetchVideoBatch } from '@/lib/youtube/api-client'
import { refreshPrivacy } from '@/lib/youtube/privacy-sync'

const recent = vi.mocked(fetchRecentVideoIds)
const details = vi.mocked(fetchVideoDetails)
const batch = vi.mocked(fetchVideoBatch)
const ch = { id: 'c', site_id: 's', handle: '@c', uploads_playlist_id: 'UU', channel_id: 'UC' } as YouTubeChannelRow

let existing: Array<{ youtube_video_id: string; privacy_status: string | null; privacy_checked_at: string | null }>
let selects: string[]
let upserts: Array<Record<string, unknown>[]>
const rpc = vi.fn()
const privacyCalls = (): unknown[][] => rpc.mock.calls.filter((c) => c[0] === 'youtube_videos_privacy_apply')

function builder(table: string): unknown {
  const q: Record<string, unknown> = {}
  for (const k of ['eq', 'gte', 'in', 'order', 'limit', 'is', 'not', 'update']) q[k] = () => q
  q.select = (cols: string) => { if (table === 'youtube_videos') selects.push(cols); return q }
  q.upsert = (rows: Record<string, unknown>[]) => { upserts.push(rows); return Promise.resolve({ error: null }) }
  q.then = (r: (v: unknown) => void) =>
    r({ data: table === 'youtube_videos' ? existing : [], error: null })
  return q
}
const sb = { from: builder, rpc } as never

const parsed = (id: string, privacy: 'public' | 'unlisted' | 'private' | null = 'public') => ({
  youtubeVideoId: id, title: 't', description: 'd', publishedAt: '2026-01-01T00:00:00Z', tags: [],
  thumbnailUrl: null, thumbnailHqUrl: null, duration: 'PT1M', durationSeconds: 60,
  viewCount: 1, likeCount: 0, commentCount: 0,
  privacyStatus: privacy, embeddable: true, uploadStatus: 'processed', liveBroadcastContent: 'none',
})

beforeEach(() => {
  existing = []; selects = []; upserts = []
  rpc.mockReset(); rpc.mockResolvedValue({ data: 1, error: null })
  recent.mockReset(); details.mockReset(); batch.mockReset(); vi.mocked(refreshPrivacy).mockReset()
})

describe('syncChannel: privacidade de vídeo novo e releitura de não públicos', () => {
  it('linha unlisted + API public: RPC com public', async () => {
    recent.mockResolvedValue(['a'])
    existing = [{ youtube_video_id: 'a', privacy_status: 'unlisted', privacy_checked_at: '2026-11-01T00:00:00Z' }]
    batch.mockResolvedValue([parsed('a', 'public')])
    await syncChannel(sb, ch, 'k', 'schedule')
    expect(privacyCalls()).toHaveLength(1)
    const [name, args] = privacyCalls()[0] as [string, { p_site_id: string; p_rows: unknown[] }]
    expect(name).toBe('youtube_videos_privacy_apply')
    expect(args.p_site_id).toBe('s')
    expect(args.p_rows).toEqual([expect.objectContaining({ youtube_video_id: 'a', privacy_status: 'public' })])
  })

  it('linha public não entra no lote', async () => {
    recent.mockResolvedValue(['a'])
    existing = [{ youtube_video_id: 'a', privacy_status: 'public', privacy_checked_at: '2026-11-01T00:00:00Z' }]
    await syncChannel(sb, ch, 'k', 'schedule')
    expect(batch).not.toHaveBeenCalled()
    expect(privacyCalls()).toHaveLength(0)
  })

  it('vídeo novo grava os 5 campos no insert', async () => {
    recent.mockResolvedValue(['n'])
    details.mockResolvedValue([parsed('n', 'unlisted')])
    await syncChannel(sb, ch, 'k', 'schedule')
    const row = upserts[0][0]
    expect(row).toMatchObject({
      privacy_status: 'unlisted', embeddable: true, upload_status: 'processed', live_broadcast_content: 'none',
    })
    expect(typeof row.privacy_checked_at).toBe('string')
    expect(Number.isNaN(Date.parse(row.privacy_checked_at as string))).toBe(false)
  })

  it('catchall não faz a releitura', async () => {
    vi.mocked(refreshPrivacy).mockResolvedValue({ quotaUsed: 0, written: 0, anomalias: [] })
    recent.mockResolvedValue(['a'])
    existing = [{ youtube_video_id: 'a', privacy_status: 'unlisted', privacy_checked_at: '2026-11-01T00:00:00Z' }]
    await syncChannel(sb, ch, 'k', 'catchall')
    expect(batch).not.toHaveBeenCalled()
    expect(privacyCalls()).toHaveLength(0)
  })

  it('a consulta de existentes lê privacy_status e privacy_checked_at; releitura passa privacy_checked_at ao plano', async () => {
    recent.mockResolvedValue(['a'])
    // nulo confirmado: ausente da resposta (lote de 1, abaixo da guarda) volta vazio por direito e grava null
    existing = [{ youtube_video_id: 'a', privacy_status: null, privacy_checked_at: '2026-11-01T00:00:00Z' }]
    batch.mockResolvedValue([])
    await syncChannel(sb, ch, 'k', 'schedule')
    expect(selects[0]).toBe('youtube_video_id, privacy_status, privacy_checked_at')
    expect((privacyCalls()[0][1] as { p_rows: unknown[] }).p_rows).toEqual([expect.objectContaining({ youtube_video_id: 'a', privacy_status: null })])
  })

  it('releitura com lote vazio retém e não grava null', async () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f']
    recent.mockResolvedValue(ids)
    existing = ids.map((id) => ({ youtube_video_id: id, privacy_status: 'unlisted', privacy_checked_at: '2026-11-01T00:00:00Z' }))
    batch.mockResolvedValue([])
    await syncChannel(sb, ch, 'k', 'schedule')
    expect(privacyCalls()).toHaveLength(0)
  })

  it('mais de 50 não públicos viram vários lotes de 50 e cota somada', async () => {
    const ids = Array.from({ length: 120 }, (_, i) => `v${i}`)
    recent.mockResolvedValue(ids)
    existing = ids.map((id) => ({ youtube_video_id: id, privacy_status: 'unlisted', privacy_checked_at: '2026-11-01T00:00:00Z' }))
    batch.mockImplementation(async (b: string[]) => b.map((id) => parsed(id, 'unlisted')))
    const r = await syncChannel(sb, ch, 'k', 'schedule')
    expect(batch).toHaveBeenCalledTimes(3)
    expect(batch.mock.calls.map((c) => c[0].length)).toEqual([50, 50, 20])
    // 3 da playlist (ceil(120/50)) + 3 da releitura + 1 do canal
    expect(r.quotaUsed).toBe(3 + 3 + 1)
  })

  it('id novo ausente da resposta não vira linha', async () => {
    recent.mockResolvedValue(['n'])
    details.mockResolvedValue([])
    const r = await syncChannel(sb, ch, 'k', 'schedule')
    expect(upserts).toHaveLength(0)
    expect(r.videosInserted).toBe(0)
  })

  it('anomalia da releitura (RPC gravou menos) vai ao sink mesmo se uma etapa posterior lança', async () => {
    recent.mockResolvedValue(['a', 'n'])
    existing = [{ youtube_video_id: 'a', privacy_status: 'unlisted', privacy_checked_at: '2026-11-01T00:00:00Z' }]
    batch.mockResolvedValue([parsed('a', 'public')])
    rpc.mockResolvedValue({ data: 0, error: null })
    details.mockRejectedValue(new Error('detalhes caiu'))
    const sink: string[] = []
    await expect(syncChannel(sb, ch, 'k', 'schedule', sink)).rejects.toThrow('detalhes caiu')
    expect(sink).toHaveLength(1)
    expect(sink[0]).toMatch(/RPC gravou 0 de 1 linhas da releitura em @c/)
  })
})
