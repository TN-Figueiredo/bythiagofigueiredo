// Com banco: pedidos LGPD e arquivos exportados só são escritos e lidos pelo servidor; o usuário continua
// lendo o próprio histórico. O arquivo do bucket é conferido pela policy (o banco de integração não tem Storage).
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { Client } from 'pg'
import { randomUUID } from 'node:crypto'
import { skipIfNoLocalDb, dbUrlDoTeste } from '../helpers/db-skip'
import { SUPABASE_URL, ANON_KEY, SERVICE_KEY, insertAuthUser, deleteAuthUser, signUserJwt } from '../helpers/db-seed'

const PG_URL = dbUrlDoTeste()

describe.skipIf(skipIfNoLocalDb())('lgpd_requests e lgpd-exports: escrita só do servidor', () => {
  let pg: Client
  let admin: SupabaseClient
  let user: SupabaseClient
  let uid: string
  let requestId: string

  beforeAll(async () => {
    pg = new Client({ connectionString: PG_URL })
    await pg.connect()
    admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
    uid = await insertAuthUser(`lgpd-escrita-${randomUUID()}@test.local`)
    const { jwt } = signUserJwt(uid)
    user = createClient(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    })
    const { data, error } = await admin
      .from('lgpd_requests')
      .insert({ user_id: uid, type: 'data_export', status: 'completed' })
      .select('id')
      .single()
    if (error) throw error
    requestId = data.id as string
  })

  afterAll(async () => {
    if (uid) {
      await admin.from('lgpd_requests').delete().eq('user_id', uid)
      await deleteAuthUser(uid)
    }
    await pg?.end()
  })

  const linha = async () =>
    (await admin.from('lgpd_requests').select('status').eq('id', requestId).single()).data

  it('o usuário lê o próprio pedido', async () => {
    const { data, error } = await user.from('lgpd_requests').select('id')
    expect(error).toBeNull()
    expect(data).toEqual([{ id: requestId }])
  })

  it('o usuário não cria pedido', async () => {
    const { error } = await user
      .from('lgpd_requests')
      .insert({ user_id: uid, type: 'account_deletion', status: 'pending' })
    expect(error?.code).toBe('42501')
    const { data } = await admin.from('lgpd_requests').select('id').eq('user_id', uid)
    expect(data).toEqual([{ id: requestId }])
  })

  it('o usuário não altera nem apaga o próprio pedido', async () => {
    const upd = await user.from('lgpd_requests').update({ status: 'pending' }).eq('id', requestId)
    expect(upd.error?.code).toBe('42501')
    const del = await user.from('lgpd_requests').delete().eq('id', requestId)
    expect(del.error?.code).toBe('42501')
    expect(await linha()).toEqual({ status: 'completed' })
  })

  it('anon e authenticated sem privilégio de escrita; service_role mantém', async () => {
    const { rows } = await pg.query(
      `select r.role, p.priv, has_table_privilege(r.role, 'public.lgpd_requests', p.priv) as ok
         from unnest(array['anon','authenticated','service_role']) r(role),
              unnest(array['INSERT','UPDATE','DELETE']) p(priv)`,
    )
    expect(rows).toHaveLength(9)
    for (const row of rows) expect(row.ok, `${row.role} ${row.priv}`).toBe(row.role === 'service_role')
  })

  it('não há policy de escrita do usuário nem de leitura direta do arquivo', async () => {
    const { rows } = await pg.query(
      `select policyname from pg_policies
        where (schemaname = 'public' and tablename = 'lgpd_requests')
           or (schemaname = 'storage' and policyname like 'lgpd\\_exports%')
        order by 1`,
    )
    expect(rows.map((r) => r.policyname)).toEqual([
      'lgpd_exports_service_delete',
      'lgpd_exports_service_insert',
      'lgpd_requests_self_read',
    ])
  })
})

describe.skipIf(skipIfNoLocalDb())('consents: escrita só do servidor', () => {
  const anonId = randomUUID()
  const textId = 'cookie_functional_v1_pt-BR'
  let pg: Client
  let admin: SupabaseClient
  let visitor: SupabaseClient
  let user: SupabaseClient
  let uid: string
  let ownId: string

  beforeAll(async () => {
    pg = new Client({ connectionString: PG_URL })
    await pg.connect()
    admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
    visitor = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } })
    uid = await insertAuthUser(`consents-escrita-${randomUUID()}@test.local`)
    const { jwt } = signUserJwt(uid)
    user = createClient(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    })
    const base = { category: 'cookie_functional', consent_text_id: textId, granted: true }
    const anonRow = await admin.from('consents').insert({ ...base, anonymous_id: anonId })
    if (anonRow.error) throw anonRow.error
    const own = await admin.from('consents').insert({ ...base, user_id: uid }).select('id').single()
    if (own.error) throw own.error
    ownId = own.data.id as string
  })

  afterAll(async () => {
    await admin?.from('consents').delete().eq('anonymous_id', anonId)
    if (uid) {
      await admin.from('consents').delete().eq('user_id', uid)
      await deleteAuthUser(uid)
    }
    await pg?.end()
  })

  it('o visitante não lê linha anônima', async () => {
    const { data } = await visitor.from('consents').select('id').eq('anonymous_id', anonId)
    expect(data ?? []).toEqual([])
  })

  it('o usuário lê a própria linha', async () => {
    const { data, error } = await user.from('consents').select('id')
    expect(error).toBeNull()
    expect(data).toEqual([{ id: ownId }])
  })

  it('o usuário não cria, não reescreve e não apaga consentimento', async () => {
    const ins = await user
      .from('consents')
      .insert({ user_id: uid, category: 'cookie_analytics', consent_text_id: 'cookie_analytics_v1_pt-BR', granted: true })
    expect(ins.error?.code).toBe('42501')
    const upd = await user.from('consents').update({ granted: false }).eq('id', ownId)
    expect(upd.error?.code).toBe('42501')
    const del = await user.from('consents').delete().eq('id', ownId)
    expect(del.error?.code).toBe('42501')
    const { data } = await admin.from('consents').select('id, granted').eq('user_id', uid)
    expect(data).toEqual([{ id: ownId, granted: true }])
  })

  it('sem privilégio de escrita nem TRUNCATE nas duas tabelas; service_role escreve', async () => {
    const { rows } = await pg.query(
      `select t.tab, r.role, p.priv, has_table_privilege(r.role, t.tab, p.priv) as ok
         from unnest(array['public.consents','public.lgpd_requests']) t(tab),
              unnest(array['anon','authenticated','service_role']) r(role),
              unnest(array['INSERT','UPDATE','DELETE','TRUNCATE']) p(priv)`,
    )
    expect(rows).toHaveLength(24)
    for (const row of rows) {
      if (row.role === 'service_role' && row.priv === 'TRUNCATE') continue
      expect(row.ok, `${row.tab} ${row.role} ${row.priv}`).toBe(row.role === 'service_role')
    }
  })

  it('só resta a policy de leitura do próprio histórico', async () => {
    const { rows } = await pg.query(
      `select policyname from pg_policies where schemaname = 'public' and tablename = 'consents' order by 1`,
    )
    expect(rows.map((r) => r.policyname)).toEqual(['consents_self_read'])
  })
})
