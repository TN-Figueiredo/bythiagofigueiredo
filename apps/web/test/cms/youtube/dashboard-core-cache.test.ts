// C-1 (Yannis r2): o unstable_cache serializa o retorno por JSON; Map/Set/Date/classe viram {} ou string no 2º request.
// O núcleo cacheado é passado por JSON.parse(JSON.stringify(x)) e a página monta os canais com o resultado reidratado.
import { describe, expect, it } from 'vitest'
import { loadDashboardCore } from '@/lib/youtube/dashboard-core'
import { assembleDashboardChannels } from '@/lib/youtube/showcase-data'

function fakeSupabase() {
  const data: Record<string, unknown[]> = {
    youtube_channels: [{ id: 'c1', channel_id: 'UCabc', showcase: true, locale: 'pt', handle: '@a', name: 'A', subscriber_count: 1, video_count: 2, thumbnail_url: null, last_synced_at: '2026-11-01T00:00:00Z', sync_enabled: true, sync_schedules: [], schedule_label: null, created_at: '2026-10-01T00:00:00Z' }],
    youtube_videos: [{ id: 'v1', title: 't', thumbnail_url: null, view_count: 3, like_count: 1, pinned_until: new Date(Date.now() + 30 * 864e5).toISOString(), channel_id: 'c1', is_featured: true, is_hidden: false, published_at: '2026-10-10T00:00:00Z' }],
    youtube_sync_log: [{ channel_id: 'c1', status: 'success', videos_found: 1, videos_inserted: 1, videos_updated: 0, error_message: null, created_at: '2026-11-01T00:00:00Z' }],
  }
  const q = (table: string): unknown => {
    const b: Record<string, unknown> = {}
    const chain = () => b
    for (const m of ['select', 'eq', 'order', 'limit', 'not', 'is', 'gt']) b[m] = chain
    b.then = (res: (v: unknown) => unknown) => res({ data: data[table] ?? [], count: 0, error: null })
    return b
  }
  return { from: (t: string) => q(t) } as never
}

describe('núcleo cacheado do painel YouTube', () => {
  it('sobrevive a JSON.parse(JSON.stringify()) e a montagem dos canais funciona com o resultado reidratado', async () => {
    const core = await loadDashboardCore(fakeSupabase(), 's1')
    const rehydrated = JSON.parse(JSON.stringify(core)) as typeof core
    const channels = assembleDashboardChannels(
      rehydrated.channels,
      rehydrated.youtubeIds,
      { publicCounts: new Map([['c1', 4]]), oauthAccounts: new Set(['UCabc']), error: false },
      { identity: new Map() },
    )
    expect(channels[0].oauthConnected).toBe(true)
    expect(channels[0].publicVideoCount).toBe(4)
    expect(channels[0].pinnedVideo?.id).toBe('v1')
  })
})
