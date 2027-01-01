// @vitest-environment node
/**
 * Soma da hora (E15, parte 2), T1b: `competitor_hour_fold_lote`, contra Postgres de verdade.
 * Banco: SÓ o `bythiago_int`. Rodar com:
 *   HAS_LOCAL_DB=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421 SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54422/postgres \
 *   npx vitest run test/integration/soma-da-hora-lote.test.ts --no-file-parallelism
 * Cada teste é uma transação que esvazia a leitura horária e desfaz no fim. A carga (aceite do plano) só com SOMA_CARGA=1.
 * O `now()` é o do banco: os dias são relativos a hoje em São Paulo (UTC-3 o ano todo).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { Client } from 'pg'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { skipIfNoLocalDb, dbUrlDoTeste } from '../helpers/db-skip'

const DIR = path.resolve(__dirname, '../../../../supabase/migrations')
const ASSINATURA = 'public.competitor_hour_fold_lote(integer, date, jsonb)'

interface Leitura { taken_at: string; views: number; likes: number | null; comments: number | null }
interface Item {
  video_id: string; day: string; is_short: boolean | null; published_at: string | null; base_em: string | null
  leituras: Leitura[]; proxima: Leitura | null; sem_proxima: boolean
}
interface Lote {
  mes: string | null; pendentes: number; continuar_de: string | null; pares_de_ontem: number
  vistos: { mes: string; aguardando: number; congelados: number }[]; dias: Item[]
}
interface Par { video_id: string; day: string }

const lote = async (c: Client, limite = 500, desde: string | null = null, pular: Par[] = []): Promise<Lote> =>
  (await c.query('select public.competitor_hour_fold_lote($1, $2::date, $3::jsonb) as r', [limite, desde, JSON.stringify(pular)])).rows[0].r as Lote

const HORA = 3_600_000
/** Instante de uma hora cheia de São Paulo. */
const sp = (dia: string, hora: number): Date => new Date(`${dia}T${String(hora).padStart(2, '0')}:00:00-03:00`)
const mais = (d: Date, horas: number): Date => new Date(d.getTime() + horas * HORA)
const pares = (r: Lote): string[] => r.dias.map(d => `${d.video_id}:${d.day}`)
const doVideo = (r: Lote, v: string): Item[] => r.dias.filter(d => d.video_id === v)
const soma = (r: Lote, campo: 'aguardando' | 'congelados'): number => r.vistos.reduce((s, x) => s + x[campo], 0)

async function hojeSP(c: Client): Promise<string> {
  return (await c.query(`select to_char((now() at time zone 'America/Sao_Paulo')::date, 'YYYY-MM-DD') as d`)).rows[0].d as string
}

async function particao(c: Client, mes: string): Promise<void> {
  await c.query(`select obs_part.criar_particao('public.competitor_video_hourly'::regclass, $1::date)`, [mes])
}

interface Cena { site: string; canal: string; slug: string; n: number }
async function cena(c: Client): Promise<Cena> {
  const slug = 'lote-' + Math.random().toString(36).slice(2, 10)
  const org = (await c.query(`insert into public.organizations (name, slug, parent_org_id) values ($1, $1, (select id from public.organizations order by created_at limit 1)) returning id`, [slug])).rows[0].id as string
  const site = (await c.query(`insert into public.sites (org_id, name, slug, primary_domain) values ($1, $2, $2, $3) returning id`, [org, slug, slug + '.invalid'])).rows[0].id as string
  const canal = (await c.query(`insert into public.competitor_channels (site_id, channel_id, channel_name, video_limit) values ($1, $2, $2, 50) returning id`, [site, 'UC' + slug])).rows[0].id as string
  return { site, canal, slug, n: 0 }
}

async function video(c: Client, s: Cena, publicado: Date | null, extra: { isShort?: boolean | null; ao_vivo?: Date } = {}): Promise<string> {
  return (await c.query(`insert into public.competitor_videos (competitor_channel_id, video_id, title, published_at, is_short, live_actual_start_at)
    values ($1, $2, 'v', $3, $4, $5) returning id`,
    [s.canal, `${s.slug}-${++s.n}`, publicado, extra.isShort === undefined ? false : extra.isShort, extra.ao_vivo ?? null])).rows[0].id as string
}

async function ler(c: Client, s: Cena, v: string, quando: Date, views = 10): Promise<void> {
  const mesSP = mais(quando, -3).toISOString().slice(0, 7) + '-01'
  await particao(c, mesSP)
  await c.query(`insert into public.competitor_video_hourly (video_id, hour_slot, taken_at, site_id, views, likes, comments)
    values ($1, $2, $3, $4, $5, null, 0)`, [v, quando, mais(quando, 5 / 60), s.site, views])
}

const registrar = (c: Client, s: Cena, v: string, dia: string) =>
  c.query(`insert into public.competitor_hour_fold_log (video_id, day, site_id, intervals_clean, intervals_long) values ($1, $2, $3, 0, 0)`, [v, dia, s.site])

describe.skipIf(skipIfNoLocalDb())('soma da hora: competitor_hour_fold_lote', () => {
  let c: Client
  let hoje: string
  /** Dia de São Paulo `n` dias atrás. */
  const dia = (n: number): string => new Date(Date.parse(`${hoje}T12:00:00Z`) - n * 24 * HORA).toISOString().slice(0, 10)

  beforeAll(async () => { c = new Client({ connectionString: dbUrlDoTeste() }); await c.connect() })
  afterAll(async () => { await c.end() })
  beforeEach(async () => {
    await c.query('begin')
    await c.query('delete from public.competitor_video_hourly')
    hoje = await hojeSP(c)
  })
  afterEach(async () => { await c.query('rollback') })

  it('sem leitura nenhuma: vazio e continuar_de nulo', async () => {
    expect(await lote(c)).toEqual({ mes: null, pendentes: 0, continuar_de: null, pares_de_ontem: 0, vistos: [], dias: [] })
  })

  it('30/11 21:00 SP é o dia 30/11, com as leituras do dia e a próxima', async () => {
    const s = await cena(c)
    const publicado = sp('2026-11-29', 12)
    const v = await video(c, s, publicado)
    await ler(c, s, v, sp('2026-11-30', 22), 20)
    await ler(c, s, v, sp('2026-11-30', 21), 15)
    await ler(c, s, v, sp('2026-12-01', 10), 30)
    await ler(c, s, v, sp('2026-12-01', 11), 40)
    const r = await lote(c, 1)
    expect(r).toMatchObject({ mes: '2026-11-01', continuar_de: '2026-11-01', pendentes: 1 })
    const d = r.dias[0]!
    expect(d).toMatchObject({ video_id: v, day: '2026-11-30', is_short: false, sem_proxima: false })
    expect(d.leituras.map(l => [l.views, l.likes, l.comments])).toEqual([[15, null, 0], [20, null, 0]])
    expect(d.proxima).toMatchObject({ views: 30 })
    expect(Date.parse(d.published_at!)).toBe(publicado.getTime())
    expect(Date.parse(d.base_em!)).toBe(publicado.getTime())
  })

  it('o dia de hoje não sai', async () => {
    const s = await cena(c)
    const v = await video(c, s, sp(dia(100), 12))
    await ler(c, s, v, sp(hoje, 0))
    const r = await lote(c)
    expect(r).toMatchObject({ pendentes: 0, continuar_de: null, dias: [] })
    expect([soma(r, 'aguardando'), soma(r, 'congelados')]).toEqual([0, 0])
  })

  it('com a coleta viva, proxima nula sai há 49 h do fechamento e não há 5 h', async () => {
    const s = await cena(c)
    const alvo = await video(c, s, sp(dia(5), 12))
    const outro = await video(c, s, sp(dia(100), 12))
    const fechamento = sp(dia(3), 3)
    await ler(c, s, alvo, sp(dia(4), 12))
    await ler(c, s, outro, mais(fechamento, 5))
    const cedo = await lote(c)
    expect(doVideo(cedo, alvo)).toEqual([])
    await ler(c, s, outro, mais(fechamento, 49))
    const [d] = doVideo(await lote(c), alvo)
    expect(d).toMatchObject({ day: dia(4), proxima: null, sem_proxima: true })
  })

  it('sem leitura de ninguém depois do fechamento: não sai há 49 h e sai há 31 dias', async () => {
    const s = await cena(c)
    const novo = await video(c, s, sp(dia(5), 12))
    await ler(c, s, novo, sp(dia(4), 12))
    const r = await lote(c)
    expect(r.dias).toEqual([])
    expect(soma(r, 'aguardando')).toBe(1)
    await c.query('delete from public.competitor_video_hourly')
    const antigo = await video(c, s, sp(dia(33), 12))
    await ler(c, s, antigo, sp(dia(32), 12))
    expect(pares(await lote(c))).toEqual([`${antigo}:${dia(32)}`])
  })

  it('live publicada há 20 dias e iniciada há pouco, sem proxima: aguarda antes das 48 h e sai depois com sem_proxima', async () => {
    const s = await cena(c)
    const inicio = sp(dia(4), 10)
    const live = await video(c, s, sp(dia(20), 12), { ao_vivo: inicio })
    const outro = await video(c, s, sp(dia(100), 12))
    const fechamento = sp(dia(3), 3)
    await ler(c, s, live, sp(dia(4), 12))
    await ler(c, s, outro, mais(fechamento, 5))
    expect(doVideo(await lote(c), live)).toEqual([])
    await ler(c, s, outro, mais(fechamento, 49))
    const [d] = doVideo(await lote(c), live)
    expect(d).toMatchObject({ sem_proxima: true, proxima: null })
    expect(Date.parse(d!.base_em!)).toBe(inicio.getTime())
  })

  it('live publicada há 5 dias e iniciada há 2 h tem base_em no início', async () => {
    const s = await cena(c)
    const inicio = new Date(Date.now() - 2 * HORA)
    const live = await video(c, s, sp(dia(5), 12), { ao_vivo: inicio })
    await ler(c, s, live, sp(dia(3), 12))
    await ler(c, s, live, sp(dia(2), 12))
    const d = doVideo(await lote(c), live).find(x => x.day === dia(3))!
    expect(Date.parse(d.base_em!)).toBe(inicio.getTime())
  })

  it('vídeo que fez 14 d no dia sai na hora; o que ainda não fez espera', async () => {
    const s = await cena(c)
    const fez = await video(c, s, sp(dia(16), 12))
    const naoFez = await video(c, s, sp(dia(15), 12))
    await ler(c, s, fez, sp(dia(2), 12))
    await ler(c, s, naoFez, sp(dia(2), 12))
    const r = await lote(c)
    expect(pares(r)).toEqual([`${fez}:${dia(2)}`])
    expect(r.dias[0]).toMatchObject({ proxima: null, sem_proxima: false })
    expect(soma(r, 'aguardando')).toBe(1)
  })

  it('is_short nulo não sai há 29 dias, sai há 31', async () => {
    const s = await cena(c)
    const v = await video(c, s, sp(dia(100), 12), { isShort: null })
    await ler(c, s, v, sp(dia(32), 12))
    await ler(c, s, v, sp(dia(30), 12))
    const r = await lote(c)
    expect(pares(r)).toEqual([`${v}:${dia(32)}`])
    expect(r.dias[0]!.is_short).toBeNull()
    const depois = await lote(c, 500, null, [{ video_id: v, day: dia(32) }])
    expect(depois.dias).toEqual([])
    expect(soma(depois, 'aguardando')).toBe(1)
  })

  it('p_limit corta dias e não pendentes; p_pular faz o próximo par sair', async () => {
    const s = await cena(c)
    const videos = [await video(c, s, sp('2026-01-01', 12)), await video(c, s, sp('2026-01-01', 12))].sort()
    for (const v of videos) await ler(c, s, v, sp('2026-11-10', 12))
    const um = await lote(c, 1)
    expect(um.pendentes).toBe(2)
    expect(pares(um)).toEqual([`${videos[0]}:2026-11-10`])
    const dois = await lote(c, 1, null, [{ video_id: videos[0]!, day: '2026-11-10' }])
    expect(dois.pendentes).toBe(1)
    expect(pares(dois)).toEqual([`${videos[1]}:2026-11-10`])
  })

  it('o dia fecha às 03:00 de São Paulo do dia seguinte', async () => {
    const s = await cena(c)
    const v = await video(c, s, sp('2026-01-01', 12))
    await ler(c, s, v, sp('2026-11-10', 12))
    const def = (await c.query('select pg_get_functiondef($1::regprocedure) as d', [ASSINATURA])).rows[0].d as string
    const as = async (hora: string) => {
      const nova = def.replace('v_agora timestamptz := now()', `v_agora timestamptz := '2026-11-11T${hora}-03:00'::timestamptz`)
      expect(nova).not.toBe(def)
      await c.query(nova)
      return pares(await lote(c))
    }
    expect(await as('02:59:59')).toEqual([])
    expect(await as('03:00:00')).toEqual([`${v}:2026-11-10`])
  })

  it('dentro do mês, o dia mais antigo sai primeiro, seja qual for o vídeo', async () => {
    const s = await cena(c)
    const [menor, maior] = [await video(c, s, sp('2026-01-01', 12)), await video(c, s, sp('2026-01-01', 12))].sort() as [string, string]
    await ler(c, s, menor, sp('2026-11-11', 12))
    await ler(c, s, maior, sp('2026-11-10', 12))
    expect(pares(await lote(c, 1))).toEqual([`${maior}:2026-11-10`])
  })

  it('mês cujo único par está em p_pular responde o do mês seguinte', async () => {
    const s = await cena(c)
    const v = await video(c, s, sp('2026-01-01', 12))
    await ler(c, s, v, sp('2026-10-20', 12))
    await ler(c, s, v, sp('2026-11-20', 12))
    const r = await lote(c, 500, null, [{ video_id: v, day: '2026-10-20' }])
    expect(r).toMatchObject({ mes: '2026-11-01', pendentes: 1, continuar_de: '2026-11-01' })
    expect(r.vistos.map(x => x.mes)).toEqual(['2026-10-01', '2026-11-01'])
    expect(pares(r)).toEqual([`${v}:2026-11-20`])
  })

  it('mês somado é pulado', async () => {
    const s = await cena(c)
    const v = await video(c, s, sp('2026-01-01', 12))
    await ler(c, s, v, sp('2026-10-20', 12))
    await ler(c, s, v, sp('2026-11-20', 12))
    await registrar(c, s, v, '2026-10-20')
    const r = await lote(c)
    expect(r.mes).toBe('2026-11-01')
    expect(r.vistos[0]).toEqual({ mes: '2026-10-01', aguardando: 0, congelados: 0 })
    expect(pares(r)).toEqual([`${v}:2026-11-20`])
  })

  it('registrado o dia de ontem, pares_de_ontem não muda', async () => {
    const s = await cena(c)
    const a = await video(c, s, sp(dia(100), 12))
    const b = await video(c, s, sp(dia(100), 12))
    await ler(c, s, a, sp(dia(1), 10))
    await ler(c, s, a, sp(dia(1), 11))
    await ler(c, s, b, sp(dia(1), 10))
    expect((await lote(c)).pares_de_ontem).toBe(2)
    await registrar(c, s, a, dia(1))
    await registrar(c, s, b, dia(1))
    const r = await lote(c)
    expect(r).toMatchObject({ pendentes: 0, pares_de_ontem: 2 })
  })

  it('corte por tempo devolve continuar_de, e a chamada seguinte segue dali', async () => {
    const s = await cena(c)
    const v = await video(c, s, sp('2026-01-01', 12))
    await ler(c, s, v, sp('2026-10-20', 12))
    await ler(c, s, v, sp('2026-11-20', 12))
    await registrar(c, s, v, '2026-10-20')
    // o limite de 1,5 s vira zero só nesta transação
    const def = (await c.query('select pg_get_functiondef($1::regprocedure) as d', [ASSINATURA])).rows[0].d as string
    const nova = def.replace("interval '1500 milliseconds'", "interval '0'")
    expect(nova).not.toBe(def)
    await c.query(nova)
    const r = await lote(c)
    expect(r).toMatchObject({ mes: '2026-10-01', pendentes: 0, continuar_de: '2026-11-01', dias: [] })
    expect(pares(await lote(c, 500, r.continuar_de))).toEqual([`${v}:2026-11-20`])
  })

  it('congelados ficam fora do limite e dos pendentes', async () => {
    const s = await cena(c)
    const videos = []
    for (let i = 0; i < 3; i++) videos.push(await video(c, s, sp('2026-01-01', 12)))
    for (const v of videos) await ler(c, s, v, sp('2026-11-10', 12))
    await c.query('update public.competitor_videos set archive_frozen_at = now() where id = any($1::uuid[])', [videos.slice(0, 2)])
    const r = await lote(c, 1)
    expect(r.pendentes).toBe(1)
    expect(pares(r)).toEqual([`${videos[2]}:2026-11-10`])
    expect(r.vistos[0]).toEqual({ mes: '2026-11-01', aguardando: 0, congelados: 2 })
  })

  it('anon e authenticated sem execute; service_role com; stable, security invoker e search_path vazio', async () => {
    const r = (await c.query(`select has_function_privilege('anon', $1, 'execute') as anon, has_function_privilege('authenticated', $1, 'execute') as auth,
      has_function_privilege('service_role', $1, 'execute') as service, p.prosecdef, p.provolatile, p.proconfig from pg_proc p where p.oid = $1::regprocedure`, [ASSINATURA])).rows[0]
    expect(r).toEqual({ anon: false, auth: false, service: true, prosecdef: false, provolatile: 's', proconfig: ['search_path=""'] })
  })

  it('service_role consegue chamar (grants das tabelas bastam a uma função invoker)', async () => {
    const s = await cena(c)
    const v = await video(c, s, sp('2026-01-01', 12))
    await ler(c, s, v, sp('2026-11-10', 12))
    await c.query('set local role service_role')
    expect(pares(await lote(c))).toEqual([`${v}:2026-11-10`])
  })

  it('a migration aplica duas vezes', async () => {
    const nome = readdirSync(DIR).find(n => n.endsWith('_soma_da_hora_lote.sql'))!
    const sql = readFileSync(path.join(DIR, nome), 'utf8')
    await c.query(sql)
    await c.query(sql)
  })
})

describe.skipIf(skipIfNoLocalDb() || process.env.SOMA_CARGA !== '1')('soma da hora: carga do lote (SOMA_CARGA=1)', () => {
  let c: Client
  beforeAll(async () => { c = new Client({ connectionString: dbUrlDoTeste() }); await c.connect() })
  afterAll(async () => { await c.end() })
  beforeEach(async () => { await c.query('begin'); await c.query('delete from public.competitor_video_hourly') })
  afterEach(async () => { await c.query('rollback') })

  /** `nVideos` × `nDias` × 24 leituras, terminando anteontem. */
  async function semear(nVideos: number, nDias: number): Promise<string> {
    const s = await cena(c)
    await c.query(`insert into public.competitor_videos (competitor_channel_id, video_id, title, published_at, is_short)
      select $1, $2 || g, 'v', '2025-01-01T12:00:00Z', false from generate_series(1, $3::int) g`, [s.canal, s.slug, nVideos])
    await c.query(`select obs_part.criar_particao('public.competitor_video_hourly'::regclass, m::date)
      from generate_series(date_trunc('month', now() - make_interval(days => $1::int + 2)), now(), interval '1 month') m`, [nDias])
    await c.query(`insert into public.competitor_video_hourly (video_id, hour_slot, taken_at, site_id, views)
      select v.id, t.slot, t.slot, $2, h
        from public.competitor_videos v
       cross join generate_series(2, $3::int + 1) d
       cross join generate_series(0, 23) h
       cross join lateral (select (((now() at time zone 'America/Sao_Paulo')::date - d)::timestamp + make_interval(hours => h))
                                  at time zone 'America/Sao_Paulo' as slot) t
       where v.competitor_channel_id = $1`, [s.canal, s.site, nDias])
    await c.query('analyze public.competitor_video_hourly')
    return s.site
  }

  /** Segue `continuar_de` até vir um lote com dias (ou acabar), com cada chamada abaixo de 2 s. */
  async function chamadas(): Promise<void> {
    let desde: string | null = null
    for (;;) {
      const t0 = performance.now()
      const r: Lote = await lote(c, 500, desde)
      const ms = performance.now() - t0
      console.log(`lote desde=${desde} ms=${Math.round(ms)} dias=${r.dias.length}`)
      expect(ms).toBeLessThan(2000)
      if (r.dias.length > 0 || r.continuar_de === null) return
      desde = r.continuar_de
    }
  }

  it('1,5 milhão de leituras em 12 meses: cada chamada abaixo de 2 s, com 0% e com 90% dos pares somados', async () => {
    const site = await semear(172, 365)
    await chamadas()
    await c.query(`insert into public.competitor_hour_fold_log (video_id, day, site_id, intervals_clean, intervals_long)
      select video_id, day, $1, 0, 0 from (
        select video_id, (hour_slot at time zone 'America/Sao_Paulo')::date as day,
               percent_rank() over (order by (hour_slot at time zone 'America/Sao_Paulo')::date, video_id) as p
          from public.competitor_video_hourly group by 1, 2) x
       where p < 0.9`, [site])
    await c.query('analyze public.competitor_hour_fold_log')
    await chamadas()
  }, 900_000)

  it('lote(500) com ~250 mil leituras abaixo de 2 s', async () => {
    await semear(115, 91)
    await chamadas()
    const cheio = (await c.query(`select to_char(date_trunc('month', now() - interval '40 days'), 'YYYY-MM-DD') as d`)).rows[0].d as string
    const t0 = performance.now()
    const r = await lote(c, 500, cheio)
    expect(performance.now() - t0).toBeLessThan(2000)
    expect(r.dias).toHaveLength(500)
  }, 300_000)
})
