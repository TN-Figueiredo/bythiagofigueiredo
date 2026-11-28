// @vitest-environment node
/**
 * Home do canal por idioma, Task 2: RPCs youtube_showcase_set e youtube_videos_privacy_apply (service_role só).
 *   HAS_LOCAL_DB=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421 SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54422/postgres \
 *   npx vitest run test/integration/home-vitrine-rpcs.test.ts --no-file-parallelism
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { Client } from 'pg'
import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { createClient } from '@supabase/supabase-js'
import { skipIfNoLocalDb, getLocalJwtSecret } from '../helpers/db-skip'
import { seedSite } from '../helpers/db-seed'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { apagarSites } from '../helpers/limpa-cena'

vi.setConfig({ testTimeout: 60_000 })

const PG_URL = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'

describe.skipIf(skipIfNoLocalDb())('Home por idioma T2: RPCs da vitrine e da privacidade', () => {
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
        await pg.query('delete from public.audit_log where site_id = any($1::uuid[])', [sites])
        await apagarSites(pg, 'id = any($1::uuid[])', [sites])
      }
    } finally {
      await pg.end()
    }
  })

  const svc = () => getSupabaseServiceClient()
  async function novoSite(): Promise<string> {
    const id = (await seedSite(svc())).siteId
    sites.push(id)
    return id
  }
  async function canal(siteId: string, locale: string, createdAt = '2026-01-01T00:00:00Z'): Promise<string> {
    const id = randomUUID()
    const x = id.replace(/-/g, '')
    await pg.query(
      `insert into public.youtube_channels (id, site_id, channel_id, locale, handle, name, uploads_playlist_id, slug, created_at)
       values ($1, $2, $3, $4, $5, 'T', $6, $7, $8)`,
      [id, siteId, 'UC' + x.slice(0, 22), locale, '@t' + x.slice(0, 8), 'UU' + x.slice(2, 24), 'c-' + x.slice(0, 10), createdAt],
    )
    return id
  }
  async function video(siteId: string, canalId: string, yt: string): Promise<void> {
    await pg.query(
      `insert into public.youtube_videos (site_id, channel_id, youtube_video_id, title, published_at)
       values ($1, $2, $3, 'V', now() - interval '10 days')`,
      [siteId, canalId, yt],
    )
  }
  async function marcados(siteId: string, locale: string): Promise<string[]> {
    const r = await pg.query('select id from public.youtube_channels where site_id=$1 and locale=$2 and showcase', [siteId, locale])
    return r.rows.map((x: { id: string }) => x.id)
  }
  const setar = (s: string, l: string, c: string | null, actor: string | null = null) =>
    svc().rpc('youtube_showcase_set', { p_site_id: s, p_locale: l, p_channel_id: c, p_actor: actor } as never)

  // O psql com `set role anon` derruba o Postgres local; pelo PostgREST não. Dois testes: ACL (regra do Postgres) e a chamada real.
  it('anon e authenticated sem EXECUTE (42501) nas duas RPCs; service_role com', async () => {
    for (const fn of ['public.youtube_showcase_set(uuid,text,uuid,uuid)', 'public.youtube_videos_privacy_apply(uuid,jsonb)']) {
      const r = await pg.query(
        `select has_function_privilege('anon', $1, 'execute') as anon,
                has_function_privilege('authenticated', $1, 'execute') as auth,
                has_function_privilege('service_role', $1, 'execute') as svc`,
        [fn],
      )
      expect(r.rows[0]).toEqual({ anon: false, auth: false, svc: true })
    }
  })

  it('42501 pelo PostgREST com JWT anon e authenticated nas duas RPCs', async () => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL as string
    for (const role of ['anon', 'authenticated']) {
      const tok = jwt.sign({ role, ...(role === 'authenticated' ? { sub: randomUUID() } : {}) }, getLocalJwtSecret(), { expiresIn: '5m' })
      const c = createClient(url, tok, { auth: { persistSession: false, autoRefreshToken: false } })
      const a = await c.rpc('youtube_showcase_set', { p_site_id: randomUUID(), p_locale: 'pt', p_channel_id: null, p_actor: null } as never)
      expect(a.error?.code, role).toBe('42501')
      const b = await c.rpc('youtube_videos_privacy_apply', { p_site_id: randomUUID(), p_rows: [] } as never)
      expect(b.error?.code, role).toBe('42501')
    }
  })

  it('idioma fora de pt/en: showcase_locale_invalid', async () => {
    const s = await novoSite()
    for (const l of ['fr', null]) {
      const r = await setar(s, l as string, null)
      expect(r.error?.code).toBe('P0001')
      expect(r.error?.message).toContain('showcase_locale_invalid')
    }
  })

  it('audit_log grava org_id lido de sites', async () => {
    const s = await novoSite()
    const a = await canal(s, 'pt')
    await setar(s, 'pt', a)
    const r = await pg.query(`select au.org_id, si.org_id as site_org from public.audit_log au join public.sites si on si.id = au.site_id where au.site_id=$1 and au.action='youtube_showcase_set'`, [s])
    expect(r.rowCount).toBe(1)
    expect(r.rows[0].org_id).not.toBeNull()
    expect(r.rows[0].org_id).toBe(r.rows[0].site_org)
  })

  it('troca sem violar o índice, a última vence, e audit_log ganha 1 linha por troca', async () => {
    const s = await novoSite()
    const a = await canal(s, 'pt')
    const b = await canal(s, 'pt', '2026-01-02T00:00:00Z')
    expect((await setar(s, 'pt', a)).error).toBeNull()
    expect(await marcados(s, 'pt')).toEqual([a])
    expect((await setar(s, 'pt', b)).error).toBeNull()
    expect(await marcados(s, 'pt')).toEqual([b])
    expect((await setar(s, 'pt', a)).error).toBeNull()
    expect(await marcados(s, 'pt')).toEqual([a])
    const au = await pg.query(`select before_data, after_data, resource_id from public.audit_log where site_id=$1 and action='youtube_showcase_set' order by created_at`, [s])
    expect(au.rowCount).toBe(3)
    expect(au.rows[1].before_data).toEqual({ channel_id: a })
    expect(au.rows[1].after_data).toEqual({ channel_id: b })
  })

  it('recusa canal de outro site e de outro idioma (P0001) sem mudar a vitrine', async () => {
    const s = await novoSite()
    const outro = await novoSite()
    const a = await canal(s, 'pt')
    const en = await canal(s, 'en')
    const alheio = await canal(outro, 'pt')
    await setar(s, 'pt', a)
    for (const c of [en, alheio]) {
      const r = await setar(s, 'pt', c)
      expect(r.error?.code).toBe('P0001')
      expect(r.error?.message).toContain('showcase_channel_mismatch')
    }
    expect(await marcados(s, 'pt')).toEqual([a])
  })

  it('p_channel_id null deixa o idioma sem vitrine', async () => {
    const s = await novoSite()
    const a = await canal(s, 'pt')
    await setar(s, 'pt', a)
    expect((await setar(s, 'pt', null)).error).toBeNull()
    expect(await marcados(s, 'pt')).toEqual([])
  })

  it('duas chamadas concorrentes deixam exatamente 1 marcado', async () => {
    const s = await novoSite()
    const a = await canal(s, 'pt')
    const b = await canal(s, 'pt', '2026-01-02T00:00:00Z')
    const c1 = getSupabaseServiceClient()
    const c2 = getSupabaseServiceClient()
    const [r1, r2] = await Promise.all([
      c1.rpc('youtube_showcase_set', { p_site_id: s, p_locale: 'pt', p_channel_id: a, p_actor: null } as never),
      c2.rpc('youtube_showcase_set', { p_site_id: s, p_locale: 'pt', p_channel_id: b, p_actor: null } as never),
    ])
    expect(r1.error).toBeNull()
    expect(r2.error).toBeNull()
    expect((await marcados(s, 'pt')).length).toBe(1)
  })

  it('privacy_apply: cada vídeo com os seus campos; versão e updated_at intactos', async () => {
    const s = await novoSite()
    const c = await canal(s, 'pt')
    await video(s, c, 'v1'); await video(s, c, 'v2'); await video(s, c, 'v3')
    const antes = await pg.query('select youtube_video_id, version, updated_at from public.youtube_videos where site_id=$1 order by 1', [s])
    const r = await svc().rpc('youtube_videos_privacy_apply', {
      p_site_id: s,
      p_rows: [
        { youtube_video_id: 'v1', privacy_status: 'public', embeddable: true, upload_status: 'processed', live_broadcast_content: 'none' },
        { youtube_video_id: 'v2', privacy_status: 'unlisted', embeddable: false, upload_status: 'uploaded', live_broadcast_content: 'upcoming' },
        { youtube_video_id: 'v3', privacy_status: 'private', embeddable: true, upload_status: 'rejected', live_broadcast_content: 'live' },
      ],
    } as never)
    expect(r.error).toBeNull()
    expect(r.data).toBe(3)
    const d = await pg.query('select * from public.youtube_videos where site_id=$1 order by youtube_video_id', [s])
    expect(d.rows.map((x: Record<string, unknown>) => [x.privacy_status, x.embeddable, x.upload_status, x.live_broadcast_content])).toEqual([
      ['public', true, 'processed', 'none'],
      ['unlisted', false, 'uploaded', 'upcoming'],
      ['private', true, 'rejected', 'live'],
    ])
    expect(d.rows.every((x: Record<string, unknown>) => x.privacy_checked_at !== null)).toBe(true)
    d.rows.forEach((x: Record<string, unknown>, i: number) => {
      expect(x.version).toEqual(antes.rows[i].version)
      expect(x.updated_at).toEqual(antes.rows[i].updated_at)
    })
  })

  it('privacy_apply: tudo null, sem embeddable, id duplicado, id ausente e outro site', async () => {
    const s = await novoSite()
    const outro = await novoSite()
    const c = await canal(s, 'pt')
    await video(s, c, 'a1'); await video(s, c, 'a2')
    // todos os campos null → sem erro de tipo, 4 campos a null
    const n = await svc().rpc('youtube_videos_privacy_apply', { p_site_id: s, p_rows: [{ youtube_video_id: 'a1' }, { youtube_video_id: 'a2', privacy_status: null, embeddable: null }] } as never)
    expect(n.error).toBeNull()
    expect(n.data).toBe(2)
    // lote sem embeddable em nenhum item
    const m = await svc().rpc('youtube_videos_privacy_apply', { p_site_id: s, p_rows: [{ youtube_video_id: 'a1', privacy_status: 'public' }] } as never)
    expect(m.error).toBeNull()
    expect(m.data).toBe(1)
    // id duplicado → 1 linha
    const dup = await svc().rpc('youtube_videos_privacy_apply', {
      p_site_id: s,
      p_rows: [{ youtube_video_id: 'a2', privacy_status: 'public' }, { youtube_video_id: 'a2', privacy_status: 'public' }],
    } as never)
    expect(dup.error).toBeNull()
    expect(dup.data).toBe(1)
    // duplicata com valores diferentes: a última ocorrência vence, nos dois sentidos
    for (const [ord, esperado] of [[['unlisted', 'private'], 'private'], [['private', 'unlisted'], 'unlisted']] as const) {
      const d = await svc().rpc('youtube_videos_privacy_apply', {
        p_site_id: s,
        p_rows: [{ youtube_video_id: 'a2', privacy_status: ord[0] }, { youtube_video_id: 'a1', privacy_status: 'public' }, { youtube_video_id: 'a2', privacy_status: ord[1] }],
      } as never)
      expect(d.error).toBeNull()
      expect(d.data).toBe(2)
      const r = await pg.query(`select privacy_status from public.youtube_videos where site_id=$1 and youtube_video_id='a2'`, [s])
      expect(r.rows[0].privacy_status).toBe(esperado)
    }
    // site errado → 0 linhas
    const alheio = await svc().rpc('youtube_videos_privacy_apply', { p_site_id: outro, p_rows: [{ youtube_video_id: 'a1', privacy_status: 'private' }] } as never)
    expect(alheio.error).toBeNull()
    expect(alheio.data).toBe(0)
    const a1 = await pg.query(`select privacy_status from public.youtube_videos where site_id=$1 and youtube_video_id='a1'`, [s])
    expect(a1.rows[0].privacy_status).toBe('public')
  })
})
