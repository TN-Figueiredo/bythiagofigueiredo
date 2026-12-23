// Com banco: partição de link_clicks e linktree_events sempre com RLS. O gatilho de evento de produção (ensure_rls)
// não vem das migrations, então aqui quem liga o RLS é a própria função.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { Client } from 'pg'
import { skipIfNoLocalDb } from '../helpers/db-skip'

const PG_URL = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const SEM_RLS = `select c.relname from pg_inherits i join pg_class c on c.oid = i.inhrelid
  where i.inhparent in ('public.link_clicks'::regclass, 'public.linktree_events'::regclass) and not c.relrowsecurity`

// Mês de teste 50 anos à frente, longe de qualquer partição real; o nome sai do mesmo cálculo.
const ANO = new Date().getUTCFullYear() + 50
const DE = new Date(Date.UTC(ANO, 0, 1)).toISOString().slice(0, 10)
const ATE = new Date(Date.UTC(ANO, 1, 1)).toISOString().slice(0, 10)
const SUFIXO = DE.slice(0, 7).replace('-', '_')

describe.skipIf(skipIfNoLocalDb())('partições de cliques e de linktree nascem com RLS', () => {
  let pg: Client
  beforeAll(async () => { pg = new Client({ connectionString: PG_URL }); await pg.connect() })
  afterAll(async () => { await pg?.end() })

  /** Roda numa transação desfeita: a partição de teste não fica no banco. */
  async function desfeito<T>(fn: () => Promise<T>): Promise<T> {
    await pg.query('begin')
    try { return await fn() } finally { await pg.query('rollback') }
  }
  const rls = async (tabela: string) =>
    (await pg.query('select relrowsecurity from pg_class where oid = $1::regclass', [`public.${tabela}`])).rows[0]?.relrowsecurity

  it('nenhuma partição existente está sem RLS', async () => {
    expect((await pg.query(SEM_RLS)).rows).toEqual([])
  })

  it.each([
    ['create_link_clicks_partition', `link_clicks_${SUFIXO}`],
    ['create_linktree_events_partition', `linktree_events_${SUFIXO}`],
  ])('%s cria com RLS', async (funcao, tabela) => {
    await desfeito(async () => {
      await pg.query(`select public.${funcao}($1, $2, $3)`, [tabela, DE, ATE])
      expect(await rls(tabela)).toBe(true)
    })
  })

  it('create_monthly_partitions não deixa partição sem RLS', async () => {
    await desfeito(async () => {
      await pg.query('select public.create_monthly_partitions(24)')
      expect((await pg.query(SEM_RLS)).rows).toEqual([])
    })
  })
})
