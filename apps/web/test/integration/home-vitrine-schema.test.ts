// @vitest-environment node
/**
 * Home do canal por idioma, Task 1: schema da vitrine (youtube_channels.showcase, triggers a_/b_, índice único parcial) e da
 * privacidade (youtube_videos.privacy_*), contra o banco local. Banco de integração:
 *   HAS_LOCAL_DB=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421 SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54422/postgres \
 *   npx vitest run test/integration/home-vitrine-schema.test.ts --no-file-parallelism
 * O backfill é testado reaplicando o próprio arquivo da migration (é idempotente).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { Client } from 'pg'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { skipIfNoLocalDb } from '../helpers/db-skip'
import { seedSite } from '../helpers/db-seed'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { apagarSites } from '../helpers/limpa-cena'

vi.setConfig({ testTimeout: 60_000 })

const PG_URL = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const MIG_DIR = join(__dirname, '../../../../supabase/migrations')
const MIG = readFileSync(
  join(MIG_DIR, readdirSync(MIG_DIR).find(f => f.endsWith('_home_vitrine_por_idioma_e_privacidade.sql'))!),
  'utf8',
)

describe.skipIf(skipIfNoLocalDb())('Home por idioma T1: schema da vitrine e da privacidade', () => {
  let pg: Client
  const sites: string[] = []
  const usuarios: string[] = []

  beforeAll(async () => {
    pg = new Client({ connectionString: PG_URL })
    await pg.connect()
  })
  afterAll(async () => {
    try {
      if (sites.length > 0) {
        await pg.query('delete from public.youtube_videos where site_id = any($1::uuid[])', [sites])
        await pg.query('delete from public.yt_own_video_meta_daily where site_id = any($1::uuid[])', [sites])
        await pg.query('delete from public.youtube_channels where site_id = any($1::uuid[])', [sites])
        await pg.query('delete from public.site_memberships where site_id = any($1::uuid[])', [sites])
        await pg.query('delete from public.audit_log where site_id = any($1::uuid[])', [sites])
      }
      if (usuarios.length > 0) await pg.query('delete from auth.users where id = any($1::uuid[])', [usuarios])
      if (sites.length > 0) await apagarSites(pg, 'id = any($1::uuid[])', [sites])
    } finally {
      await pg.end()
    }
  })

  async function novoSite(): Promise<string> {
    const id = (await seedSite(getSupabaseServiceClient())).siteId
    sites.push(id)
    return id
  }
  async function canal(siteId: string, locale: string, createdAt: string, id: string = randomUUID()): Promise<string> {
    const x = randomUUID().replace(/-/g, '')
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
  async function showcaseDe(id: string): Promise<boolean> {
    return (await pg.query('select showcase from public.youtube_channels where id = $1', [id])).rows[0].showcase
  }
  async function comoEditor(siteId: string, fn: () => Promise<void>): Promise<{ erro: string | null }> {
    const user = randomUUID()
    usuarios.push(user)
    await pg.query(`insert into auth.users (id, aud, role, email) values ($1, 'authenticated', 'authenticated', $2)`, [user, user + '@h3.test'])
    await pg.query(`insert into public.site_memberships (site_id, user_id, role) values ($1, $2, 'editor')`, [siteId, user])
    await pg.query('begin')
    try {
      await pg.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: user, role: 'authenticated' })])
      await pg.query('set local role authenticated')
      await fn()
      return { erro: null }
    } catch (e) {
      return { erro: e instanceof Error ? e.message : String(e) }
    } finally {
      await pg.query('rollback')
    }
  }

  it('índice recusa dois showcase no mesmo site e idioma', async () => {
    const s = await novoSite()
    const a = await canal(s, 'pt', '2026-01-01T00:00:00Z')
    const b = await canal(s, 'pt', '2026-01-02T00:00:00Z')
    await pg.query('update public.youtube_channels set showcase = true where id = $1', [a])
    await expect(pg.query('update public.youtube_channels set showcase = true where id = $1', [b])).rejects.toMatchObject({ code: '23505' })
    // outro idioma no mesmo site é livre
    const c = await canal(s, 'en', '2026-01-03T00:00:00Z')
    await pg.query('update public.youtube_channels set showcase = true where id = $1', [c])
  })

  it('editor autenticado não liga showcase por UPDATE nem por INSERT', async () => {
    const s = await novoSite()
    const a = await canal(s, 'pt', '2026-01-01T00:00:00Z')
    const up = await comoEditor(s, async () => { await pg.query('update public.youtube_channels set showcase = true where id = $1', [a]) })
    expect(up.erro).toMatch(/showcase/)
    const x = randomUUID().replace(/-/g, '')
    const ins = await comoEditor(s, async () => {
      await pg.query(
        `insert into public.youtube_channels (site_id, channel_id, locale, handle, name, uploads_playlist_id, slug, showcase)
         values ($1, $2, 'en', $3, 'T', $4, $5, true)`,
        [s, 'UC' + x.slice(0, 22), '@t' + x.slice(0, 8), 'UU' + x.slice(2, 24), 'c-' + x.slice(0, 10)],
      )
    })
    expect(ins.erro).toMatch(/showcase/)
    expect(await showcaseDe(a)).toBe(false)
  })

  it('editor muda locale de canal vitrine → sucesso e showcase=false; update niche com o mesmo locale mantém showcase=true', async () => {
    const s = await novoSite()
    const a = await canal(s, 'pt', '2026-01-01T00:00:00Z')
    await pg.query('update public.youtube_channels set showcase = true where id = $1', [a])
    const mesmo = await comoEditor(s, async () => {
      const r = await pg.query(`update public.youtube_channels set niche = null, locale = 'pt' where id = $1`, [a])
      expect(r.rowCount).toBe(1)
    })
    expect(mesmo.erro).toBeNull()
    // o rollback do helper desfez o update; confere o estado e faz o update de verdade como postgres
    await pg.query(`update public.youtube_channels set niche = null, locale = 'pt' where id = $1`, [a])
    expect(await showcaseDe(a)).toBe(true)
    const troca = await comoEditor(s, async () => {
      const r = await pg.query(`update public.youtube_channels set locale = 'en' where id = $1 returning showcase`, [a])
      expect(r.rowCount).toBe(1)
      expect(r.rows[0].showcase).toBe(false)
    })
    expect(troca.erro).toBeNull()
    await pg.query(`update public.youtube_channels set locale = 'en' where id = $1`, [a])
    expect(await showcaseDe(a)).toBe(false)
  })

  it('controle positivo: editor insere canal com showcase=false', async () => {
    const s = await novoSite()
    const x = randomUUID().replace(/-/g, '')
    const ins = await comoEditor(s, async () => {
      await pg.query(
        `insert into public.youtube_channels (site_id, channel_id, locale, handle, name, uploads_playlist_id, slug, showcase)
         values ($1, $2, 'en', $3, 'T', $4, $5, false)`,
        [s, 'UC' + x.slice(0, 22), '@t' + x.slice(0, 8), 'UU' + x.slice(2, 24), 'c-' + x.slice(0, 10)],
      )
    })
    expect(ins.erro).toBeNull()
  })

  it('editor muda locale E showcase no mesmo SET: recusado (a_ zera antes, b_ vê showcase mudar)', async () => {
    // Quem evita o erro no UPDATE de locale puro é o `of showcase` do b_ (não dispara); o prefixo a_/b_ só fixa a ordem.
    // Com os dois no mesmo SET, a_ roda primeiro e o b_ recusa: comportamento mais seguro, que deve ficar.
    const s = await novoSite()
    const a = await canal(s, 'pt', '2026-01-01T00:00:00Z')
    await pg.query('update public.youtube_channels set showcase = true where id = $1', [a])
    const r = await comoEditor(s, async () => {
      await pg.query(`update public.youtube_channels set locale = 'en', showcase = true where id = $1`, [a])
    })
    expect(r.erro).toMatch(/showcase/)
    expect(await showcaseDe(a)).toBe(true)
  })

  it('backfill escolhe o mais antigo por site e idioma, inclusive dois canais no mesmo milissegundo (desempate por id)', async () => {
    const s = await novoSite()
    const antigo = await canal(s, 'pt', '2026-01-01T00:00:00Z')
    await canal(s, 'pt', '2026-02-01T00:00:00Z')
    // mesmo milissegundo (microssegundos diferentes): vence o menor id
    const idMenor = '00000000-0000-4000-8000-000000000001'
    const idMaior = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
    await canal(s, 'en', '2026-03-01T00:00:00.000900Z', idMaior)
    await canal(s, 'en', '2026-03-01T00:00:00.000100Z', idMenor)
    await pg.query(MIG)
    expect(await showcaseDe(antigo)).toBe(true)
    expect(await showcaseDe(idMenor)).toBe(true)
    expect(await showcaseDe(idMaior)).toBe(false)
    const n = await pg.query('select count(*) filter (where showcase)::int as n from public.youtube_channels where site_id = $1', [s])
    expect(n.rows[0].n).toBe(2)
  })

  it('backfill de privacidade: public em D-3 e private em D-1 → não é promovido; sync gravou unlisted depois → reaplicar não sobrescreve', async () => {
    const s = await novoSite()
    const c = await canal(s, 'pt', '2026-01-01T00:00:00Z')
    await video(s, c, 'vidPriv00001')
    await video(s, c, 'vidPub000001')
    const meta = (yt: string, dia: number, st: string, cap: string) => pg.query(
      `insert into public.yt_own_video_meta_daily (youtube_video_id, day_pt, site_id, channel_id, privacy_status, captured_at)
       values ($1, current_date - $2::int, $3, $4, $5, $6::timestamptz)`,
      [yt, dia, s, c, st, cap],
    ).catch(async e => { throw new Error('meta_daily: ' + e.message) })
    await meta('vidPriv00001', 3, 'public', new Date(Date.now() - 3 * 864e5).toISOString())
    await meta('vidPriv00001', 1, 'private', new Date(Date.now() - 864e5).toISOString())
    await meta('vidPub000001', 1, 'public', new Date(Date.now() - 864e5).toISOString())
    await pg.query(MIG)
    const r = await pg.query(`select youtube_video_id, privacy_status from public.youtube_videos where site_id = $1 order by 1`, [s])
    expect(Object.fromEntries(r.rows.map(x => [x.youtube_video_id, x.privacy_status]))).toEqual({ vidPriv00001: null, vidPub000001: 'public' })
    // o sync grava unlisted, com data mais nova que a coleta
    await pg.query(`update public.youtube_videos set privacy_status = 'unlisted', privacy_checked_at = now() where site_id = $1 and youtube_video_id = 'vidPub000001'`, [s])
    await pg.query(MIG)
    const r2 = await pg.query(`select privacy_status from public.youtube_videos where site_id = $1 and youtube_video_id = 'vidPub000001'`, [s])
    expect(r2.rows[0].privacy_status).toBe('unlisted')
  })

  it("check recusa privacy_status='x'", async () => {
    const s = await novoSite()
    const c = await canal(s, 'pt', '2026-01-01T00:00:00Z')
    await video(s, c, 'vidCheck0001')
    await expect(pg.query(`update public.youtube_videos set privacy_status = 'x' where site_id = $1`, [s])).rejects.toMatchObject({ code: '23514' })
  })
})
