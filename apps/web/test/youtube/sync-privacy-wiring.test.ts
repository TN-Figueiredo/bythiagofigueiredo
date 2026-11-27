import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { YouTubeChannelRow } from '@/lib/youtube/types'

const order: string[] = []
const Quota = vi.hoisted(() => class Quota extends Error {})
vi.mock('@/lib/youtube/api-client', () => ({
  fetchRecentVideoIds: vi.fn(async () => { order.push('recent'); return [] }),
  fetchVideoDetails: vi.fn(),
  fetchChannelStats: vi.fn(async () => { order.push('stats'); return { subscriberCount: 0, videoCount: 0, thumbnailUrl: null, bannerUrl: null, subscriberCountRaw: null, viewCountRaw: null, videoCountRaw: null, hidden: false } }),
  lookupChannelByHandle: vi.fn(),
  YouTubeQuotaError: Quota,
}))
vi.mock('@/lib/youtube/privacy-sync', () => ({ refreshPrivacy: vi.fn() }))
const capture = vi.hoisted(() => vi.fn())
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn(), captureException: capture }))
vi.mock('@/lib/youtube/auto-categorize', () => ({ autoCategorize: vi.fn(() => null) }))

import { syncChannel } from '@/lib/youtube/sync'
import { refreshPrivacy } from '@/lib/youtube/privacy-sync'

const rp = vi.mocked(refreshPrivacy)
const ch = { id: 'c', site_id: 's', handle: '@c', uploads_playlist_id: 'UU', channel_id: 'UC' } as YouTubeChannelRow
const chain = (): unknown => {
  const q: Record<string, unknown> = {}
  for (const k of ['select', 'eq', 'gte', 'in', 'update', 'order', 'limit', 'is', 'not']) q[k] = () => q
  q.then = (r: (v: unknown) => void) => r({ data: [], error: null })
  return q
}
const sb = { from: () => chain(), rpc: vi.fn() } as never

beforeEach(() => { order.length = 0; rp.mockReset(); capture.mockReset() })

describe('syncChannel liga refreshPrivacy', () => {
  it('metrics chama refreshPrivacy antes do resto e soma cota', async () => {
    rp.mockImplementation(async () => { order.push('privacy'); return { quotaUsed: 3, written: 1, anomalias: ['x'] } })
    const r = await syncChannel(sb, ch, 'k', 'metrics')
    expect(order[0]).toBe('privacy')
    expect(r.quotaUsed).toBeGreaterThanOrEqual(3)
    expect(r.privacyAnomalias).toEqual(['x'])
  })

  it('catchall também chama', async () => {
    rp.mockResolvedValue({ quotaUsed: 1, written: 0, anomalias: [] })
    await syncChannel(sb, ch, 'k', 'catchall')
    expect(rp).toHaveBeenCalledTimes(1)
  })

  it('erro não-cota não impede o resto, vira aviso e anomalia', async () => {
    rp.mockRejectedValue(new Error('rpc quebrada'))
    const r = await syncChannel(sb, ch, 'k', 'metrics')
    expect(r.avisos?.[0]).toContain('privacidade não verificada em @c: rpc quebrada')
    expect(r.privacyAnomalias).toEqual([r.avisos![0]])
    expect(capture).toHaveBeenCalled()
  })

  it('YouTubeQuotaError propaga', async () => {
    rp.mockRejectedValue(new Quota('q'))
    await expect(syncChannel(sb, ch, 'k', 'metrics')).rejects.toBeInstanceOf(Quota)
  })

  it('schedule não chama refreshPrivacy', async () => {
    await syncChannel(sb, ch, 'k', 'schedule')
    expect(rp).not.toHaveBeenCalled()
  })
})
