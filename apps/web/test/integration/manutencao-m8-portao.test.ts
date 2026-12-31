// apps/web/test/integration/manutencao-m8-portao.test.ts
// @vitest-environment node
/** L103 T2: condição 7 do portão. Ensaio que falha bloqueia o verde antigo. begin … rollback. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { Client } from 'pg'
import { skipIfNoLocalDb, dbUrlDoTeste } from '../helpers/db-skip'
import { escalar, semearCanal, semearDiaria } from '../helpers/m3b'
import { prepararM6, relogio, liberarClasses, selarMes } from '../helpers/m6'

const PG_URL = dbUrlDoTeste()
const OUT = '2026-10-01'
const NOV = '2026-11-01'
const D = 'competitor_video_daily'
type Falta = { codigo: string } & Record<string, unknown>

describe.skipIf(skipIfNoLocalDb())('L103 T2: ensaio que falha bloqueia', () => {
  let c: Client
  beforeAll(async () => { c = new Client({ connectionString: PG_URL }); await c.connect() })
  afterAll(async () => { await c?.end() })

  /** Outubro selado, com o verde de 10 dias que o helper semeia (sem mês, como as linhas antigas). */
  async function comOutubroVerde(f: (site: string) => Promise<void>): Promise<void> {
    await c.query('begin'); await c.query('select pg_advisory_xact_lock(7339001)')
    try {
      await prepararM6(c, 3); await c.query('delete from public.competitor_video_daily')
      await relogio(c, '2027-05-02 12:00:00+00')
      await liberarClasses(c, ['serie'])
      const s = await semearCanal(c, { videos: 3 })
      await semearDiaria(c, s.videos, OUT, 31)
      await selarMes(c, { site: s.site, classe: 'serie', tabela: D, mes: OUT })
      await f(s.site)
    } finally { await c.query('rollback') }
  }
  /** Uma linha de ensaio com `diasAtras` de idade no relógio do banco. */
  async function ensaio(site: string, mes: string | null, diff: number, diasAtras: number, linhas = 10): Promise<void> {
    await c.query(`insert into public.obs_archive_restores (site_id, class, table_name, schema_fp, origem, chave, units_checked, rows_restored, diff_rows, done_by, month, done_at)
                   values ($1, 'serie', $2, public.obs_archive_schema_fp('public.competitor_video_daily'::regclass), 'b2', 'cofre', 1, $3, $4, 'd', $5,
                           public.obs_archive_agora() - pg_catalog.make_interval(days => $6))`, [site, D, linhas, diff, mes, diasAtras])
  }
  const portao = (site: string, mes = OUT): Promise<Falta[]> =>
    escalar<Falta[]>(c, `select public.obs_archive_gate($1, 'serie', $2, $3, null, 'clique', null, array[7], true)`, [site, D, mes])
  const falhou = (mes: string | null): unknown => expect.objectContaining({ codigo: 'restauracao_falhou', classe: 'serie', tabela: D, mes })

  type Rec = { table_name: string; diff_rows: number | null; meses_vermelhos: string[] }
  const tela = async (site: string): Promise<Rec> => {
    const p = await escalar<{ recuperacao: Rec[] }>(c, `select public.obs_archive_pagina($1)`, [site])
    return p.recuperacao.find(r => r.table_name === D)!
  }

  it('página: o vermelho de outubro fica na lista mesmo com verde de novembro; verde de outubro tira', async () => {
    await comOutubroVerde(async site => {
      expect((await tela(site)).meses_vermelhos).toEqual([])
      await ensaio(site, OUT, 3, 5)
      await ensaio(site, NOV, 0, 3)
      expect(await tela(site)).toMatchObject({ diff_rows: 0, meses_vermelhos: [OUT] })
      await ensaio(site, OUT, 0, 1)
      expect((await tela(site)).meses_vermelhos).toEqual([])
    })
  })

  it('página: ensaio sem linha restaurada é vermelho; sem mês não entra na lista; dois meses em ordem, sem repetir', async () => {
    await comOutubroVerde(async site => {
      await ensaio(site, OUT, 0, 7, 0)   // sozinho: diff zero e nada restaurado
      expect((await tela(site)).meses_vermelhos).toEqual([OUT])
      await ensaio(site, NOV, 3, 6)
      await ensaio(site, OUT, 0, 5, 0)
      await ensaio(site, OUT, 3, 4)
      await ensaio(site, null, 3, 3)
      expect((await tela(site)).meses_vermelhos).toEqual([OUT, NOV])
    })
  })

  it('página: linha com units_checked = 0 não conta, nem como vermelha, nem como verde, nem como a mais recente', async () => {
    await comOutubroVerde(async site => {
      const semUnidade = (mes: string, diff: number, dias: number): Promise<unknown> =>
        c.query(`insert into public.obs_archive_restores (site_id, class, table_name, schema_fp, origem, chave, units_checked, rows_restored, diff_rows, done_by, month, done_at)
                 values ($1, 'serie', $2, 'x', 'b2', 'cofre', 0, 10, $3, 'd', $4, public.obs_archive_agora() - pg_catalog.make_interval(days => $5))`, [site, D, diff, mes, dias])
      await semUnidade(NOV, 3, 2)
      expect(await tela(site)).toMatchObject({ diff_rows: 0, meses_vermelhos: [] })
      await ensaio(site, OUT, 3, 5)
      await semUnidade(OUT, 0, 1)
      expect(await tela(site)).toMatchObject({ diff_rows: 3, meses_vermelhos: [OUT] })
    })
  })

  it('página: empate de done_at, o vermelho vence no mês e na linha mais recente', async () => {
    await comOutubroVerde(async site => {
      await ensaio(site, OUT, 0, 5)
      await ensaio(site, OUT, 3, 5)
      expect(await tela(site)).toMatchObject({ diff_rows: 3, meses_vermelhos: [OUT] })
    })
  })

  it('verde e depois vermelho: recusa, e um verde posterior volta a passar', async () => {
    await comOutubroVerde(async site => {
      expect(await portao(site)).toEqual([])
      await ensaio(site, OUT, 3, 5)
      expect(await portao(site)).toEqual([falhou(OUT)])
      await ensaio(site, OUT, 0, 1)
      expect(await portao(site)).toEqual([])
    })
  })

  it('a linha mais recente vermelha bloqueia todos os meses; sem mês, `mes` vem nulo', async () => {
    await comOutubroVerde(async site => {
      await ensaio(site, NOV, 3, 5)
      expect(await portao(site)).toEqual([falhou(NOV)])
      await ensaio(site, null, 3, 4)
      expect(await portao(site)).toEqual([falhou(null)])
    })
  })

  it('a linha mais recente sem linha restaurada também é falha', async () => {
    await comOutubroVerde(async site => {
      await ensaio(site, OUT, 0, 5, 0)
      expect(await portao(site)).toEqual([falhou(OUT)])
    })
  })

  it('vermelho de outubro e verde de novembro: outubro recusa; verde de outubro depois libera', async () => {
    await comOutubroVerde(async site => {
      await ensaio(site, OUT, 3, 5)
      await ensaio(site, NOV, 0, 3)
      expect(await portao(site)).toEqual([falhou(OUT)])
      expect(await portao(site, NOV)).toEqual([])
      await ensaio(site, OUT, 0, 1)
      expect(await portao(site)).toEqual([])
    })
  })

  it('empate de done_at: o vermelho vence, no mês e na linha mais recente', async () => {
    await comOutubroVerde(async site => {
      await ensaio(site, OUT, 0, 5)
      await ensaio(site, OUT, 3, 5)
      expect(await portao(site)).toEqual([falhou(OUT)])
      await ensaio(site, NOV, 0, 3)
      expect(await portao(site)).toEqual([falhou(OUT)])
    })
    await comOutubroVerde(async site => {
      await ensaio(site, null, 0, 5)
      await ensaio(site, null, 3, 5)
      expect(await portao(site)).toEqual([falhou(null)])
    })
  })

  it('vermelho do mês vale mesmo antigo, e é a única falta da tabela', async () => {
    await comOutubroVerde(async site => {
      await c.query(`update public.obs_archive_restores set done_at = public.obs_archive_agora() - interval '300 days' where site_id = $1`, [site])
      await ensaio(site, OUT, 3, 200)
      expect(await portao(site)).toEqual([falhou(OUT)])
      await ensaio(site, NOV, 3, 1)
      expect(await portao(site)).toEqual([falhou(OUT)])
    })
  })

  it('ensaio de outubro sem linha, depois verde de novembro: outubro recusa', async () => {
    await comOutubroVerde(async site => {
      await ensaio(site, OUT, 0, 5, 0)
      await ensaio(site, NOV, 0, 3)
      expect(await portao(site)).toEqual([falhou(OUT)])
    })
  })

  it('verde de outra tabela ou sem linha restaurada não apaga o vermelho do mês', async () => {
    await comOutubroVerde(async site => {
      await ensaio(site, OUT, 3, 5)
      await c.query(`insert into public.obs_archive_restores (site_id, class, table_name, schema_fp, origem, chave, units_checked, rows_restored, diff_rows, done_by, month, done_at)
                     values ($1, 'serie', 'competitor_video_early', public.obs_archive_schema_fp('public.competitor_video_early'::regclass), 'b2', 'cofre', 1, 5, 0, 'd', $2,
                             public.obs_archive_agora() - interval '1 day')`, [site, OUT])
      await ensaio(site, NOV, 0, 0)
      expect(await portao(site)).toEqual([falhou(OUT)])
    })
    await comOutubroVerde(async site => {
      await ensaio(site, OUT, 3, 5)
      await ensaio(site, OUT, 0, 4, 0)
      await ensaio(site, NOV, 0, 1)
      expect(await portao(site)).toEqual([falhou(OUT)])
    })
  })

  it('ensaio sem unidade conferida não conta como ensaio', async () => {
    await comOutubroVerde(async site => {
      await c.query('delete from public.obs_archive_restores where site_id = $1', [site])
      await c.query(`insert into public.obs_archive_restores (site_id, class, table_name, schema_fp, origem, chave, units_checked, rows_restored, diff_rows, done_by)
                     values ($1, 'serie', $2, public.obs_archive_schema_fp('public.competitor_video_daily'::regclass), 'b2', 'cofre', 0, 10, 0, 'd')`, [site, D])
      expect(await portao(site)).toEqual([expect.objectContaining({ codigo: 'restauracao_vencida', ultima: null })])
    })
  })

  it('o cabeçalho da função continua o mesmo', async () => {
    const p = await c.query(`select prosecdef, provolatile, proconfig from pg_proc
                              where oid = 'public.obs_archive_gate(uuid,text,text,date,uuid,text,regclass,integer[],boolean)'::regprocedure`)
    expect(p.rows).toEqual([{ prosecdef: true, provolatile: 'v', proconfig: ['search_path=""', 'TimeZone=UTC'] }])
  })
})
