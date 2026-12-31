// @vitest-environment node
/**
 * L103 T3 (b): as mesmas linhas, no Postgres 17 real e no descartável (PGlite), dão o mesmo `hash_conteudo` e o mesmo `schema_fp`
 * nas três tabelas do ensaio. begin … rollback. Vermelho aqui = parar e trocar o motor (decisão 1 do plano).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { Client } from 'pg'
import { skipIfNoLocalDb, dbUrlDoTeste } from '../helpers/db-skip'
import { escalar, q1, semearCanal } from '../helpers/m3b'
import { travarDdl } from '../helpers/ddl-testes'
import { hashSql, policySql } from '../helpers/ensaio'
import { abrirDescartavel, type Coluna, type LinhaDeTexto } from '../../src/lib/youtube/observatorio/arquivo/ensaio/banco'

const PG_URL = dbUrlDoTeste()
const MES = '2026-10-01'
const TABELAS = [
  ['horaria', 'competitor_video_hourly'],
  ['serie', 'competitor_video_daily'],
  ['serie', 'competitor_video_early'],
] as const

describe.skipIf(skipIfNoLocalDb())('L103 T3: paridade do hash entre o Postgres real e o descartável', { timeout: 120_000 }, () => {
  let c: Client
  let site = ''
  let canal = ''
  beforeAll(async () => {
    c = new Client({ connectionString: PG_URL })
    await c.connect()
    await c.query('begin')
    await travarDdl(c)
    for (const [, tabela] of TABELAS) await c.query(`select obs_part.criar_particao($1::regclass, $2::date)`, [`public.${tabela}`, MES])
    const s = await semearCanal(c, { videos: 2 })
    site = s.site
    canal = s.canal
    // uma linha com nulos e bigint > 2^53, outra com zeros; microssegundos nas duas
    const valores = `case when n = 1 then 9007199254740993 else 0 end, case when n = 1 then null else 0 end, case when n = 1 then 0 else null end`
    const vids = `unnest($1::uuid[]) with ordinality v(id, n)`
    await c.query(`insert into public.competitor_video_hourly (video_id, hour_slot, taken_at, site_id, views, likes, comments)
      select v.id, '2026-10-05 13:00:00+00', '2026-10-05 13:07:09.123456+00', $2::uuid, ${valores} from ${vids}`, [s.videos, site])
    await c.query(`insert into public.competitor_video_early (video_id, taken_at, site_id, views, likes, comments)
      select v.id, '2026-10-05 13:07:09.000001+00', $2::uuid, ${valores} from ${vids}`, [s.videos, site])
    await c.query(`insert into public.competitor_video_daily (video_id, snap_date, views, likes, comments, taken_at)
      select v.id, '2026-10-05', ${valores}, '2026-10-05 13:07:09.999999+00' from ${vids}`, [s.videos])
  })
  afterAll(async () => { await c?.query('rollback'); await c?.end() })

  it('o banco real é o Postgres 17', async () => {
    const v = await escalar<number>(c, `select current_setting('server_version_num')::int`)
    expect(v).toBeGreaterThanOrEqual(170000)
    expect(v).toBeLessThan(180000)
  })

  it.each(TABELAS)('%s / %s: hash_conteudo, soma, contagem e schema_fp idênticos', async (classe, tabela) => {
    const real = await q1(c, `select * from public.obs_archive_read_unit($1, $2, $3, $4, $5::date, 0, 100)`, [site, classe, tabela, canal, MES])
    expect(Number(real.row_count)).toBe(2)
    const linhas = real.rows as LinhaDeTexto[]
    expect(linhas.flat()).toContain(null)
    expect(linhas.flat()).toContain('9007199254740993')
    const pk = await c.query(`select a.attname from pg_catalog.pg_index i
        cross join lateral unnest(i.indkey) with ordinality k(attnum, ord)
        join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
       where i.indrelid = $1::regclass and i.indisprimary order by k.ord`, [`public.${tabela}`])
    const banco = await abrirDescartavel({
      tabela, colunas: real.columns as Coluna[], pk: pk.rows.map(r => r.attname as string), policySql: policySql(), hashSql: hashSql(),
    })
    try {
      expect(banco.schemaFp()).toBe(real.schema_fp)
      await banco.carregar({ site, canal }, linhas)
      expect(await banco.conferir(site, classe, canal, MES)).toEqual(
        { linhas: real.row_count, soma: real.control_sum, hash: real.hash_conteudo, schemaFp: real.schema_fp })
    } finally {
      await banco.fechar()
    }
  })
})
