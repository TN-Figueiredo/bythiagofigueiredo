// @vitest-environment jsdom
// Destino após o login, com os componentes reais dos pacotes (CMS e admin).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, fireEvent, waitFor, cleanup } from '@testing-library/react'

const nav = vi.hoisted(() => ({ query: '', idas: [] as string[] }))
const base = vi.hoisted(() => vi.fn(async (_i: unknown) => ({ ok: false as const, error: 'x' })))

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(nav.query),
  useRouter: () => ({ push: (u: string) => nav.idas.push(u), replace: (u: string) => nav.idas.push(u), refresh: () => {} }),
  usePathname: () => '/',
  redirect: (u: string) => {
    throw Object.assign(new Error('redirect'), { para: u })
  },
}))
vi.mock('next/headers', () => ({
  headers: async () => ({ get: () => null }),
  cookies: async () => ({ set: vi.fn() }),
}))
vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({ rpc: vi.fn(async () => ({ data: null, error: null })) })),
}))
vi.mock('@tn-figueiredo/auth-nextjs/actions', () => ({
  signInWithGoogle: (i: unknown) => base(i),
  forgotPassword: vi.fn(),
  resetPassword: vi.fn(async () => ({ ok: true })),
}))
vi.mock('../../lib/auth/has-recovery-session', () => ({
  hasRecoverySession: async () => true,
  getRecoverySession: async () => ({ userId: 'u1', recoveredAt: 1 }),
  createRequestAuthClient: async () => ({ auth: { signOut: async () => ({ error: null }) } }),
}))
vi.mock('../../lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({ auth: { admin: { updateUserById: async () => ({ error: null }) } } }),
}))

import AdminLoginPage from '../../src/app/admin/login/page'
import CmsLoginPage from '../../src/app/cms/login/page'
import CmsResetPage from '../../src/app/cms/reset/page'
import AdminResetPage from '../../src/app/admin/reset/page'
import { destinoSeguro } from '../../src/app/cms/login/destino'
import * as adminActions from '../../src/app/admin/login/actions'
import * as cmsActions from '../../src/app/cms/login/actions'

type Params = Record<string, string | string[]>
type Pagina = (p: { searchParams?: Promise<Params> }) => Promise<React.JSX.Element>

const AREAS = [
  { area: 'admin', Pagina: AdminLoginPage as unknown as Pagina, actions: adminActions, padrao: '/admin' },
  { area: 'cms', Pagina: CmsLoginPage as unknown as Pagina, actions: cmsActions, padrao: '/cms' },
]

const INTERNOS = ['/cms/blog?aba=rascunhos&p=2', '/signup/invite/abc', '/cms/blog?de=//x&q=a%20b#secao']

// Valores como chegam depois de decodificada a query.
const OUTROS = [
  'https://fora.example/x',
  '//fora.example',
  '/\\fora.example',
  '/\t/fora.example',
  '/a\nb',
  'javascript:alert(1)',
  'data:text/html,x',
  '',
  '@fora.example',
  'https://site.example@fora.example',
  '/.//fora.example',
  '/a/..//fora.example',
  '/%2e//fora.example',
]

const consultas = [
  ...OUTROS.map((v) => `next=${encodeURIComponent(v)}`),
  'next=%2F%5Cfora.example',
  'next=%2Fa&next=https%3A%2F%2Ffora.example',
  'next=https%3A%2F%2Ffora.example&next=%2Fa',
  'redirect=https%3A%2F%2Ffora.example',
]

/** Como o Next entrega a query à página (chave repetida vira lista). */
function paramsDe(query: string): Params {
  const q = new URLSearchParams(query)
  return Object.fromEntries(
    [...new Set(q.keys())].map((k) => [k, q.getAll(k).length > 1 ? q.getAll(k) : q.get(k)!]),
  )
}

/** Abre a página pela URL, seguindo o redirect do servidor quando houver. */
async function abrir(Pagina: Pagina, query: string) {
  nav.query = query
  try {
    return render(await Pagina({ searchParams: Promise.resolve(paramsDe(query)) }))
  } catch (e) {
    const para = (e as { para?: string }).para
    if (!para) throw e
    nav.query = para.split('?')[1] ?? ''
    return render(await Pagina({ searchParams: Promise.resolve(paramsDe(nav.query)) }))
  }
}

function preencher(container: HTMLElement) {
  fireEvent.change(container.querySelector('input[type=email]')!, { target: { value: 'a@b.example' } })
  fireEvent.change(container.querySelector('input[type=password]')!, { target: { value: 'uma-senha-qualquer' } })
  fireEvent.submit(container.querySelector('form')!)
}

beforeEach(() => {
  nav.idas = []
  base.mockClear()
  vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', '')
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example')
  vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ success: true, data: {} }) })))
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      origin: 'http://localhost',
      pathname: '/',
      get search() { return `?${nav.query}` },
      get href() { return 'http://localhost/' },
      set href(u: string) { nav.idas.push(u) },
      assign: (u: string) => nav.idas.push(u),
      replace: (u: string) => nav.idas.push(u),
    },
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe.each(AREAS)('destino após o login: $area', ({ Pagina, actions, padrao }) => {
  async function destinos(query: string) {
    const { container } = await abrir(Pagina, query)
    preencher(container)
    await waitFor(() => expect(nav.idas.length).toBeGreaterThan(0))
    const senha = nav.idas[0]
    cleanup()
    const segunda = await abrir(Pagina, query)
    fireEvent.click(segunda.getByText(/google/i))
    await waitFor(() => expect(base).toHaveBeenCalled())
    return { senha, google: (base.mock.calls[0]![0] as { redirectTo: string }).redirectTo }
  }

  it.each(INTERNOS)('mantém o caminho interno %s', async (destino) => {
    expect(await destinos(`next=${encodeURIComponent(destino)}`)).toEqual({ senha: destino, google: destino })
  })

  it.each(consultas)('usa o padrão com %j', async (query) => {
    expect(await destinos(query)).toEqual({ senha: padrao, google: padrao })
  })

  it.each(INTERNOS)('a action mantém %s', async (redirectTo) => {
    await actions.signInWithGoogle({ redirectTo })
    expect(base.mock.calls[0]![0]).toMatchObject({ redirectTo })
  })

  it.each([...OUTROS, undefined, ['/a'] as unknown as string])('a action usa o padrão com %j', async (redirectTo) => {
    await actions.signInWithGoogle({ redirectTo })
    expect(base.mock.calls[0]![0]).toMatchObject({ redirectTo: padrao })
  })
})

describe('página de login do admin', () => {
  it('conserva os outros parâmetros ao recarregar', async () => {
    await expect(
      (AdminLoginPage as unknown as Pagina)({
        searchParams: Promise.resolve({ next: '//fora.example', hint: 'a@b.example' }),
      }),
    ).rejects.toMatchObject({ para: '/admin/login?hint=a%40b.example' })
  })
})

describe('entrada incomum', () => {
  it.each(['/%', '/%zz?q=%', '/\uD800', '/ ', '/?', '/#', '/a/../b?x=1#y', '/:'])('não lança e mantém %j', (v) => {
    expect(destinoSeguro(v)).toBe(v)
  })
})

describe('página de nova senha do admin', () => {
  const abrirReset = (searchParams: Params) =>
    (AdminResetPage as unknown as Pagina)({ searchParams: Promise.resolve(searchParams) })

  it.each(['next', 'redirect'])('recarrega sem `%s` recusado e conserva o resto', async (chave) => {
    for (const valor of [...OUTROS, ['/a', '/b']]) {
      await expect(abrirReset({ [chave]: valor, hint: 'a' })).rejects.toMatchObject({ para: '/admin/reset?hint=a' })
    }
    await expect(abrirReset({ [chave]: '//fora.example' })).rejects.toMatchObject({ para: '/admin/reset' })
  })

  it('não recarrega sem parâmetro recusado', async () => {
    await expect(abrirReset({})).resolves.toBeTruthy()
    await expect(abrirReset({ next: '/admin', redirect: '/cms', hint: 'a' })).resolves.toBeTruthy()
  })
})

describe.each([
  ['cms', CmsResetPage as unknown as Pagina],
  ['admin', AdminResetPage as unknown as Pagina],
])('destino após trocar a senha no %s', (area, Reset) => {
  it('não vem da URL', async () => {
    nav.idas.length = 0
    nav.query = 'next=https%3A%2F%2Ffora.example&redirect=https%3A%2F%2Ffora.example'
    const { container } = render(await Reset({}))
    await waitFor(() => expect(container.querySelector('form')).not.toBeNull())
    const campos = container.querySelectorAll('input[type=password]')
    campos.forEach((c) => fireEvent.change(c, { target: { value: 'Uma-senha-qualquer-9!' } }))
    fireEvent.submit(container.querySelector('form')!)
    await waitFor(() => expect(nav.idas.length).toBeGreaterThan(0), { timeout: 5000 })
    expect(nav.idas.every((u) => u.startsWith(`/${area}`))).toBe(true)
  })
})
