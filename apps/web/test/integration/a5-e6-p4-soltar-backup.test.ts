// @vitest-environment node
/**
 * A5 · E6 (P4), MG16: soltar o backup da MG15. A função da migration, com `p_agora` fixo, contra Postgres de verdade.
 * Banco: SÓ o `bythiago_int`. Rodar com:
 *   HAS_LOCAL_DB=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421 SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54422/postgres \
 *   npx vitest run test/integration/a5-e6-p4-soltar-backup.test.ts --no-file-parallelism
 *
 * O backup não existe mais depois da MG16: cada transação desfeita o recria pelo trecho `MG15 backup`, e o conteúdo e o
 * comentário saem das funções e do bloco de apagamento da própria MG15 (com `now()` trocado pela data do teste).
 * Só os sites são persistentes (apagados no `afterAll`).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { Client } from 'pg'
import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skipIfNoLocalDb, dbUrlDoTeste } from '../helpers/db-skip'
import { seedSite } from '../helpers/db-seed'
import { lerSqlMg15 } from '../helpers/mg15'
import { PASTA_DAS_MIGRATIONS } from '../helpers/migrations'
import { apagarSites } from '../helpers/limpa-cena'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { metricVersion } from '@/lib/youtube/coleta/metric-version'
import type { DiarioResumo } from '@/lib/youtube/coleta/diario-step'

vi.setConfig({ testTimeout: 60_000 })

const PG_URL = dbUrlDoTeste()
const RAIZ = fileURLToPath(new URL('../../../../', import.meta.url))

type Linha = Record<string, unknown>

const AGORA_MG15 = '2026-03-10T15:00:00Z'
/** 14 dias exatos depois da MG15: a fronteira que já passa. */
const AGORA = '2026-03-24T15:00:00Z'
const HOJE = '2026-03-24'
const DIA0 = '2026-01-01'
const mais = (dia: string, n: number): string => new Date(Date.parse(dia + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10)
const horas = (de: string, n: number): string => new Date(Date.parse(de) - n * 3_600_000).toISOString()

const BOM: DiarioResumo = {
  gravados: 12, tentativas: { ok: 36 }, pendentes: 0, ate: '2026-03-10', estendidas_recusadas: 0,
  apagadas: 0, intervalos: 35, estendidas_ausentes: 0, atrasados_antigos: 0, com_buraco: 0,
}
const VAZIA = { views: 0, watch_time_minutes: 0, likes: 0, comments: 0, shares: 0, subscribers_gained: 0, subscribers_lost: 0 }

function lerSqlMg16(): string {
  const f = readdirSync(PASTA_DAS_MIGRATIONS).find((n) => n.endsWith('_observatorio_a5_e6_p4_soltar_backup_do_diario.sql'))
  if (!f) throw new Error('migration MG16 ausente')
  return readFileSync(join(PASTA_DAS_MIGRATIONS, f), 'utf8')
}
/** Da marca `(início)` ao começo da linha da marca `(fim)`. */
function trecho(sql: string, nome: string): string {
  const de = sql.indexOf(`-- >>> ${nome} (início)`)
  const ate = sql.indexOf(`-- <<< ${nome} (fim)`)
  if (de < 0 || ate < de) throw new Error(`marca ${nome} não achada no SQL`)
  return sql.slice(de, ate)
}
/** O bloco `do $$` da MG15 que apaga e anota o comentário do backup, datado pelo teste. */
function blocoDaMg15(sql: string): string {
  const depois = sql.slice(sql.indexOf('-- <<< MG15 funções (fim)'))
  const de = depois.indexOf('do $$')
  const ate = depois.indexOf('end $$;', de)
  if (de < 0 || ate < 0) throw new Error('bloco de apagamento da MG15 não achado')
  return depois.slice(de, ate + 'end $$;'.length).replaceAll('now()', `'${AGORA_MG15}'::timestamptz`)
}

describe.skipIf(skipIfNoLocalDb())('A5 E6 P4, MG16: soltar o backup do diário (bythiago_int)', () => {
  let pg: Client
  let sb: ReturnType<typeof getSupabaseServiceClient>
  const sites: string[] = []
  let S1 = ''
  let S2 = ''
  let SQL = ''
  let FUNCAO = ''
  let BACKUP = ''
  let MG15_FUNCOES = ''
  let MG15_BLOCO = ''

  beforeAll(async () => {
    SQL = lerSqlMg16()
    FUNCAO = trecho(SQL, 'MG16 função')
    const mg15 = lerSqlMg15()
    BACKUP = trecho(mg15, 'MG15 backup')
    MG15_FUNCOES = trecho(mg15, 'MG15 funções')
    MG15_BLOCO = blocoDaMg15(mg15)
    sb = getSupabaseServiceClient()
    pg = new Client({ connectionString: PG_URL }); await pg.connect()
    S1 = (await seedSite(sb)).siteId; sites.push(S1)
    S2 = (await seedSite(sb)).siteId; sites.push(S2)
  })
  afterAll(async () => {
    try {
      if (pg && sites.length > 0) await apagarSites(pg, 'id = any($1::uuid[])', [sites])
    } finally {
      if (pg) await pg.end()
    }
  })

  // ───────────────────────── infraestrutura ─────────────────────────
  const q = async (sql: string, params: unknown[] = []): Promise<Linha[]> => (await pg.query(sql, params)).rows as Linha[]
  const n = async (sql: string, params: unknown[] = []): Promise<number> => Number(Object.values((await q(sql, params))[0]!)[0])

  /** Tudo dentro de uma transação desfeita, com o backup (vazio e sem comentário) e a função criados nela. */
  async function tx(fn: () => Promise<void>): Promise<void> {
    await pg.query('begin')
    try {
      await pg.query("set local lock_timeout = '5s'")
      await pg.query(BACKUP)
      await pg.query('delete from public.yt_own_video_daily_zeros_bkp')
      await pg.query('comment on table public.yt_own_video_daily_zeros_bkp is null')
      await pg.query(FUNCAO)
      await fn()
    } finally {
      await pg.query('rollback')
    }
  }
  /** Chama dentro de um savepoint: devolve o erro em vez de abortar a transação. */
  async function tenta(sql: string, params: unknown[] = []): Promise<{ ok: true; rows: Linha[] } | { ok: false; msg: string }> {
    await pg.query('savepoint s_tenta')
    try {
      const r = await pg.query(sql, params)
      await pg.query('release savepoint s_tenta')
      return { ok: true, rows: r.rows as Linha[] }
    } catch (e) {
      await pg.query('rollback to savepoint s_tenta')
      return { ok: false, msg: e instanceof Error ? e.message : String(e) }
    }
  }
  const chamar = (agora = AGORA) => tenta('select public.yt_own_daily_bkp_soltar($1::timestamptz) as r', [agora])
  async function aceita(agora = AGORA): Promise<Linha> {
    const r = await chamar(agora)
    if (!r.ok) throw new Error('esperava aceitar, recusou: ' + r.msg)
    return r.rows[0]!.r as Linha
  }
  async function recusa(mensagem: string, agora = AGORA): Promise<void> {
    const antes = await backupN()
    const r = await chamar(agora)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.msg).toContain(mensagem)
    expect(await backupN()).toBe(antes)
  }
  const existeBackup = async (): Promise<boolean> =>
    (await q(`select to_regclass('public.yt_own_video_daily_zeros_bkp') is not null as ok`))[0]!.ok === true
  const backupN = () => n('select count(*) from public.yt_own_video_daily_zeros_bkp')

  interface Cena { site: string; canal: string; video: string; yt: string; antes: string; retratoAntes: string }
  async function cob(site: string, canal: string, video: string | null, yt: string, de: string, ate: string, coletada: string): Promise<void> {
    await pg.query(`insert into public.yt_own_video_coverage (youtube_video_id, metric_set, covered_from, covered_to, site_id, video_id, channel_id, collected_at)
      values ($1, 'base', $2, $3, $4, $5, $6, $7)`, [yt, de, ate, site, video, canal, coletada])
  }
  async function linha(c: Pick<Cena, 'site' | 'canal' | 'video' | 'yt'>, dia: string, vals: Record<string, number | string>): Promise<void> {
    const cols = ['youtube_video_id', 'day_pt', 'site_id', 'video_id', 'channel_id', 'metric_version', ...Object.keys(vals)]
    const params: unknown[] = [c.yt, dia, c.site, c.video, c.canal, metricVersion(dia), ...Object.values(vals)]
    await pg.query(`insert into public.yt_own_video_daily (${cols.join(', ')}) values (${params.map((_, k) => '$' + (k + 1)).join(', ')})`, params)
  }
  const todasAsLinhas = async (site: string): Promise<string> => String((await q(
    `select md5(coalesce(string_agg(to_jsonb(d)::text, ',' order by d.youtube_video_id, d.day_pt), '')) as m from public.yt_own_video_daily d where d.site_id = $1`, [site]))[0]!.m)
  /** Views por dia como as telas leem: a linha do diário ou, sem ela, zero quando o dia está coberto. */
  const retrato = async (c: Pick<Cena, 'site' | 'yt'>): Promise<string> => String((await q(
    `select md5(string_agg(g::date || '|' || coalesce(d.views::text, case when cb.ok then '0' else '-' end), ',' order by g)) as m
       from generate_series($3::date, '2026-03-09'::date, interval '1 day') g
       left join public.yt_own_video_daily d on d.youtube_video_id = $2 and d.day_pt = g::date
      cross join lateral (select exists (select 1 from public.yt_own_video_coverage c where c.site_id = $1
              and c.youtube_video_id = $2 and c.metric_set = 'base' and g::date between c.covered_from and c.covered_to) as ok) cb`,
    [c.site, c.yt, DIA0]))[0]!.m)

  async function video(site: string): Promise<Pick<Cena, 'site' | 'canal' | 'video' | 'yt'>> {
    const slug = 'teste-' + randomUUID().replace(/-/g, '').slice(0, 8)
    const c = await q(`insert into public.youtube_channels (site_id, channel_id, locale, handle, name, uploads_playlist_id, slug)
      values ($1, $2, 'pt', $3, 'Teste', $4, $5) returning id`,
      [site, 'UC' + randomUUID().replace(/-/g, '').slice(0, 22), '@' + slug, 'UU' + randomUUID().replace(/-/g, '').slice(0, 22), slug])
    const canal = String(c[0]!.id)
    const yt = 'y' + randomUUID().replace(/-/g, '').slice(0, 10)
    const r = await q(`insert into public.youtube_videos (site_id, channel_id, youtube_video_id, title, published_at)
      values ($1, $2, $3, 'Teste', '2025-01-01T12:00:00Z') returning id`, [site, canal, yt])
    return { site, canal, video: String(r[0]!.id), yt }
  }

  /**
   * Um ou mais sites com 40 dias de um vídeo (30 vazios), passados pela MG15 de verdade em AGORA_MG15; depois a cobertura
   * avança até a véspera de AGORA e o dono grava a marca do dia. Devolve uma cena por site.
   */
  async function cenarios(...quais: string[]): Promise<Cena[]> {
    // banco dividido: o bloco da MG15 percorre todos os sites com diário (tudo é desfeito no rollback)
    await pg.query('delete from public.yt_own_video_daily')
    const cenas: Cena[] = []
    for (const site of quais) {
      const v = await video(site)
      await cob(v.site, v.canal, v.video, v.yt, DIA0, '2026-03-09', horas(AGORA_MG15, 3))
      for (let i = 0; i < 40; i++) {
        const extra = { source: 'analytics_api', collected_at: `2026-02-20T10:${String(i).padStart(2, '0')}:00Z` }
        await linha(v, mais(DIA0, i), { ...VAZIA, views: i < 30 ? 0 : i - 29, ...extra })
      }
      cenas.push({ ...v, antes: await todasAsLinhas(site), retratoAntes: await retrato(v) })
    }
    await pg.query('delete from public.yt_own_collection_runs where ran_at > $1::timestamptz - interval \'10 days\' and ran_at <= $1::timestamptz', [AGORA_MG15])
    for (const atras of [51, 27, 3]) {
      await pg.query(`insert into public.yt_own_collection_runs (ran_at, ms_total, ms_existente, falhas, resumo) values ($1, 1, 1, '{}'::text[], $2::jsonb)`,
        [horas(AGORA_MG15, atras), JSON.stringify({ diario: BOM })])
    }
    await pg.query(`comment on table public.yt_own_video_daily is 'P3 armada em 2026-03-10'`)
    await pg.query(MG15_FUNCOES)
    await pg.query(MG15_BLOCO)
    // como a MG15 faz no fim: nada que cita o backup fica no banco (senão a guarda 1 recusa antes de todas as outras)
    await pg.query(`drop function if exists public.yt_own_daily_diet_p3(uuid, timestamptz);
      drop function if exists public.yt_own_daily_diet_p3_contas(uuid);
      drop function if exists public.yt_own_daily_linha_vazia(public.yt_own_video_daily);`)
    expect(await backupN()).toBe(30 * quais.length)
    await pg.query(`update public.yt_own_video_coverage set covered_to = $1, collected_at = $2 where site_id = any($3::uuid[])`,
      [mais(HOJE, -1), horas(AGORA, 3), quais])
    await marca()
    return cenas
  }
  const cenario = async (): Promise<Cena> => (await cenarios(S1))[0]!
  const marca = (dia = HOJE) => pg.query(`comment on table public.yt_own_video_daily is 'P4 armada em ${dia}'`)
  const notaDoBackup = async (): Promise<string> => String((await q(
    `select obj_description('public.yt_own_video_daily_zeros_bkp'::regclass, 'pg_class') as c`))[0]!.c)
  const anotar = (texto: string) => pg.query(`comment on table public.yt_own_video_daily_zeros_bkp is '${texto.replaceAll("'", "''")}'`)

  // ───────────────────────── sem o que soltar ─────────────────────────
  it('tabela ausente: estado sem_tabela, nada muda', async () => {
    await tx(async () => {
      await pg.query('drop table public.yt_own_video_daily_zeros_bkp')
      expect(await aceita()).toEqual({ estado: 'sem_tabela' })
    })
  })

  it('backup vazio e sem comentário (banco novo): solto_vazio, sem marca nem cobertura', async () => {
    await tx(async () => {
      expect(await aceita()).toEqual({ estado: 'solto_vazio', linhas: 0 })
      expect(await existeBackup()).toBe(false)
    })
  })

  it('p_agora nulo lança', async () => {
    await tx(async () => {
      expect((await tenta('select public.yt_own_daily_bkp_soltar(null::timestamptz)')).ok).toBe(false)
      expect(await existeBackup()).toBe(true)
    })
  })

  it('caminho feliz (14 dias exatos): solta, devolve linhas e bytes, e o diário não muda', async () => {
    await tx(async () => {
      await cenario()
      const diario = await todasAsLinhas(S1)
      const r = await aceita()
      expect(r).toMatchObject({ estado: 'solto', linhas: 30, sites: 1, orfas: 0 })
      expect(Number(r.bytes)).toBeGreaterThan(0)
      expect(await existeBackup()).toBe(false)
      expect(await todasAsLinhas(S1)).toBe(diario)
    })
  })

  // ───────────────────────── recusas ─────────────────────────
  const recusas: Array<{ caso: string; mensagem: string; agora?: string; preparar: (c: Cena) => Promise<unknown> }> = [
    { caso: '13 dias e 23 horas', mensagem: 'só pode ser solto a partir de', agora: horas(AGORA, 1), preparar: async () => {} },
    { caso: 'sem a marca', mensagem: 'não foi conferido hoje', preparar: () => pg.query('comment on table public.yt_own_video_daily is null') },
    { caso: 'marca de ontem', mensagem: 'não foi conferido hoje', preparar: () => marca(mais(HOJE, -1)) },
    { caso: 'comentário nulo com linhas', mensagem: 'não é o que a MG15 anota', preparar: () => pg.query('comment on table public.yt_own_video_daily_zeros_bkp is null') },
    { caso: 'comentário de outro formato', mensagem: 'não é o que a MG15 anota', preparar: () => anotar('cópia de segurança') },
    { caso: 'instante ilegível', mensagem: 'não consegui ler', preparar: async () => anotar((await notaDoBackup()).replace(/^MG15 \S+/, 'MG15 ontem-cedo')) },
    { caso: 'linhas diferentes de apagadas', mensagem: 'e a MG15 anotou', preparar: () => pg.query(`delete from public.yt_own_video_daily_zeros_bkp where day_pt = $1`, [DIA0]) },
    { caso: 'função que cita o backup', mensagem: 'função que cita o backup', preparar: () => pg.query(`create function public.zz_cita_bkp() returns bigint language plpgsql as $f$ begin return (select count(*) from public.yt_own_video_daily_zeros_bkp); end $f$`) },
    { caso: 'visão que cita o backup', mensagem: 'visão que cita o backup', preparar: () => pg.query(`create view public.zz_vis_bkp as select youtube_video_id from public.yt_own_video_daily_zeros_bkp`) },
    { caso: 'dia do backup fora da cobertura base e sem linha no diário', mensagem: 'que a cobertura não recria', preparar: (c) => pg.query(`update public.yt_own_video_coverage set covered_from = $1 where youtube_video_id = $2`, [mais(DIA0, 1), c.yt]) },
    { caso: 'diário com mais linhas vazias do que a MG15 deixou', mensagem: 'voltou a ter linhas vazias', preparar: (c) => linha(c, DIA0, VAZIA) },
    { caso: 'cobertura base gravada há 37 horas', mensagem: 'últimas 36 horas', preparar: (c) => pg.query(`update public.yt_own_video_coverage set collected_at = $1 where youtube_video_id = $2`, [horas(AGORA, 37), c.yt]) },
    { caso: 'cobertura base parada (covered_to de 6 dias atrás)', mensagem: 'últimas 36 horas', preparar: (c) => pg.query(`update public.yt_own_video_coverage set covered_to = $1 where youtube_video_id = $2`, [mais(HOJE, -6), c.yt]) },
  ]
  it.each(recusas)('recusa: $caso', async ({ mensagem, agora, preparar }) => {
    await tx(async () => {
      const c = await cenario()
      await preparar(c)
      await recusa(mensagem, agora)
    })
  })

  it('dia fora da cobertura mas que voltou a ter linha no diário: não recusa', async () => {
    await tx(async () => {
      const c = await cenario()
      await pg.query(`update public.yt_own_video_coverage set covered_from = $1 where youtube_video_id = $2`, [mais(DIA0, 1), c.yt])
      await linha(c, DIA0, { ...VAZIA, views: 2 })
      expect((await aceita()).estado).toBe('solto')
    })
  })

  it('site do backup já apagado: linhas órfãs contadas e soltas', async () => {
    await tx(async () => {
      await cenario()
      await pg.query('update public.yt_own_video_daily_zeros_bkp set site_id = $1', [randomUUID()])
      expect(await aceita()).toMatchObject({ estado: 'solto', linhas: 30, sites: 0, orfas: 30 })
    })
  })

  it('a cobertura de um site não cobre o vídeo de outro (e sem o filtro de site a mutação passaria)', async () => {
    await tx(async () => {
      const [a, b] = await cenarios(S1, S2)
      // o site B perde o primeiro dia; o site A passa a ter cobertura com o mesmo código de vídeo do B
      await pg.query(`update public.yt_own_video_coverage set covered_from = $1 where site_id = $2`, [mais(DIA0, 1), S2])
      await cob(a!.site, a!.canal, null, b!.yt, DIA0, DIA0, horas(AGORA, 3))
      await recusa(`do site ${S2} que a cobertura não recria`)
      const semFiltro = FUNCAO.replace('c.site_id = b.site_id and ', '')
      expect(semFiltro).not.toBe(FUNCAO)
      await pg.query(semFiltro)
      expect((await aceita()).estado).toBe('solto')
    })
  })

  // ───────────────────────── o arquivo, as voltas e o que não muda ─────────────────────────
  it('o arquivo inteiro, duas vezes: na segunda nada a fazer; a função auxiliar não sobra', async () => {
    await tx(async () => {
      await pg.query(SQL)
      expect(await existeBackup()).toBe(false)
      await pg.query(SQL)
      expect((await q(`select to_regprocedure('public.yt_own_daily_bkp_soltar(timestamptz)') as f`))[0]!.f).toBeNull()
    })
  })

  it('depois do drop: a volta B devolve um zero para cada dia do backup; a volta C devolve as linhas originais', async () => {
    await tx(async () => {
      const c = await cenario()
      await pg.query('create temp table zz_csv on commit drop as select * from public.yt_own_video_daily_zeros_bkp')
      await aceita()
      await pg.query('savepoint s_b')
      const voltaB = readFileSync(`${RAIZ}docs/ops/sql/dieta-diario-volta-b-recriar-da-cobertura.sql`, 'utf8').replaceAll('<UUID_DO_SITE>', S1)
      await pg.query(voltaB)
      expect(await n(`select count(*) from zz_csv z where not exists (select 1 from public.yt_own_video_daily d
        where d.youtube_video_id = z.youtube_video_id and d.day_pt = z.day_pt and d.views = 0)`)).toBe(0)
      expect(await retrato(c)).toBe(c.retratoAntes)
      await pg.query('rollback to savepoint s_b')
      await pg.query('insert into public.yt_own_video_daily select * from zz_csv on conflict (youtube_video_id, day_pt) do nothing')
      expect(await todasAsLinhas(S1)).toBe(c.antes)
      expect(await retrato(c)).toBe(c.retratoAntes)
    })
  })

  it('serie_coletada não muda com o drop', async () => {
    await tx(async () => {
      const c = await cenario()
      const impacto = async (): Promise<number> => Number(((await q(
        'select public.youtube_channel_removal_impact($1::uuid, $2::uuid) as r', [S1, c.canal]))[0]!.r as { serie_coletada: number }).serie_coletada)
      const antes = await impacto()
      expect(antes).toBeGreaterThan(0)
      await aceita()
      expect(await impacto()).toBe(antes)
    })
  })
})
