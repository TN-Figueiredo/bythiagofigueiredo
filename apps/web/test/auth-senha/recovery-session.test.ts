// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

const getSession = vi.fn()
const getUser = vi.fn()
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [], set: vi.fn() }) }))
vi.mock('@tn-figueiredo/auth-nextjs', () => ({
  createServerClient: () => ({ auth: { getSession, getUser } }),
}))

import { hasRecoverySession, RECOVERY_MAX_AGE_SECONDS } from '../../lib/auth/has-recovery-session'

const agora = () => Math.floor(Date.now() / 1000)
function sessao(amr: Array<{ method: string; timestamp: number }>, appMetadata: Record<string, unknown> = {}) {
  const corpo = Buffer.from(JSON.stringify({ amr })).toString('base64url')
  getSession.mockResolvedValue({ data: { session: { access_token: `h.${corpo}.s` } }, error: null })
  getUser.mockResolvedValue({ data: { user: { id: 'u1', app_metadata: appMetadata } }, error: null })
  return `h.${corpo}.s`
}

describe('hasRecoverySession', () => {
  beforeEach(() => {
    getSession.mockReset()
    getUser.mockReset()
  })

  it('aceita recuperação recente e valida o mesmo token que lê', async () => {
    const token = sessao([{ method: 'recovery', timestamp: agora() }])
    expect(await hasRecoverySession()).toBe(true)
    expect(getUser).toHaveBeenCalledWith(token)
  })
  it.each(['password', 'magiclink', 'otp', 'oauth', 'email/signup'])('recusa sessão por %s', async (method) => {
    sessao([{ method, timestamp: agora() }])
    expect(await hasRecoverySession()).toBe(false)
  })
  it('recusa recuperação velha', async () => {
    sessao([{ method: 'recovery', timestamp: agora() - RECOVERY_MAX_AGE_SECONDS - 5 }])
    expect(await hasRecoverySession()).toBe(false)
  })
  it('recusa recuperação já usada e aceita uma posterior', async () => {
    const t = agora() - 30
    sessao([{ method: 'recovery', timestamp: t }], { recovery_used_at: t })
    expect(await hasRecoverySession()).toBe(false)
    sessao([{ method: 'recovery', timestamp: t + 10 }], { recovery_used_at: t })
    expect(await hasRecoverySession()).toBe(true)
  })
  it('recusa quando o servidor de Auth não valida o token', async () => {
    sessao([{ method: 'recovery', timestamp: agora() }])
    getUser.mockResolvedValue({ data: { user: null }, error: new Error('x') })
    expect(await hasRecoverySession()).toBe(false)
  })
  it('recusa sem sessão', async () => {
    getSession.mockResolvedValue({ data: { session: null }, error: null })
    expect(await hasRecoverySession()).toBe(false)
    expect(getUser).not.toHaveBeenCalled()
  })
})
