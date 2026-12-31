// apps/web/test/integration/manutencao-m8-restore.test.ts
// @vitest-environment node
/** L103 T1: obs_archive_record_restore, a única gravação em obs_archive_restores. begin … rollback. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { Client } from 'pg'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { skipIfNoLocalDb, dbUrlDoTeste } from '../helpers/db-skip'
import { travarDdl } from '../helpers/ddl-testes'
import { escalar, q1, semearCanal } from '../helpers/m3b'

const PG_URL = dbUrlDoTeste()
const DIR = resolve(__dirname, '../../../../supabase/migrations')
const MIGRATION = (): string =>
  readFileSync(resolve(DIR, readdirSync(DIR).find(n => n.endsWith('_manutencao_m8_record_restore.sql')) ?? 'manutencao_m8_ausente.sql'), 'utf8')
const MES = '2026-10-01'
const D = 'competitor_video_daily'
const ASSINATURA = 'public.obs_archive_record_restore(uuid,text,text,date,text,integer,bigint,bigint,text)'

interface Pedido {
  site: string | null; classe: string | null; tabela: string | null; mes: string | null; fp: string | null
  units: number | null; rows: number | null; diff: number | null; por: string | null
}
type Resposta = { status: 'ok'; id: string } | { status: 'recusado'; codigo: string }

describe.skipIf(skipIfNoLocalDb())('L103 T1: registro do ensaio de restauração', () => {
  let c: Client
  beforeAll(async () => { c = new Client({ connectionString: PG_URL }); await c.connect() })
  afterAll(async () => { await c?.end() })

  async function emTransacao(f: () => Promise<void>): Promise<void> {
    await c.query('begin')
    try {
      await c.query('select pg_advisory_xact_lock(7339001)')
      await travarDdl(c)
      await c.query(MIGRATION())
      await f()
    } finally { await c.query('rollback') }
  }

  async function unidade(site: string, canal: string, o: { linhas?: number; versao?: number; marca?: 'expurgada' | 'perdida'; tabela?: string } = {}): Promise<void> {
    const linhas = o.linhas ?? 10
    await c.query(`insert into public.obs_archive_units (site_id, class, table_name, channel_ref, month, version, row_count, hash_conteudo, schema_fp,
                                                         sha256_bytes, purged_at, purged_by, purge_ref, lost_at, lost_by, lost_reason)
      values ($1, 'serie', $2, $3, $4, $5, $6::bigint, repeat('a', 64), public.obs_archive_schema_fp(('public.' || $9)::regclass), case when $6::bigint = 0 then null else repeat('c', 64) end,
              case when $7 then now() end, case when $7 then gen_random_uuid() end, case when $7 then 'ref' end,
              case when $8 then now() end, case when $8 then 'dono' end, case when $8 then 'nunca_recebida' end)`,
      [site, o.tabela ?? D, canal, MES, o.versao ?? 1, linhas, o.marca === 'expurgada', o.marca === 'perdida', D])
  }

  /** Mês selado da diária: 2 unidades esperadas (30 + 12 linhas) e, ao lado, cada uma das que não contam. */
  async function cenario(): Promise<Pedido & { site: string }> {
    const a = await semearCanal(c, { videos: 1 })
    const b = await semearCanal(c, { videos: 1 })
    const vazio = await semearCanal(c, { videos: 1 })
    const expurgado = await semearCanal(c, { videos: 1 })
    const perdido = await semearCanal(c, { videos: 1 })
    await unidade(a.site, a.canal, { linhas: 99 })                        // versão superada
    await unidade(a.site, a.canal, { linhas: 30, versao: 2 })
    await unidade(a.site, b.canal, { linhas: 12 })
    await unidade(a.site, vazio.canal, { linhas: 0 })
    await unidade(a.site, expurgado.canal, { marca: 'expurgada' })
    await unidade(a.site, perdido.canal, { marca: 'perdida' })
    await unidade(a.site, randomUUID(), { linhas: 7 })                    // canal removido
    await unidade(a.site, a.canal, { linhas: 5, tabela: 'competitor_video_early' })  // outra tabela da classe
    await c.query(`insert into public.obs_archive_months (site_id, class, table_name, month, sealed_at, manifest_sha256)
      values ($1, 'serie', $2, $3, now(), repeat('d', 64))`, [a.site, D, MES])
    const fp = await escalar<string>(c, `select public.obs_archive_schema_fp(('public.' || $1)::regclass)`, [D])
    return { site: a.site, classe: 'serie', tabela: D, mes: MES, fp, units: 2, rows: 42, diff: 0, por: 'dono@t.test' }
  }

  const gravar = (p: Pedido): Promise<Resposta> =>
    escalar<Resposta>(c, `select public.obs_archive_record_restore($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [p.site, p.classe, p.tabela, p.mes, p.fp, p.units, p.rows, p.diff, p.por])
  const linhas = (site: string): Promise<number> =>
    escalar<number>(c, `select count(*)::int from public.obs_archive_restores where site_id = $1`, [site])
  async function recusa(base: Pedido & { site: string }, troca: Partial<Pedido>, codigo: string): Promise<void> {
    const antes = await linhas(base.site)
    expect(await gravar({ ...base, ...troca }), JSON.stringify(troca)).toEqual({ status: 'recusado', codigo })
    expect(await linhas(base.site)).toBe(antes)
  }

  it('verde exato grava uma linha com month e manifest_sha256', async () => {
    await emTransacao(async () => {
      const p = await cenario()
      const r = await gravar(p)
      expect(r.status).toBe('ok')
      const l = await q1(c, `select class, table_name, schema_fp, origem, chave, units_checked, rows_restored::int as rows_restored, diff_rows::int as diff_rows,
                                    done_by, month::text as month, manifest_sha256, done_at is not null as feito
                               from public.obs_archive_restores where id = $1`, [r.status === 'ok' ? r.id : null])
      expect(l).toEqual({ class: 'serie', table_name: D, schema_fp: p.fp, origem: 'b2', chave: 'cofre', units_checked: 2, rows_restored: 42,
        diff_rows: 0, done_by: 'dono@t.test', month: MES, manifest_sha256: 'd'.repeat(64), feito: true })
    })
  })

  it('recusa par fora da política e parâmetro inválido ou nulo', async () => {
    await emTransacao(async () => {
      const p = await cenario()
      await recusa(p, { classe: 'horaria' }, 'par_invalido')
      await recusa(p, { tabela: 'competitor_videos' }, 'par_invalido')
      await recusa(p, { classe: null }, 'par_invalido')
      await recusa(p, { tabela: null }, 'par_invalido')
      for (const troca of [{ units: 0 }, { units: -1 }, { units: null }, { rows: -1 }, { rows: null }, { diff: -1 }, { diff: null },
        { por: '' }, { por: '   ' }, { por: null }, { mes: null }, { site: null }]) await recusa(p, troca, 'parametro_invalido')
    })
  })

  it('recusa esquema diferente e mês sem registro', async () => {
    await emTransacao(async () => {
      const p = await cenario()
      await recusa(p, { fp: 'e'.repeat(64) }, 'esquema_diferente')
      await recusa(p, { fp: null }, 'esquema_diferente')
      await recusa(p, { mes: '2026-11-01' }, 'mes_sem_registro')
      await recusa(p, { mes: '2026-11-01', diff: 1 }, 'mes_sem_registro')
      await recusa(p, { site: randomUUID(), diff: 1 }, 'mes_sem_registro')   // mês de outro site
    })
  })

  it('verde recusa zero linhas, contagem diferente do conjunto esperado e mês não selado ou reaberto', async () => {
    await emTransacao(async () => {
      const p = await cenario()
      await recusa(p, { rows: 0 }, 'sem_linhas')
      await recusa(p, { units: 1 }, 'contagem_divergente')
      await recusa(p, { units: 3 }, 'contagem_divergente')
      await recusa(p, { rows: 41 }, 'contagem_divergente')
      await recusa(p, { rows: 49 }, 'contagem_divergente')
      await c.query(`update public.obs_archive_months set unsealed_at = now(), unsealed_reason = 'unidade_nova' where site_id = $1`, [p.site])
      await recusa(p, {}, 'nao_selado')
      await c.query(`update public.obs_archive_months set unsealed_at = null, unsealed_reason = null, sealed_at = null where site_id = $1`, [p.site])
      await recusa(p, {}, 'nao_selado')
    })
  })

  it('verde recusa unidade esperada gravada com o formato antigo', async () => {
    await emTransacao(async () => {
      const p = await cenario()
      await c.query(`update public.obs_archive_units set schema_fp = repeat('b', 64) where site_id = $1 and table_name = $2 and row_count = 12`, [p.site, D])
      await recusa(p, {}, 'esquema_diferente')
    })
  })

  it('vermelho grava com p_rows = 0, números diferentes e mês reaberto', async () => {
    await emTransacao(async () => {
      const p = await cenario()
      await c.query(`update public.obs_archive_months set unsealed_at = now(), unsealed_reason = 'unidade_nova' where site_id = $1`, [p.site])
      expect((await gravar({ ...p, units: 1, rows: 0, diff: 1 })).status).toBe('ok')
      expect(await q1(c, `select rows_restored::int as r, diff_rows::int as d, month::text as month, manifest_sha256
                             from public.obs_archive_restores where site_id = $1`, [p.site]))
        .toEqual({ r: 0, d: 1, month: MES, manifest_sha256: 'd'.repeat(64) })
    })
  })

  it('a chave do app não executa; só o dono do banco', async () => {
    await emTransacao(async () => {
      for (const papel of ['anon', 'authenticated', 'service_role']) {
        expect(await escalar(c, `select has_function_privilege($1, $2, 'execute')`, [papel, ASSINATURA]), papel).toBe(false)
      }
      expect(await escalar(c, `select has_function_privilege('postgres', $1, 'execute')`, [ASSINATURA])).toBe(true)
      expect(await q1(c, `select prosecdef, proconfig from pg_proc where oid = $1::regprocedure`, [ASSINATURA]))
        .toEqual({ prosecdef: true, proconfig: ['search_path=""'] })
    })
  })

  it('a migration roda duas vezes sem erro', async () => {
    await emTransacao(async () => { await c.query(MIGRATION()) })
  })
})
