// @vitest-environment node
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { skipIfNoLocalDb } from '../helpers/db-skip'
import { seedSite } from '../helpers/db-seed'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { syncChannel } from '@/lib/youtube/sync'
import type { YouTubeChannelRow } from '@/lib/youtube/types'

vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn(), captureException: vi.fn() }))

describe.skipIf(skipIfNoLocalDb())('refreshMetrics numa linha existente', () => {
  let supabase: ReturnType<typeof getSupabaseServiceClient>
  let siteId = ''
  let chId = ''
  const realFetch = globalThis.fetch

  beforeAll(async () => {
    supabase = getSupabaseServiceClient()
    const site = await seedSite(supabase as never)
    siteId = site.siteId
    const { data: ch, error } = await supabase.from('youtube_channels').insert({
      site_id: siteId, channel_id: `UCrm${Date.now()}`, locale: 'pt', handle: '@rm', name: 'RM', uploads_playlist_id: 'UUrm',
    }).select('*').single()
    if (error) throw error
    chId = ch.id
    const { error: e2 } = await supabase.from('youtube_videos').insert({
      site_id: siteId, channel_id: chId, youtube_video_id: 'vidRM000001', title: 'T',
      published_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    })
    if (e2) throw e2
  })

  afterAll(async () => {
    globalThis.fetch = realFetch
    await supabase.from('youtube_videos').delete().eq('channel_id', chId)
    await supabase.from('youtube_channels').delete().eq('id', chId)
  })

  it('não lança e title não muda', async () => {
    const orig = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('googleapis.com/youtube')) {
        return new Response(JSON.stringify({ items: [{ id: 'vidRM000001',
          snippet: { title: 'OUTRO', description: '', publishedAt: new Date().toISOString(), thumbnails: {} },
          contentDetails: { duration: 'PT1M' }, statistics: { viewCount: '77', likeCount: '7', commentCount: '1' } }] }), { status: 200 })
      }
      return orig(input, init)
    }) as typeof fetch
    const { data: ch } = await supabase.from('youtube_channels').select('*').eq('id', chId).single()
    await syncChannel(supabase as never, ch as YouTubeChannelRow, 'key', 'metrics')
    const { data: v } = await supabase.from('youtube_videos').select('title, view_count').eq('youtube_video_id', 'vidRM000001').eq('site_id', siteId).single()
    expect(v?.title).toBe('T')
    expect(v?.view_count).toBe(77)
  })
})
