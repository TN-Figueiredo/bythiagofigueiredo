// @vitest-environment node
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { NextRequest } from 'next/server'
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server'

/** Áreas /cms e /admin têm um só endereço: variantes com prefixo ou grafia diferente vão para ele. */

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@tn-figueiredo/cms/ring', () => ({
  SupabaseRingContext: class {
    getSiteByDomain(domain: string) {
      return Promise.resolve(domain === 'bythiagofigueiredo.com' || domain === 'dev.bythiagofigueiredo.com'
        ? { id: 'site-1', org_id: 'org-1', default_locale: 'pt-BR', domains: [domain], supported_locales: ['pt-BR', 'en'], name: 'x', slug: 'x', created_at: '', updated_at: '', cms_enabled: true }
        : null)
    }
  },
}))

beforeAll(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321')
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key-de-teste')
})
afterAll(() => vi.unstubAllEnvs())

const SITE = 'bythiagofigueiredo.com'

async function pedir(path: string, opts: { host?: string; method?: string; headers?: Record<string, string> } = {}) {
  const host = opts.host ?? SITE
  const { middleware } = await import('@/middleware')
  return middleware(new NextRequest(`https://${host}${path}`, { method: opts.method ?? 'GET', headers: { host, ...opts.headers } }))
}

function destino(res: Response): string | null {
  const alvo = res.headers.get('location')
  if (!alvo) return null
  const u = new URL(alvo)
  return `${u.pathname}${u.search}`
}

const VARIANTES: Array<[string, string]> = [
  ['/pt/cms', '/cms'],
  ['/pt/cms/', '/cms/'],
  ['/pt/cms/blog', '/cms/blog'],
  ['/pt/admin', '/admin'],
  ['/pt/admin/users?pagina=2&q=a%20b', '/admin/users?pagina=2&q=a%20b'],
  ['/PT/cms', '/cms'],
  ['/Pt/Admin/users', '/admin/users'],
  ['/pt-BR/cms', '/cms'],
  ['/pt-br/admin', '/admin'],
  ['/pt/CMS/blog', '/cms/blog'],
  ['/pt//cms', '/cms'],
  ['//cms', '/cms'],
  ['//pt///cms//blog', '/cms/blog'],
  ['/pt\\cms', '/cms'],
  ['/%63ms', '/cms'],
  ['/%61dmin/users', '/admin/users'],
  ['/pt/%63ms', '/cms'],
  ['/%70t/cms', '/cms'],
  ['/pt%2Fcms', '/cms'],
  ['/cms%2Fblog', '/cms/blog'],
  ['/pt/cms/blog/a%3Fb', '/cms/blog/a%3Fb'],
  ['/pt/cms/%ZZ', '/cms/%25ZZ'],
]

describe('endereço único de /cms e /admin', () => {
  it.each(VARIANTES)('%s vai para %s', async (path, esperado) => {
    const res = await pedir(path)
    expect(res.status).toBe(307)
    expect(destino(res)).toBe(esperado)
    expect(res.headers.get('x-middleware-rewrite')).toBeNull()
    expect(res.headers.get('x-middleware-next')).toBeNull()
  })

  const PEDIDOS: Array<[string, { method?: string; headers: Record<string, string> }]> = [
    ['RSC', { headers: { rsc: '1' } }],
    ['prefetch', { headers: { rsc: '1', 'next-router-prefetch': '1' } }],
    ['árvore de estado', { headers: { rsc: '1', 'next-router-state-tree': '%5B%22%22%5D' } }],
    ['POST de ação', { method: 'POST', headers: { 'next-action': 'abc' } }],
  ]
  it.each(PEDIDOS)('%s recebe o mesmo redirecionamento', async (_nome, opts) => {
    const res = await pedir('/pt/cms/blog?_rsc=x1', opts)
    expect(res.status).toBe(307)
    expect(destino(res)).toBe('/cms/blog?_rsc=x1')
  })

  it.each([['/cms', '/cms/login'], ['/admin', '/admin/login']])('o destino %s pede login em %s', async (path, login) => {
    const res = await pedir(path)
    expect(destino(res)?.split('?')[0]).toBe(login)
  })

  it('subdomínio sem site: redireciona e depois cai em /site-not-configured', async () => {
    const host = `outro.${SITE}`
    expect(destino(await pedir('/pt/cms', { host }))).toBe('/cms')
    expect((await pedir('/cms', { host })).headers.get('x-middleware-rewrite')).toContain('/site-not-configured')
  })

  it.each([
    [`go.${SITE}`, '/go/pt/cms'],
    [`dev.${SITE}`, '/dev/pt/cms'],
  ])('host %s não chega às áreas: %s', async (host, esperado) => {
    const res = await pedir('/pt/cms', { host })
    expect(new URL(res.headers.get('x-middleware-rewrite') ?? '').pathname).toBe(esperado)
  })

  it.each(VARIANTES)('%s: o destino não redireciona de novo, salvo para o login', async (path) => {
    const final = await pedir(destino(await pedir(path)) ?? '')
    expect([null, '/cms/login', '/admin/login']).toContain(destino(final)?.split('?')[0]?.replace(/\/$/, '') ?? null)
  })

  it.each([
    ['/pt/cms/..%2F..%2Fx', '/cms'],
    ['/pt/cms/..%2fblog', '/cms'],
    ['/pt/admin/a%2F.%2Fb?q=1', '/admin?q=1'],
    ['/pt/cms/a%2F%2E%2E', '/cms'],
    ['/pt/cms%5C..%5Cx', '/cms'],
  ])('segmento de ponto em %s devolve só a área', async (path, esperado) => {
    expect(destino(await pedir(path))).toBe(esperado)
  })

  it.each([
    '/pt/cmsx', '/pt/blog/admin', '/blog/cms', '/pt/oauth/consentimento-x',
    '/pt/pt/cms', '/%2563ms', '/pt/%2563ms',
  ])('%s não é redirecionado', async (path) => {
    expect((await pedir(path)).headers.get('location')).toBeNull()
  })
})

describe('matcher: terminação de arquivo não tira as áreas do middleware', () => {
  it('lista as duas áreas', async () => {
    const { config } = await import('@/middleware')
    expect(config.matcher).toContain('/cms/:path*')
    expect(config.matcher).toContain('/admin/:path*')
  })

  async function passa(url: string) {
    const { config } = await import('@/middleware')
    return unstable_doesMiddlewareMatch({ config, url })
  }

  it.each([
    '/cms/waitlists/x.png', '/cms/pipeline/topics/x.webp', '/admin/x.svg',
    '/pt/cms/waitlists/x.png', '/pt/admin/x.jpg', '/pt-BR/cms/x.gif', '/pt-BR/admin/x.jpeg',
  ])('%s passa pelo middleware', async (url) => {
    expect(await passa(url)).toBe(true)
  })

  it.each(['/logo.png', '/og-default.png', '/brand/x.svg', '/pt/blog/x.png'])('%s continua de fora', async (url) => {
    expect(await passa(url)).toBe(false)
  })
})
