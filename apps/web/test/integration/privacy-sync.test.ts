// @vitest-environment node
/**
 * Home do canal por idioma, Task 5: refreshPrivacy contra o banco local.
 *   HAS_LOCAL_DB=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421 SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54422/postgres \
 *   npx vitest run test/integration/privacy-sync.test.ts --no-file-parallelism
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { Client } from 'pg'
import { randomUUID } from 'node:crypto'
import { skipIfNoLocalDb } from '../helpers/db-skip'
import { seedSite } from '../helpers/db-seed'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { apagarSites } from '../helpers/limpa-cena'
import type { YouTubeChannelRow } from '@/lib/youtube/types'

vi.mock('@/lib/youtube/api-client', () => ({
  fetchVideoBatch: vi.fn(async (ids: string[]) =>
    ids.map((id) => ({ youtubeVideoId: id, privacyStatus: 'unlisted', embeddable: true, uploadStatus: 'processed', liveBroadcastContent: 'none' })),
  ),
  YouTubeQuotaError: class YouTubeQuotaError extends Error {},
}))
import { refreshPrivacy } from '@/lib/youtube/privacy-sync'

vi.setConfig({ testTimeout: 60_000 })
const PG_URL = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'

describe.skipIf(skipIfNoLocalDb())('Home por idioma T5: refreshPrivacy', () => {
  let pg: Client
  const sites: string[] = []
  beforeAll(async () => {
    pg = new Client({ connectionString: PG_URL })
    await pg.connect()
  })
  afterAll(async () => {
    try {
      if (sites.length > 0) {
        await pg.query('delete from public.youtube_videos where site_id = any($1::uuid[])', [sites])
        await pg.query('delete from public.youtube_channels where site_id = any($1::uuid[])', [sites])
        await apagarSites(pg, 'id = any($1::uuid[])', [sites])
      }
    } finally {
      await pg.end()
    }
  })

  it('numa linha existente não lança, title e version não mudam, privacy_checked_at preenchido', async () => {
    const svc = getSupabaseServiceClient()
    const siteId = (await seedSite(svc)).siteId
    sites.push(siteId)
    const id = randomUUID()
    const x = id.replace(/-/g, '')
    await pg.query(
      `insert into public.youtube_channels (id, site_id, channel_id, locale, handle, name, uploads_playlist_id, slug)
       values ($1, $2, $3, 'pt', $4, 'T', $5, $6)`,
      [id, siteId, 'UC' + x.slice(0, 22), '@t' + x.slice(0, 8), 'UU' + x.slice(2, 24), 'c-' + x.slice(0, 10)],
    )
    await pg.query(
      `insert into public.youtube_videos (site_id, channel_id, youtube_video_id, title, published_at)
       values ($1, $2, 'vid00000001', 'Titulo', now() - interval '3 days')`,
      [siteId, id],
    )
    const antes = (await pg.query('select title, version, updated_at, privacy_checked_at from public.youtube_videos where youtube_video_id = $1 and site_id = $2', ['vid00000001', siteId])).rows[0]
    expect(antes.privacy_checked_at).toBeNull()

    const channel = { id, site_id: siteId, handle: '@t', showcase: false, privacy_anomaly_since: null } as YouTubeChannelRow
    const r = await refreshPrivacy(svc, channel, 'k')
    expect(r.written).toBe(1)
    expect(r.anomalias).toEqual([])

    const depois = (await pg.query('select title, version, updated_at, privacy_status, privacy_checked_at from public.youtube_videos where youtube_video_id = $1 and site_id = $2', ['vid00000001', siteId])).rows[0]
    expect(depois.title).toBe(antes.title)
    expect(depois.version).toBe(antes.version)
    expect(depois.updated_at).toEqual(antes.updated_at)
    expect(depois.privacy_status).toBe('unlisted')
    expect(depois.privacy_checked_at).not.toBeNull()
  })
})
