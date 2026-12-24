// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AuthApiError, AuthRetryableFetchError, AuthUnknownError } from '@supabase/supabase-js'

const exchange = vi.fn()
const { capture } = vi.hoisted(() => ({ capture: vi.fn() }))
vi.mock('../../src/lib/sentry-wrap', () => ({ captureServerActionError: capture }))
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [], set: vi.fn() }) }))
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({ auth: { exchangeCodeForSession: exchange } }),
}))

async function call(qs: string) {
  const { GET } = await import('../../src/app/auth/callback/route')
  const res = await GET(new Request(`https://site.test/auth/callback?${qs}`))
  return res.headers.get('location')
}

describe('auth/callback next', () => {
  beforeEach(() => exchange.mockReset().mockResolvedValue({ error: null }))

  it('aceita next relativo', async () => {
    expect(await call('code=x&next=/cms/reset')).toBe('https://site.test/cms/reset')
  })
  it('recusa //evil.com', async () => {
    const loc = await call('code=x&next=//evil.com')
    expect(new URL(loc!).origin).toBe('https://site.test')
    expect(loc).not.toContain('evil.com')
  })
  it('recusa https://evil', async () => {
    const loc = await call(`code=x&next=${encodeURIComponent('https://evil.com/x')}`)
    expect(new URL(loc!).origin).toBe('https://site.test')
    expect(loc).not.toContain('evil.com')
  })
  it('reset do CMS com link vencido vai à tela de reset, não ao login', async () => {
    exchange.mockResolvedValue({ error: new Error('x') })
    expect(await call('code=x&next=/cms/reset')).toBe('https://site.test/cms/reset')
  })
  it('reset do admin com link vencido vai à tela de reset do admin', async () => {
    exchange.mockResolvedValue({ error: new Error('x') })
    expect(await call('code=x&next=/admin/reset')).toBe('https://site.test/admin/reset')
  })
  it('erro do Google no CMS volta ao login do CMS', async () => {
    exchange.mockResolvedValue({ error: new Error('x') })
    expect(await call('code=x&next=/cms')).toBe('https://site.test/cms/login?error=oauth_exchange_failed')
  })
  it('erro do Google no admin volta ao login do admin', async () => {
    exchange.mockResolvedValue({ error: new Error('x') })
    expect(await call('code=x&next=/admin')).toBe('https://site.test/admin/login?error=oauth_exchange_failed')
  })

  it.each(['cms', 'admin'])('%s: link recusado pelo Auth (sem code) vai à tela de reset', async (area) => {
    expect(await call(`next=/${area}/reset&error_code=otp_expired`)).toBe(`https://site.test/${area}/reset`)
    expect(exchange).not.toHaveBeenCalled()
  })
  it.each([
    ['next=/cms&error=access_denied', '/cms/login'],
    ['next=/admin&error=access_denied', '/admin/login'],
    ['', '/cms/login'],
    ['next=/cms/outra/reset', '/cms/login'],
    [`next=${encodeURIComponent('https://evil.com/cms/reset')}`, '/cms/login'],
    [`next=${encodeURIComponent('//evil.com/admin/reset')}`, '/cms/login'],
  ])('sem code e fora dos resets conhecidos (%s) segue no login', async (qs, login) => {
    expect(await call(qs)).toBe(`https://site.test${login}?error=oauth_no_code`)
  })
})

describe('auth/callback sem resposta do Auth no link de recuperação', () => {
  const falhas: Array<[string, unknown]> = [
    ['rede', new AuthRetryableFetchError('fetch failed', 0)],
    ['503', new AuthRetryableFetchError('x', 503)],
    ['500', new AuthApiError('x', 500, 'unexpected_failure')],
    ['429', new AuthApiError('x', 429, 'over_request_rate_limit')],
    ['resposta ilegível', new AuthUnknownError('x', new Error('html'))],
  ]

  async function get(qs: string) {
    const { GET } = await import('../../src/app/auth/callback/route')
    return GET(new Request(`https://site.test/auth/callback?${qs}`))
  }

  describe.each(['cms', 'admin'])('%s', (area) => {
    it.each(falhas)('%s: mostra Sem conexão no próprio callback', async (_nome, error) => {
      exchange.mockReset().mockResolvedValue({ error })
      capture.mockClear()
      const res = await get(`code=segredo-123&next=/${area}/reset`)
      expect(res.status).toBe(503)
      expect(capture).toHaveBeenCalledTimes(1)
      expect(JSON.stringify(capture.mock.calls)).not.toContain('segredo-123')
      expect(JSON.stringify(capture.mock.calls)).not.toContain('site.test')
      expect(res.headers.get('location')).toBeNull()
      expect(res.headers.get('cache-control')).toBe('no-store')
      const html = await res.text()
      expect(html).toContain('Sem conexão. Tente de novo.')
      // href vazio: refaz este mesmo endereço, só no clique.
      expect(html).toMatch(/<a href="" autofocus[^>]*>Tentar de novo<\/a>/)
      expect(html).toContain(`href="/${area}/forgot"`)
      expect(html).toContain(`href="/${area}/login"`)
      expect(html).toContain('<meta name="referrer" content="no-referrer">')
      expect(html).not.toContain('não vale')
      expect(html).not.toContain('segredo-123')
      expect(html).not.toMatch(/<script|http-equiv="refresh"/i)
    })
  })

  it('código recusado pelo Auth continua indo à tela de reset', async () => {
    exchange.mockReset().mockResolvedValue({ error: new AuthApiError('x', 404, 'flow_state_not_found') })
    expect((await get('code=x&next=/cms/reset')).headers.get('location')).toBe('https://site.test/cms/reset')
  })
  it('login com Google sem resposta do Auth segue como antes', async () => {
    exchange.mockReset().mockResolvedValue({ error: new AuthRetryableFetchError('x', 503) })
    expect((await get('code=x&next=/cms')).headers.get('location')).toBe(
      'https://site.test/cms/login?error=oauth_exchange_failed',
    )
  })
})
