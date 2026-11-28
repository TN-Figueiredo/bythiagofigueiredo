// @vitest-environment node
/**
 * Home do canal por idioma, Task 16: RLS anon só vê vídeo público e comentário de vídeo público.
 *   HAS_LOCAL_DB=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421 SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54422/postgres \
 *   npx vitest run test/integration/home-rls-anon.test.ts --no-file-parallelism
 * O anon é testado pelo PostgREST (psql com `set role anon` derruba o Postgres local).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { Client } from 'pg'
import { randomUUID } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { skipIfNoLocalDb } from '../helpers/db-skip'
import { seedSite, seedStaffUser, ANON_KEY } from '../helpers/db-seed'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { apagarSites } from '../helpers/limpa-cena'

vi.setConfig({ testTimeout: 60_000 })

const PG_URL = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const opts = { auth: { persistSession: false, autoRefreshToken: false } }

describe.skipIf(skipIfNoLocalDb())('Home por idioma T16: RLS anon só público', () => {
  let pg: Client
  let anon: SupabaseClient
  let editor: SupabaseClient
  let siteId: string
  let unlistedId: string
  let publicId: string
  let nullId: string
  let hiddenId: string
  let userId: string

  beforeAll(async () => {
    pg = new Client({ connectionString: PG_URL })
    await pg.connect()
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL as string
    anon = createClient(url, ANON_KEY, opts)
    const seeded = await seedSite(getSupabaseServiceClient())
    siteId = seeded.siteId
    const staff = await seedStaffUser(getSupabaseServiceClient(), seeded.orgId, 'admin')
    userId = staff.userId
    editor = createClient(url, ANON_KEY, { ...opts, global: { headers: { Authorization: `Bearer ${staff.jwt}` } } })
    const x = randomUUID().replace(/-/g, '')
    const ch = await pg.query(
      `insert into public.youtube_channels (site_id, channel_id, locale, handle, name, uploads_playlist_id, slug)
       values ($1, $2, 'pt', $3, 'T', $4, $5) returning id`,
      [siteId, 'UC' + x.slice(0, 22), '@t' + x.slice(0, 8), 'UU' + x.slice(2, 24), 'c-' + x.slice(0, 10)],
    )
    const mk = async (yt: string, privacy: string | null, hidden = false): Promise<string> =>
      (await pg.query(
        `insert into public.youtube_videos (site_id, channel_id, youtube_video_id, title, published_at, privacy_status, is_hidden)
         values ($1, $2, $3, 'V', now() - interval '10 days', $4, $5) returning id`,
        [siteId, ch.rows[0].id, yt, privacy, hidden],
      )).rows[0].id
    unlistedId = await mk(x.slice(0, 11), 'unlisted')
    publicId = await mk(x.slice(11, 22), 'public')
    nullId = await mk(x.slice(21, 32), null)
    hiddenId = await mk(x.slice(5, 16), 'public', true)
    for (const v of [unlistedId, publicId, nullId, hiddenId]) {
      await pg.query(
        `insert into public.youtube_curated_comments (site_id, video_id, author_handle, text_pt, text_en) values ($1, $2, '@a', 'x', 'x')`,
        [siteId, v],
      )
    }
  })
  afterAll(async () => {
    try {
      if (siteId) {
        await pg.query('delete from public.youtube_curated_comments where site_id = $1', [siteId])
        await pg.query('delete from public.youtube_videos where site_id = $1', [siteId])
        await pg.query('delete from public.youtube_channels where site_id = $1', [siteId])
        await pg.query('delete from public.organization_members where user_id = $1', [userId])
        await apagarSites(pg, 'id = any($1::uuid[])', [[siteId]])
        if (userId) await pg.query('delete from auth.users where id = $1', [userId])
      }
    } finally {
      await pg.end()
    }
  })

  it('anon: vídeo unlisted → 0 linhas', async () => {
    const r = await anon.from('youtube_videos').select('id').eq('id', unlistedId)
    expect(r.error).toBeNull()
    expect(r.data).toHaveLength(0)
  })

  it('anon: vídeo com privacy_status null → 0 linhas', async () => {
    const r = await anon.from('youtube_videos').select('id').eq('id', nullId)
    expect(r.error).toBeNull()
    expect(r.data).toHaveLength(0)
  })

  it('anon: vídeo public com is_hidden=true → 0 linhas (vídeo e comentário)', async () => {
    const v = await anon.from('youtube_videos').select('id').eq('id', hiddenId)
    expect(v.error).toBeNull()
    expect(v.data).toHaveLength(0)
    const c = await anon.from('youtube_curated_comments').select('id').eq('video_id', hiddenId)
    expect(c.data).toHaveLength(0)
  })

  it('anon: vídeo public visível', async () => {
    const r = await anon.from('youtube_videos').select('id').eq('id', publicId)
    expect(r.error).toBeNull()
    expect(r.data).toHaveLength(1)
  })

  it('anon: comentário de vídeo null → 0 (e de unlisted também); de public → 1', async () => {
    const r = await anon.from('youtube_curated_comments').select('video_id').eq('site_id', siteId)
    expect(r.error).toBeNull()
    expect((r.data ?? []).map((x) => x.video_id)).toEqual([publicId])
    const n = await anon.from('youtube_curated_comments').select('id').eq('video_id', nullId)
    expect(n.data).toHaveLength(0)
  })

  it('editor autenticado (staff_read_all) continua vendo o unlisted', async () => {
    const r = await editor.from('youtube_videos').select('id').eq('id', unlistedId)
    expect(r.error).toBeNull()
    expect(r.data).toHaveLength(1)
  })
})
