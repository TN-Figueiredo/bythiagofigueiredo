// @vitest-environment node
/** O visitante sem sessão não lê a tabela de consentimentos; quem grava e lê por ele é o servidor. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { skipIfNoLocalDb } from '../helpers/db-skip'
import { SUPABASE_URL, SERVICE_KEY, ANON_KEY } from '../helpers/db-seed'

describe.skipIf(skipIfNoLocalDb())('consents: leitura anônima', () => {
  const anonId = randomUUID()
  let admin: SupabaseClient

  beforeAll(async () => {
    admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
    const { error } = await admin.from('consents').insert({
      anonymous_id: anonId, category: 'cookie_functional', consent_text_id: 'cookie_functional_v1_pt-BR', granted: true,
    })
    expect(error).toBeNull()
  })
  afterAll(async () => {
    await admin.from('consents').delete().eq('anonymous_id', anonId)
  })

  it('o servidor vê a linha; o visitante não, nem sabendo o id', async () => {
    const doServidor = await admin.from('consents').select('id').eq('anonymous_id', anonId)
    expect(doServidor.data).toHaveLength(1)

    const visitante = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } })
    const lista = await visitante.from('consents').select('id').limit(5)
    expect(lista.data ?? []).toEqual([])
    const porId = await visitante.from('consents').select('id').eq('anonymous_id', anonId)
    expect(porId.data ?? []).toEqual([])
    const porFuncao = await visitante.rpc('get_anonymous_consents', { p_anonymous_id: anonId })
    expect(porFuncao.error).toBeNull()
    expect(porFuncao.data ?? []).toEqual([])
  })
})
