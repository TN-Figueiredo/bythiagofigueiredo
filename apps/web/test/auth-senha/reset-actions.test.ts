// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

const base = vi.fn()
const recuperacao = vi.fn()
const signOut = vi.fn()
const updateUserById = vi.fn()
const captura = vi.fn()
vi.mock('../../src/lib/sentry-wrap', () => ({ captureServerActionError: (...a: unknown[]) => captura(...a) }))
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [], set: vi.fn() }) }))
vi.mock('@tn-figueiredo/auth-nextjs/actions', () => ({ resetPassword: (i: unknown) => base(i) }))
vi.mock('../../lib/auth/has-recovery-session', () => ({
  getRecoverySession: () => recuperacao(),
  createRequestAuthClient: async () => ({ auth: { signOut } }),
}))
vi.mock('../../lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({ auth: { admin: { updateUserById } } }),
}))

import { resetPassword as cms } from '../../src/app/cms/reset/actions'
import { resetPassword as admin } from '../../src/app/admin/reset/actions'

const input = { password: 'Senha-nova-123' }

describe.each([
  ['cms', cms],
  ['admin', admin],
])('action de reset do %s', (_area, action) => {
  beforeEach(() => {
    base.mockReset().mockResolvedValue({ ok: true })
    recuperacao.mockReset().mockResolvedValue({ userId: 'u1', recoveredAt: 111 })
    signOut.mockReset().mockResolvedValue({ error: null })
    updateUserById.mockReset().mockResolvedValue({ error: null })
    captura.mockReset()
  })

  it('sem prova de recuperação não troca a senha', async () => {
    recuperacao.mockResolvedValue(null)
    expect(await action(input)).toMatchObject({ ok: false, error: expect.stringContaining('não vale mais') })
    expect(base).not.toHaveBeenCalled()
  })
  it('troca, marca a recuperação como usada e encerra as outras sessões', async () => {
    expect(await action(input)).toEqual({ ok: true })
    expect(base).toHaveBeenCalledWith(input)
    expect(updateUserById).toHaveBeenCalledWith('u1', { app_metadata: { recovery_used_at: 111 } })
    expect(signOut).toHaveBeenCalledWith({ scope: 'others' })
  })
  it('falha na troca não gasta a recuperação', async () => {
    base.mockResolvedValue({ ok: false, error: 'x' })
    expect(await action(input)).toEqual({ ok: false, error: 'x' })
    expect(updateUserById).not.toHaveBeenCalled()
    expect(signOut).not.toHaveBeenCalled()
  })
  it.each(['exceção', 'erro devolvido'])('falha ao marcar ou encerrar (%s) não vira "senha não trocada"', async (forma) => {
    const marcar = new Error('x')
    const encerrar = new Error('y')
    if (forma === 'exceção') {
      updateUserById.mockRejectedValue(marcar)
      signOut.mockRejectedValue(encerrar)
    } else {
      updateUserById.mockResolvedValue({ error: marcar })
      signOut.mockResolvedValue({ error: encerrar })
    }
    expect(await action(input)).toEqual({ ok: true })
    expect(captura).toHaveBeenCalledWith(marcar, { action: 'reset_password_mark_used' })
    expect(captura).toHaveBeenCalledWith(encerrar, { action: 'reset_password_sign_out_others' })
  })
  it('falha de rede ao conferir a sessão pede nova tentativa e não troca', async () => {
    const error = new Error('rede')
    recuperacao.mockRejectedValue(error)
    expect(await action(input)).toEqual({ ok: false, error: 'Sem conexão. Sua senha não foi alterada. Tente de novo.' })
    expect(base).not.toHaveBeenCalled()
    expect(captura).toHaveBeenCalledWith(error, { action: 'reset_password_check_session' })
  })
})
