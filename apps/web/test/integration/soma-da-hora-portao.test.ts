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
})
