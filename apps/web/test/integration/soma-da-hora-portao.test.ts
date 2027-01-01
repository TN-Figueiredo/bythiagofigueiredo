// @vitest-environment node
/**
 * Soma da hora (E15, parte 2), T4b: o portão e a conta, com a tarefa `soma_do_mapa` contra Postgres de verdade.
 * O esperado sai de SQL sobre o bruto semeado, nunca das funções testadas.
 * Banco: SÓ o `bythiago_int` (ou a CI). Rodar com:
 *   HAS_LOCAL_DB=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421 SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54422/postgres \
 *   npx vitest run test/integration/soma-da-hora-portao.test.ts --no-file-parallelism
 * Cada teste é uma transação que esvazia a leitura horária e desfaz no fim.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { Client } from 'pg'
import type { SupabaseClient } from '@supabase/supabase-js'
import { somaDoMapa } from '@/lib/youtube/agenda/tarefas/soma-do-mapa'
import { parcelasDoDia, type ItemDoLote } from '@/lib/youtube/horaria/soma'
import { skipIfNoLocalDb, dbUrlDoTeste } from '../helpers/db-skip'
import { pgSupabase } from '../helpers/pg-supabase'

const HORA = 3_600_000
/** Instante de uma hora cheia de São Paulo (dia de outubro de 2026: passado há mais de 30 dias). */
const sp = (dia: string, hora: number): Date => new Date(`2026-10-${dia}T${String(hora).padStart(2, '0')}:00:00-03:00`)
const mais = (d: Date, horas: number): Date => new Date(d.getTime() + horas * HORA)

interface Cena { site: string; canal: string; slug: string; n: number }
async function cena(c: Client): Promise<Cena> {
  const slug = 'portao-' + Math.random().toString(36).slice(2, 10)
  const org = (await c.query(`insert into public.organizations (name, slug, parent_org_id) values ($1, $1, (select id from public.organizations order by created_at limit 1)) returning id`, [slug])).rows[0].id as string
  const site = (await c.query(`insert into public.sites (org_id, name, slug, primary_domain) values ($1, $2, $2, $3) returning id`, [org, slug, slug + '.invalid'])).rows[0].id as string
  const canal = (await c.query(`insert into public.competitor_channels (site_id, channel_id, channel_name, video_limit) values ($1, $2, $2, 50) returning id`, [site, 'UC' + slug])).rows[0].id as string
  return { site, canal, slug, n: 0 }
}

async function video(c: Client, s: Cena, publicado: Date): Promise<string> {
  return (await c.query(`insert into public.competitor_videos (competitor_channel_id, video_id, title, published_at, is_short)
    values ($1, $2, 'v', $3, false) returning id`, [s.canal, `${s.slug}-${++s.n}`, publicado])).rows[0].id as string
}

/** Uma leitura 2 min depois da hora cheia `quando`. Curtida e comentário andam diferente das views (para a conta não confundir). */
async function ler(c: Client, s: Cena, v: string, quando: Date, views: number): Promise<void> {
  await c.query(`insert into public.competitor_video_hourly (video_id, hour_slot, taken_at, site_id, views, likes, comments)
    values ($1, $2, $3, $4, $5, $6, $7)`, [v, quando, mais(quando, 2 / 60), s.site, views, Math.floor(views / 3), Math.floor(views / 11)])
}

/** O cliente de teste não tem `abortSignal`, que a soma chama em toda ida. */
function cliente(c: Client): SupabaseClient {
  const sb = pgSupabase(c)
  return {
    rpc: (nome: string, args: Record<string, unknown>) => {
      const p = sb.rpc(nome, args)
      const ida = { then: p.then.bind(p), abortSignal: () => ida }
      return ida
    },
  } as unknown as SupabaseClient
}

const somar = (c: Client) => somaDoMapa.rodar({ t0: Date.now(), agora: () => Date.now(), sb: cliente(c), apiKey: '', linhas: null })

/** O portão com a condição 8 sozinha: `dia_nao_somado` é a única recusa possível. */
async function portao(c: Client, s: Cena): Promise<unknown> {
  const particoes = (await c.query(`select distinct tableoid::regclass::text as p from public.competitor_video_hourly where site_id = $1`, [s.site])).rows
  expect(particoes).toHaveLength(1)
  return (await c.query(`select public.obs_archive_gate($1, 'horaria', 'competitor_video_hourly', '2026-10-01', null, 'clique', $2::regclass, array[8], true) as f`,
    [s.site, particoes[0].p])).rows[0].f
}

/** As casas do canal calculadas do bruto, sem passar pela regra do código. */
const casasDoBruto = async (c: Client, s: Cena) => (await c.query(`
  with r as (
    select h.taken_at as ini, lead(h.taken_at) over w as fim, lead(h.views) over w - h.views as dv,
           greatest(v.published_at, v.live_actual_start_at) as base
      from public.competitor_video_hourly h join public.competitor_videos v on v.id = h.video_id
     where v.competitor_channel_id = $1 window w as (partition by h.video_id order by h.taken_at)
  )
  select (extract(dow from ini at time zone 'America/Sao_Paulo') * 24 + extract(hour from ini at time zone 'America/Sao_Paulo'))::int as i,
         coalesce(sum(dv) filter (where dv >= 0), 0)::int as v, count(*)::int as n
    from r
   where fim is not null and ini - date_trunc('hour', ini) <= interval '5 minutes'
     and fim - ini between interval '50 minutes' and interval '70 minutes'
     and ini >= base and ini <= base + interval '14 days'
   group by 1 order by 1`, [s.canal])).rows as { i: number; v: number; n: number }[]

const casasDoMapa = async (c: Client, s: Cena) => (await c.query(`
  select (u.o - 1)::int as i, sum(u.v)::int as v, sum(u.n)::int as n
    from public.competitor_channel_hour_map m, unnest(m.views_sum, m.n_intervals) with ordinality as u(v, n, o)
   where m.competitor_channel_id = $1
   group by 1 having sum(u.n) > 0 order by 1`, [s.canal])).rows as { i: number; v: number; n: number }[]

/** Conservação (3.2 do plano), no canal do teste. `trocar` compara a curtida do bruto com o comentário do mapa. */
const conservacao = async (c: Client, s: Cena, trocar = false) => (await c.query(`
  with r as (
    select h.video_id, h.taken_at, (h.hour_slot at time zone 'America/Sao_Paulo')::date as d,
           lead(h.views) over w - h.views as dv, lead(h.${trocar ? 'comments' : 'likes'}) over w - h.${trocar ? 'comments' : 'likes'} as dl,
           lead(h.${trocar ? 'likes' : 'comments'}) over w - h.${trocar ? 'likes' : 'comments'} as dc
      from public.competitor_video_hourly h window w as (partition by h.video_id order by h.taken_at)
  ), bruto as (
    select v.competitor_channel_id as canal, case when (l.fases & 4) <> 0 then 'short' else 'longo' end as formato,
           coalesce(sum(r.dv), 0) as v, coalesce(sum(r.dl), 0) as l, coalesce(sum(r.dc), 0) as c
      from r join public.competitor_hour_fold_log l on l.video_id = r.video_id and l.day = r.d and (l.fases & 16) = 0
      join public.competitor_videos v on v.id = r.video_id
     where v.competitor_channel_id = $1 and date_trunc('month', r.d)::date = date '2026-10-01'
       and r.dv is not null
       and r.taken_at >= greatest(v.published_at, v.live_actual_start_at)
       and r.taken_at <= greatest(v.published_at, v.live_actual_start_at) + interval '14 days'
     group by 1, 2
  ), mapa as (
    select m.competitor_channel_id as canal, m.format as formato,
           sum((select sum(x) from unnest(m.views_sum) x) + m.long_views + m.neg_views_sum) as v,
           sum((select sum(x) from unnest(m.likes_sum) x) + m.long_likes + m.neg_likes_sum) as l,
           sum((select sum(x) from unnest(m.comments_sum) x) + m.long_comments + m.neg_comments_sum) as c
      from public.competitor_channel_hour_map m where m.competitor_channel_id = $1 and m.month = date '2026-10-01' group by 1, 2
  )
  select formato, b.v::int as bruto_v, m.v::int as mapa_v
    from bruto b full join mapa m using (canal, formato)
   where (coalesce(b.v,0), coalesce(b.l,0), coalesce(b.c,0)) is distinct from (coalesce(m.v,0), coalesce(m.l,0), coalesce(m.c,0))
   order by 1`, [s.canal])).rows

/** Mapa contra registro (3.2b do plano), no canal do teste. */
const contraRegistro = async (c: Client, s: Cena) => (await c.query(`
  with reg as (
    select v.competitor_channel_id as canal, case when (l.fases & 4) <> 0 then 'short' else 'longo' end as formato,
           sum(l.intervals_clean + l.intervals_long) as n
      from public.competitor_hour_fold_log l join public.competitor_videos v on v.id = l.video_id
     where v.competitor_channel_id = $1 and date_trunc('month', l.day)::date = date '2026-10-01' group by 1, 2
  ), mapa as (
    select m.competitor_channel_id as canal, m.format as formato,
           sum((select sum(x) from unnest(m.n_intervals) x) + m.long_intervals) as n
      from public.competitor_channel_hour_map m where m.competitor_channel_id = $1 and m.month = date '2026-10-01' group by 1, 2
  )
  select formato, r.n::int as registro_n, m.n::int as mapa_n
    from reg r full join mapa m using (canal, formato)
   where coalesce(r.n, 0) is distinct from coalesce(m.n, 0) order by 1`, [s.canal])).rows

const registro = async (c: Client, s: Cena) => (await c.query(
  `select video_id, day::text as day, intervals_clean, intervals_long, fases from public.competitor_hour_fold_log where site_id = $1 order by 1, 2`, [s.site])).rows
const mapa = async (c: Client, s: Cena) => (await c.query(
  `select * from public.competitor_channel_hour_map where competitor_channel_id = $1 order by month, format, phase`, [s.canal])).rows

/** Funções do banco que apagam o registro ou o bruto por comando. SQL montado em texto não aparece aqui. */
const apagadoras = async (c: Client) => (await c.query(
  `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'obs_part')
      and p.prosrc ~* '(delete\\s+from|truncate(\\s+table)?)\\s+(only\\s+)?(public\\.)?competitor_(hour_fold_log|video_hourly)\\M'`)).rows.map(r => (r as { proname: string }).proname)

/** Dois vídeos do mesmo canal e formato: um em lançamento e um em "depois", com buraco, queda e virada de dia. */
async function semear(c: Client, s: Cena): Promise<{ novo: string; velho: string }> {
  const novo = await video(c, s, sp('05', 0))
  const velho = await video(c, s, sp('01', 0))
  for (const [q, n] of [[sp('05', 10), 100], [sp('05', 11), 400], [sp('05', 12), 450], [sp('05', 13), 1000], [sp('05', 14), 1007],
    [sp('05', 17), 2000], [sp('05', 18), 1900], [sp('05', 23), 2500], [sp('06', 0), 2540], [sp('06', 9), 3000], [sp('06', 10), 3013]] as const) {
    await ler(c, s, novo, q, n)
  }
  for (const [q, n] of [[sp('05', 10), 5000], [sp('05', 11), 5031], [sp('12', 11), 9000], [sp('12', 12), 9077]] as const) {
    await ler(c, s, velho, q, n)
  }
  return { novo, velho }
}

describe.skipIf(skipIfNoLocalDb())('soma da hora: o portão e a conta', () => {
  let c: Client

  beforeAll(async () => { c = new Client({ connectionString: dbUrlDoTeste() }); await c.connect() })
  afterAll(async () => { await c.end() })
  beforeEach(async () => {
    await c.query('begin')
    await c.query('delete from public.competitor_video_hourly')
    await c.query(`select obs_part.criar_particao('public.competitor_video_hourly'::regclass, '2026-10-01'::date)`)
  })
  afterEach(async () => { await c.query('rollback') })

  it('par sem soma recusa dia_nao_somado; depois da tarefa libera, e as casas são as do bruto', async () => {
    const s = await cena(c)
    await semear(c, s)
    expect(await portao(c, s)).toEqual([{ codigo: 'dia_nao_somado', pares: 4 }])

    expect(await somar(c)).toMatchObject({ estado: 'ok', feitas: 4, deixadas: 0 })

    expect(await portao(c, s)).toEqual([])
    const esperado = await casasDoBruto(c, s)
    // 05/10/2026 é segunda (24 + 10): os dois vídeos caem na mesma casa
    expect(esperado[0]).toEqual({ i: 34, v: 331, n: 2 })
    expect(esperado).toHaveLength(7)
    expect(await casasDoMapa(c, s)).toEqual(esperado)
  })

  it('dia só com leitura longa também libera o mês', async () => {
    const s = await cena(c)
    const v = await video(c, s, sp('05', 0))
    await ler(c, s, v, sp('08', 10), 100)
    await ler(c, s, v, sp('08', 15), 900)
    expect(await portao(c, s)).toEqual([{ codigo: 'dia_nao_somado', pares: 1 }])
    expect(await somar(c)).toMatchObject({ estado: 'ok', feitas: 1 })
    expect(await registro(c, s)).toMatchObject([{ day: '2026-10-08', intervals_clean: 0, intervals_long: 1 }])
    expect(await portao(c, s)).toEqual([])
  })

  it('o registro não sai antes do bruto (item 248): rodar de novo não muda nada e toda leitura segue registrada', async () => {
    const s = await cena(c)
    await semear(c, s)
    await somar(c)
    const antes = { registro: await registro(c, s), mapa: await mapa(c, s) }
    expect(antes.registro).toHaveLength(4)

    expect(await somar(c)).toMatchObject({ estado: 'ok', feitas: 0, deixadas: 0 })

    expect({ registro: await registro(c, s), mapa: await mapa(c, s) }).toEqual(antes)
    const semRegistro = await c.query(`select count(*)::int as n from public.competitor_video_hourly h where h.site_id = $1 and not exists (
      select 1 from public.competitor_hour_fold_log l where l.video_id = h.video_id and l.day = (h.hour_slot at time zone 'America/Sao_Paulo')::date)`, [s.site])
    expect(semRegistro.rows[0].n).toBe(0)

    expect(await apagadoras(c)).toEqual([])
    // a busca acha uma função que apaga: a lista vazia acima não é de expressão que nunca casa
    await c.query(`create function public.apaga_registro_do_teste() returns void language sql as 'delete from public.competitor_hour_fold_log where false'`)
    expect(await apagadoras(c)).toEqual(['apaga_registro_do_teste'])
  })

  it('a conservação dá zero linhas, e dá linha quando se troca curtida por comentário', async () => {
    const s = await cena(c)
    await semear(c, s)
    await somar(c)
    expect(await conservacao(c, s)).toEqual([])
    expect(await contraRegistro(c, s)).toEqual([])
    expect(await conservacao(c, s, true)).toHaveLength(1)
  })

  it('par de uma leitura é somado sem a seguinte; quando ela chega, a conservação acusa', async () => {
    const s = await cena(c)
    const v = await video(c, s, sp('09', 0))
    await ler(c, s, v, sp('10', 12), 100)
    expect(await somar(c)).toMatchObject({ estado: 'ok', feitas: 1, detalhe: { sem_proxima: 1 } })
    expect(await conservacao(c, s)).toEqual([])
    await ler(c, s, v, sp('11', 9), 700)
    expect(await conservacao(c, s)).toEqual([{ formato: 'longo', bruto_v: 600, mapa_v: null }])
  })

  it('vídeo apagado escondido por leitura atrasada: a 3.2 mostra bruto maior e a 3.2b mostra o mapa sobrando', async () => {
    const s = await cena(c)
    const apagado = await video(c, s, sp('05', 0))
    const fica = await video(c, s, sp('05', 0))
    await ler(c, s, apagado, sp('05', 10), 100)
    await ler(c, s, apagado, sp('05', 11), 200)
    await ler(c, s, fica, sp('05', 10), 100)
    await ler(c, s, fica, sp('05', 11), 150)
    await somar(c)
    expect(await conservacao(c, s)).toEqual([])

    await c.query('delete from public.competitor_videos where id = $1', [apagado])
    await ler(c, s, fica, sp('06', 9), 1000)

    expect(await conservacao(c, s)).toEqual([{ formato: 'longo', bruto_v: 900, mapa_v: 150 }])
    expect(await contraRegistro(c, s)).toEqual([{ formato: 'longo', registro_n: 1, mapa_n: 2 }])
  })

  it('aplicar com 500 pares leva menos de 2,5 s', async () => {
    const s = await cena(c)
    await c.query(`insert into public.competitor_videos (competitor_channel_id, video_id, title, published_at, is_short)
      select $1, $2 || '-' || g, 'v', $3, false from generate_series(1, 50) g`, [s.canal, s.slug, sp('05', 0)])
    // 50 vídeos x 10 dias x 24 horas
    await c.query(`insert into public.competitor_video_hourly (video_id, hour_slot, taken_at, site_id, views, likes, comments)
      select v.id, t, t + interval '2 minutes', $1, extract(epoch from t - v.published_at)::bigint / 36, 40, 7
        from public.competitor_videos v, generate_series($3::timestamptz, $4::timestamptz, interval '1 hour') t
       where v.competitor_channel_id = $2`, [s.site, s.canal, sp('05', 0), sp('14', 23)])
    const lote = (await c.query('select public.competitor_hour_fold_lote(500, null, $1::jsonb) as r', ['[]'])).rows[0].r as { dias: ItemDoLote[] }
    expect(lote.dias).toHaveLength(500)
    const payload = JSON.stringify(lote.dias.map(item => {
      const { video_id, day, intervals_clean, intervals_long, fases, parcelas } = parcelasDoDia(item)
      return { video_id, day, intervals_clean, intervals_long, fases, parcelas }
    }))

    const t0 = performance.now()
    const r = (await c.query('select public.competitor_hour_fold_aplicar($1::jsonb) as r', [payload])).rows[0].r
    const ms = Math.round(performance.now() - t0)
    console.log(`soma da hora: aplicar com 500 pares levou ${ms} ms`)

    expect(r).toMatchObject({ somados: 500, repetidos: 0 })
    expect(ms).toBeLessThan(2500)
  }, 60_000)
})
