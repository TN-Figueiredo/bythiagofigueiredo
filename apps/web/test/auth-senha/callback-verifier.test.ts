// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest'

// Sem mock do @supabase/ssr: o que se confere é o cookie do verificador do fluxo.
const jar = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => (value ? jar.set(name, value) : jar.delete(name)),
  }),
}))

describe('auth/callback e o verificador do fluxo', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it.each([
    ['rede', () => Promise.reject(new TypeError('fetch failed'))],
    ['503', async () => new Response('{}', { status: 503 })],
    ['429', async () => new Response('{"code":"over_request_rate_limit"}', { status: 429 })],
  ])('%s: o cookie fica e a nova tentativa usa o mesmo código e verificador', async (_nome, responder) => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://auth.test')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon')
    const corpos: string[] = []
    vi.stubGlobal('fetch', (_url: unknown, init?: RequestInit) => {
      corpos.push(String(init?.body))
      return responder()
    })
    jar.clear()
    jar.set('sb-auth-auth-token-code-verifier', 'verificador/recovery')

    const { GET } = await import('../../src/app/auth/callback/route')
    const chamar = () => GET(new Request('https://site.test/auth/callback?code=abc&next=/cms/reset'))
    expect((await chamar()).status).toBe(503)
    expect(jar.get('sb-auth-auth-token-code-verifier')).toBe('verificador/recovery')
    expect((await chamar()).status).toBe(503)
    expect(corpos).toHaveLength(2)
    expect(corpos[1]).toBe(corpos[0])
    expect(corpos[0]).toContain('"auth_code":"abc"')
    expect(corpos[0]).toContain('"code_verifier":"verificador"')
  })
})
