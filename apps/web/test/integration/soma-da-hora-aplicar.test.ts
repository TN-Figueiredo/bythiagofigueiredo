// @vitest-environment node
/**
 * Soma da hora (E15, parte 2), T1a: `competitor_hour_fold_aplicar` e a coluna `fases`, contra Postgres de verdade.
 * Banco: SÓ o `bythiago_int`. Rodar com:
 *   HAS_LOCAL_DB=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421 SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54422/postgres \
 *   npx vitest run test/integration/soma-da-hora-aplicar.test.ts --no-file-parallelism
 * Execução como anon/authenticated é conferida só pelo catálogo (chamar sem EXECUTE derruba este Postgres local).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { Client } from 'pg'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { skipIfNoLocalDb, dbUrlDoTeste } from '../helpers/db-skip'
import { apagarSites } from '../helpers/limpa-cena'

const DIR = path.resolve(__dirname, '../../../../supabase/migrations')
const DIA = '2026-10-13'
const MES = '2026-10-01'
const ASSINATURA = 'public.competitor_hour_fold_aplicar(jsonb)'

interface Casa { i: unknown; n: unknown; v: number | null; l: number | null; c: number | null; sv: number | null; sl: number | null; sc: number | null }
interface Parcela { phase: string; casas: Casa[]; [campo: string]: unknown }
interface Dia { video_id: string; day: string; intervals_clean: number; intervals_long: number; fases: number; parcelas: Parcela[] }
interface Retorno { somados: number; repetidos: number; ausentes: number; congelados: number }

const casa = (i: unknown, extra: Partial<Casa> = {}): Casa => ({ i, n: 1, v: 10, l: null, c: 0, sv: 0.25, sl: null, sc: null, ...extra })
const parcela = (phase: 'lancamento' | 'depois', casas: Casa[], extra: Record<string, number> = {}): Parcela => ({
  phase, casas, video_days_views: 0, video_days_likes: 0, video_days_comments: 0,
  long_intervals: 0, long_views: 0, long_likes: 0, long_comments: 0,
  neg_views_n: 0, neg_views_sum: 0, neg_likes_n: 0, neg_likes_sum: 0, neg_comments_n: 0, neg_comments_sum: 0, ...extra,
})
const dia = (video: string, parcelas: Parcela[] = [parcela('lancamento', [casa(0)])], extra: Partial<Dia> = {}): Dia => ({
  video_id: video, day: DIA, intervals_clean: parcelas.reduce((s, p) => s + p.casas.length, 0), intervals_long: parcelas.reduce((s, p) => s + Number(p.long_intervals ?? 0), 0),
  fases: parcelas.reduce((f, p) => f | (p.phase === 'lancamento' ? 1 : 2), 0), parcelas, ...extra,
})

const aplicar = async (c: Client, dias: unknown): Promise<Retorno> =>
  (await c.query('select public.competitor_hour_fold_aplicar($1::jsonb) as r', [JSON.stringify(dias)])).rows[0].r as Retorno
const mapas = async (c: Client, site: string) =>
  (await c.query('select * from public.competitor_channel_hour_map where site_id = $1 order by competitor_channel_id, month, format, phase', [site])).rows as Record<string, unknown>[]
const semRelogio = (linhas: Record<string, unknown>[]) => linhas.map(({ updated_at: _u, ...resto }) => resto)
const registro = async (c: Client, site: string) =>
  (await c.query('select video_id, day::text as day, fases, intervals_clean, intervals_long from public.competitor_hour_fold_log where site_id = $1 order by video_id, day', [site]))
    .rows as { video_id: string; day: string; fases: number; intervals_clean: number; intervals_long: number }[]

async function recusa(c: Client, dias: unknown): Promise<string> {
  await c.query('savepoint r')
  try {
    await aplicar(c, dias)
    await c.query('release savepoint r')
    return 'passou'
  } catch (e) {
    await c.query('rollback to savepoint r')
    return (e as Error).message
  }
}

interface Cena { org: string; site: string; canal: string; videos: string[] }
async function cena(c: Client, nVideos = 2, isShort = false): Promise<Cena> {
  const slug = 'soma-' + Math.random().toString(36).slice(2, 10)
  const org = (await c.query(`insert into public.organizations (name, slug, parent_org_id) values ($1, $1, (select id from public.organizations order by created_at limit 1)) returning id`, [slug])).rows[0].id as string
  const site = (await c.query(`insert into public.sites (org_id, name, slug, primary_domain) values ($1, $2, $2, $3) returning id`, [org, slug, slug + '.invalid'])).rows[0].id as string
  const canal = (await c.query(`insert into public.competitor_channels (site_id, channel_id, channel_name, video_limit) values ($1, $2, $2, 50) returning id`, [site, 'UC' + slug])).rows[0].id as string
  const videos = (await c.query(`insert into public.competitor_videos (competitor_channel_id, video_id, title, published_at, is_short)
    select $1, $2 || g, 'v', '2026-10-12T12:00:00Z', $3 from generate_series(1, $4::int) g returning id`, [canal, slug, isShort, nVideos])).rows.map(r => r.id as string)
  return { org, site, canal, videos }
}

describe.skipIf(skipIfNoLocalDb())('soma da hora: competitor_hour_fold_aplicar', () => {
  let c: Client
  beforeAll(async () => { c = new Client({ connectionString: dbUrlDoTeste() }); await c.connect() })
  afterAll(async () => { await c.end() })
  beforeEach(async () => { await c.query('begin') })
  afterEach(async () => { await c.query('rollback') })

  it('vários canais, formatos, meses e as duas fases na mesma chamada não se misturam', async () => {
    const a = await cena(c, 2), b = await cena(c, 1, true), v = a.videos
    await c.query('update public.competitor_videos set is_short = true where id = $1', [v[1]])
    const duas = (x: string, k: number) => dia(x, [parcela('lancamento', [casa(1, { v: k })], { long_views: k }), parcela('depois', [casa(2, { v: k * 10 })], { long_views: k * 10 })])
    expect(await aplicar(c, [duas(v[0]!, 1), duas(v[1]!, 2), duas(b.videos[0]!, 3), { ...duas(v[0]!, 4), day: '2026-11-02' }])).toMatchObject({ somados: 4 })
    const r = async (s: string) => (await mapas(c, s)).map(m => [(m.month as Date).getMonth() + 1, m.format, m.phase, m.videos, m.long_views, (m.views_sum as string[])[1], (m.views_sum as string[])[2], (m.n_intervals as number[]).reduce((x, y) => x + y, 0)])
    expect(await r(a.site)).toEqual([
      [10, 'longo', 'depois', 1, '10', '0', '10', 1], [10, 'longo', 'lancamento', 1, '1', '1', '0', 1],
      [10, 'short', 'depois', 1, '20', '0', '20', 1], [10, 'short', 'lancamento', 1, '2', '2', '0', 1],
      [11, 'longo', 'depois', 1, '40', '0', '40', 1], [11, 'longo', 'lancamento', 1, '4', '4', '0', 1]])
    expect(await r(b.site)).toEqual([[10, 'short', 'depois', 1, '30', '0', '30', 1], [10, 'short', 'lancamento', 1, '3', '3', '0', 1]])
  })

  it('duas vezes o mesmo lote: os vetores ficam iguais e a segunda conta repetidos', async () => {
    const s = await cena(c)
    const lote = s.videos.map(v => dia(v, [parcela('lancamento', [casa(5, { l: 2, sl: 0.5 })], { video_days_views: 1, long_intervals: 1, long_views: 7, neg_likes_n: 1, neg_likes_sum: -3 })]))
    expect(await aplicar(c, lote)).toEqual({ somados: 2, repetidos: 0, ausentes: 0, congelados: 0 })
    const antes = semRelogio(await mapas(c, s.site))
    expect(antes).toHaveLength(1)
    expect(antes[0]).toMatchObject({ videos: 2, video_days_views: 2, long_intervals: 2, long_views: '14', neg_likes_n: 2, neg_likes_sum: '-6', rule_version: 1, format: 'longo', phase: 'lancamento' })
    expect((antes[0]!.views_sum as string[])[5]).toBe('20')
    expect((antes[0]!.likes_sum as number[])[5]).toBe(4)
    expect((antes[0]!.n_intervals as number[])[5]).toBe(2)
    expect((antes[0]!.views_share as number[])[5]).toBeCloseTo(0.5, 5)
    expect(await aplicar(c, lote)).toEqual({ somados: 0, repetidos: 2, ausentes: 0, congelados: 0 })
    expect(semRelogio(await mapas(c, s.site))).toEqual(antes)
  })

  it('a casa 0 cai na posição 1 do array e a casa 167 na 168; cardinalidade 168', async () => {
    const s = await cena(c, 1)
    await aplicar(c, [dia(s.videos[0]!, [parcela('depois', [casa(0, { v: 3 }), casa(167, { v: 9 })])])])
    const r = (await c.query(`select views_sum[1] as p1, views_sum[168] as p168, views_sum[2] as p2, n_intervals[1] as n1, n_intervals[168] as n168,
      cardinality(views_sum) as card from public.competitor_channel_hour_map where site_id = $1`, [s.site])).rows[0]
    expect(r).toEqual({ p1: '3', p168: '9', p2: '0', n1: 1, n168: 1, card: 168 })
  })

  it('segundo lote soma casa a casa sobre a linha que existe', async () => {
    const s = await cena(c)
    await aplicar(c, [dia(s.videos[0]!, [parcela('lancamento', [casa(0, { v: 1 }), casa(10, { v: 2 })])])])
    await aplicar(c, [dia(s.videos[1]!, [parcela('lancamento', [casa(10, { v: 5 }), casa(167, { v: 8 })])])])
    const v = (await mapas(c, s.site))[0]!.views_sum as string[]
    expect([v[0], v[10], v[167], v[1]]).toEqual(['1', '7', '8', '0'])
  })

  it.each([
    ['par repetido', (v: string) => [dia(v), dia(v)]],
    ['i = 168', (v: string) => [dia(v, [parcela('lancamento', [casa(168)])])]],
    ['i negativo', (v: string) => [dia(v, [parcela('lancamento', [casa(-1)])])]],
    ['i não inteiro', (v: string) => [dia(v, [parcela('lancamento', [casa(1.5)])])]],
    ['i repetido na parcela', (v: string) => [dia(v, [parcela('lancamento', [casa(4), casa(4)])])]],
    ['n = 2', (v: string) => [dia(v, [parcela('lancamento', [casa(4, { n: 2 })])])]],
    ['fases = 32', (v: string) => [dia(v, [], { fases: 32 })]],
    ['fase de parcela inválida', (v: string) => [dia(v, [{ ...parcela('lancamento', []), phase: 'outra' }], { fases: 0 })]],
    ['fase de parcela repetida', (v: string) => [dia(v, [parcela('lancamento', [casa(1)]), parcela('lancamento', [casa(2)])])]],
    ['bit 2 sem parcela depois', (v: string) => [dia(v, [parcela('lancamento', [casa(1)])], { fases: 3 })]],
    ['parcela sem o bit', (v: string) => [dia(v, [parcela('lancamento', [casa(1)])], { fases: 0 })]],
    ['campo ausente na parcela', (v: string) => [dia(v, [{ ...parcela('lancamento', [casa(1)]), long_views: undefined }])]],
    ['casa sem v', (v: string) => [dia(v, [parcela('lancamento', [{ ...casa(1), v: undefined } as unknown as Casa])])]],
    ['intervals_clean diferente das casas', (v: string) => [dia(v, undefined, { intervals_clean: 9 })]],
    ['intervals_long diferente das parcelas', (v: string) => [dia(v, undefined, { intervals_long: 7 })]],
  ])('recusa %s sem gravar nada, nem o par bom do mesmo lote', async (_nome, ruim) => {
    const s = await cena(c)
    expect(await recusa(c, [dia(s.videos[1]!), ...ruim(s.videos[0]!)])).toBe('lote_invalido')
    expect(await registro(c, s.site)).toEqual([])
    expect(await mapas(c, s.site)).toEqual([])
  })

  it('congelado e vídeo inexistente ficam de fora e o resto entra', async () => {
    const s = await cena(c)
    await c.query('update public.competitor_videos set archive_frozen_at = now() where id = $1', [s.videos[0]])
    const r = await aplicar(c, [dia(s.videos[0]!), dia(s.videos[1]!), dia('00000000-0000-4000-8000-000000000000')])
    expect(r).toEqual({ somados: 1, repetidos: 0, ausentes: 1, congelados: 1 })
    expect((await registro(c, s.site)).map(x => x.video_id)).toEqual([s.videos[1]])
    expect((await mapas(c, s.site))[0]).toMatchObject({ videos: 1 })
  })

  it('canal pausado ganha registro e mapa', async () => {
    const s = await cena(c, 1)
    await c.query('update public.competitor_channels set collection_paused_at = now() where id = $1', [s.canal])
    expect(await aplicar(c, [dia(s.videos[0]!)])).toMatchObject({ somados: 1 })
    expect(await registro(c, s.site)).toHaveLength(1)
    expect(await mapas(c, s.site)).toHaveLength(1)
  })

  it('par sem parcela grava só o registro (bit 8)', async () => {
    const s = await cena(c, 1)
    expect(await aplicar(c, [dia(s.videos[0]!, [], { fases: 8 })])).toMatchObject({ somados: 1 })
    expect(await registro(c, s.site)).toEqual([{ video_id: s.videos[0], day: DIA, fases: 8, intervals_clean: 0, intervals_long: 0 }])
    expect(await mapas(c, s.site)).toEqual([])
  })

  it('o bit 4 do payload é ignorado num vídeo longo; no short o banco o põe', async () => {
    const longo = await cena(c, 1)
    await aplicar(c, [dia(longo.videos[0]!, [parcela('lancamento', [casa(1)])], { fases: 5 })])
    expect((await registro(c, longo.site))[0]!.fases).toBe(1)
    const curto = await cena(c, 1, true)
    await aplicar(c, [dia(curto.videos[0]!)])
    expect((await registro(c, curto.site))[0]!.fases).toBe(5)
    expect((await mapas(c, curto.site))[0]).toMatchObject({ format: 'short' })
  })

  it('rule_version diferente na linha que seria tocada recusa com versao_misturada', async () => {
    const s = await cena(c)
    await aplicar(c, [dia(s.videos[0]!)])
    await c.query('update public.competitor_channel_hour_map set rule_version = 2 where site_id = $1', [s.site])
    expect(await recusa(c, [dia(s.videos[1]!)])).toBe('versao_misturada')
    expect(await registro(c, s.site)).toHaveLength(1)
  })

  it('o mesmo vídeo em dois lotes conta 1 em videos, por fase', async () => {
    const s = await cena(c, 1)
    const v = s.videos[0]!
    await aplicar(c, [dia(v)])
    await aplicar(c, [dia(v, [parcela('lancamento', [casa(30)])], { day: '2026-10-14' })])
    await aplicar(c, [dia(v, [parcela('depois', [casa(60)])], { day: '2026-10-16' })])
    expect((await mapas(c, s.site)).map(m => [m.phase, m.videos])).toEqual([['depois', 1], ['lancamento', 1]])
  })

  it('dois dias do mesmo vídeo no mesmo lote contam 1; em meses diferentes, 1 em cada', async () => {
    const s = await cena(c, 1)
    const v = s.videos[0]!
    await aplicar(c, [dia(v), dia(v, undefined, { day: '2026-10-14' }), dia(v, undefined, { day: '2026-11-01' })])
    const r = await c.query('select month::text as month, videos from public.competitor_channel_hour_map where site_id = $1 order by month', [s.site])
    expect(r.rows).toEqual([{ month: MES, videos: 1 }, { month: '2026-11-01', videos: 1 }])
  })

  it('is_short trocado entre lotes não altera a linha antiga e conta na nova', async () => {
    const s = await cena(c, 1)
    const v = s.videos[0]!
    await aplicar(c, [dia(v)])
    const antiga = semRelogio(await mapas(c, s.site))[0]
    await c.query('update public.competitor_videos set is_short = true where id = $1', [v])
    await aplicar(c, [dia(v, undefined, { day: '2026-10-14' })])
    const depois = semRelogio(await mapas(c, s.site))
    expect(depois.find(m => m.format === 'longo')).toEqual(antiga)
    expect(depois.find(m => m.format === 'short')).toMatchObject({ videos: 1 })
  })

  it('vídeo apagado não baixa videos', async () => {
    const s = await cena(c)
    await aplicar(c, s.videos.map(v => dia(v)))
    await c.query('delete from public.competitor_videos where id = $1', [s.videos[0]])
    expect((await mapas(c, s.site))[0]).toMatchObject({ videos: 2 })
  })

  it('anon e authenticated sem execute; service_role com; security invoker e search_path vazio', async () => {
    const r = (await c.query(`select has_function_privilege('anon', $1, 'execute') as anon, has_function_privilege('authenticated', $1, 'execute') as auth,
      has_function_privilege('service_role', $1, 'execute') as service, p.prosecdef, p.proconfig from pg_proc p where p.oid = $1::regprocedure`, [ASSINATURA])).rows[0]
    expect(r).toEqual({ anon: false, auth: false, service: true, prosecdef: false, proconfig: ['search_path=""'] })
  })

  it('service_role consegue aplicar (grants das tabelas bastam a uma função invoker)', async () => {
    const s = await cena(c, 1)
    await c.query('set local role service_role')
    expect(await aplicar(c, [dia(s.videos[0]!)])).toMatchObject({ somados: 1 })
  })

  it('a migration aplica duas vezes', async () => {
    const nome = readdirSync(DIR).find(n => n.endsWith('_soma_da_hora_fases_aplicar.sql'))!
    const sql = readFileSync(path.join(DIR, nome), 'utf8')
    await c.query(sql)
    await c.query(sql)
  })

  it('explain analyze com 500 dias fica abaixo de 2,5 s', async () => {
    const s = await cena(c, 500)
    const casas = Array.from({ length: 24 }, (_, h) => casa(48 + h, { l: 1, sl: 0.04, sc: 0.04 }))
    const lote = s.videos.map(v => dia(v, [parcela('lancamento', casas)]))
    const r = await c.query('explain (analyze, format json) select public.competitor_hour_fold_aplicar($1::jsonb)', [JSON.stringify(lote)])
    expect(r.rows[0]['QUERY PLAN'][0]['Execution Time']).toBeLessThan(2500)
    expect(await registro(c, s.site)).toHaveLength(500)
  }, 60_000)
})

describe.skipIf(skipIfNoLocalDb())('soma da hora: duas conexões com o mesmo lote', () => {
  let a: Client
  let b: Client
  let s: Cena
  beforeAll(async () => {
    a = new Client({ connectionString: dbUrlDoTeste() }); b = new Client({ connectionString: dbUrlDoTeste() })
    await a.connect(); await b.connect()
    s = await cena(a)
  })
  afterAll(async () => {
    try {
      await a.query('rollback'); await b.query('rollback')
      if (s) {
        await apagarSites(a, 'id = $1', [s.site])
        await a.query('delete from public.organizations where id = $1', [s.org])
      }
    } finally {
      await a.end(); await b.end()
    }
  })

  it('não dobra: a segunda espera a primeira e só conta repetidos', async () => {
    const lote = s.videos.map(v => dia(v))
    await a.query('begin')
    expect(await aplicar(a, lote)).toMatchObject({ somados: 2 })
    let acabou = false
    const segunda = aplicar(b, lote).finally(() => { acabou = true })
    await new Promise(r => setTimeout(r, 300))
    expect(acabou).toBe(false)
    await a.query('commit')
    expect(await segunda).toMatchObject({ somados: 0, repetidos: 2 })
    const m = (await mapas(a, s.site))[0]!
    expect([(m.views_sum as string[])[0], (m.n_intervals as number[])[0], m.videos]).toEqual(['20', 2, 2])
  })

  it('a trava: outro dia do mesmo vídeo em paralelo não conta videos duas vezes', async () => {
    const v = s.videos[0]!
    const antes = (await mapas(a, s.site)).length
    await a.query('begin')
    await aplicar(a, [dia(v, undefined, { day: '2026-11-10' })])
    const segunda = aplicar(b, [dia(v, undefined, { day: '2026-11-11' })])
    await new Promise(r => setTimeout(r, 300))
    await a.query('commit')
    expect(await segunda).toMatchObject({ somados: 1 })
    const m = await mapas(a, s.site)
    expect(m).toHaveLength(antes + 1)
    expect(m.at(-1)).toMatchObject({ videos: 1 })
  })
})
