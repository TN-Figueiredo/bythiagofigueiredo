// @vitest-environment node
/**
 * Troca de senha pelo link do e-mail contra o Auth local: só a sessão que veio
 * do link de recuperação troca, uma vez, dentro do prazo.
 */
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { createServerClient } from '@supabase/ssr'
import { Client } from 'pg'
import { skipIfNoGoTrue } from '../helpers/db-skip'

const jar = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => (value ? jar.set(name, value) : jar.delete(name)),
  }),
}))

import { resetPassword } from '../../src/app/admin/reset/actions'
import { hasRecoverySession, RECOVERY_MAX_AGE_SECONDS } from '../../lib/auth/has-recovery-session'

const SENHA = 'Senha-antiga-123'
const NOVA = 'Senha-nova-456'
const APP = 'http://127.0.0.1:3001/auth/callback'

describe.skipIf(skipIfNoGoTrue())('reset de senha pelo link do e-mail', () => {
  const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!
  const anonKey = () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  let admin: SupabaseClient
  const criados: string[] = []

  const anon = () => createClient(url(), anonKey(), { auth: { persistSession: false } })
  const app = () =>
    createServerClient(url(), anonKey(), {
      cookies: {
        getAll: () => [...jar].map(([name, value]) => ({ name, value })),
        setAll: (l) => l.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
      },
    })

  async function usuario() {
    const email = `reset-recovery-${randomUUID()}@example.test`
    const { data, error } = await admin.auth.admin.createUser({ email, password: SENHA, email_confirm: true })
    if (error) throw error
    criados.push(data.user.id)
    return { email, id: data.user.id }
  }

  /** Mesmo caminho do app: pedido com PKCE, link do e-mail, código trocado no servidor. */
  async function entrarPeloLink(u: { email: string; id: string }) {
    jar.clear()
    const c = app()
    const pedido = await c.auth.resetPasswordForEmail(u.email, { redirectTo: APP })
    if (pedido.error) throw pedido.error
    const pg = new Client({
      connectionString: process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
    })
    await pg.connect()
    const { rows } = await pg
      .query('select token_hash from auth.one_time_tokens where user_id = $1', [u.id])
      .finally(() => pg.end())
    const res = await fetch(
      `${url()}/auth/v1/verify?token=${rows[0].token_hash}&type=recovery&redirect_to=${encodeURIComponent(APP)}`,
      { redirect: 'manual', headers: { apikey: anonKey() } },
    )
    const code = new URL(res.headers.get('location')!).searchParams.get('code')!
    const troca = await c.auth.exchangeCodeForSession(code)
    if (troca.error) throw troca.error
  }

  const entraCom = async (email: string, password: string) =>
    !(await anon().auth.signInWithPassword({ email, password })).error

  beforeAll(() => {
    admin = createClient(url(), process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  })
  afterEach(() => {
    vi.useRealTimers()
    jar.clear()
  })
  afterAll(async () => {
    for (const id of criados) await admin.auth.admin.deleteUser(id)
  })

  it('recuperação troca a senha, não serve de novo e encerra as outras sessões', async () => {
    const u = await usuario()
    const outra = anon()
    await outra.auth.signInWithPassword({ email: u.email, password: SENHA })
    await entrarPeloLink(u)
    expect(await hasRecoverySession()).toBe(true)

    expect(await resetPassword({ password: NOVA })).toEqual({ ok: true })

    expect(await entraCom(u.email, NOVA)).toBe(true)
    expect(await hasRecoverySession()).toBe(false)
    expect((await resetPassword({ password: 'Senha-outra-789' })).ok).toBe(false)
    expect(await entraCom(u.email, NOVA)).toBe(true)
    expect((await outra.auth.refreshSession()).error).not.toBeNull()
    // A sessão atual continua.
    expect((await app().auth.getUser()).data.user?.id).toBe(u.id)
  })

  it('sessão por senha não troca', async () => {
    const u = await usuario()
    await app().auth.signInWithPassword({ email: u.email, password: SENHA })
    expect(jar.size).toBeGreaterThan(0)
    expect(await hasRecoverySession()).toBe(false)
    expect((await resetPassword({ password: NOVA })).ok).toBe(false)
    expect(await entraCom(u.email, SENHA)).toBe(true)
  })

  it('recuperação velha não troca', async () => {
    const u = await usuario()
    await entrarPeloLink(u)
    // Renovar o token não renova o prazo: o carimbo do link continua o mesmo.
    expect((await app().auth.refreshSession()).error).toBeNull()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + (RECOVERY_MAX_AGE_SECONDS + 60) * 1000)
    expect(await hasRecoverySession()).toBe(false)
    expect((await resetPassword({ password: NOVA })).ok).toBe(false)
    vi.useRealTimers()
    expect(await entraCom(u.email, SENHA)).toBe(true)
  })
})
