// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

const requireSiteScope = vi.fn()
const getSiteContext = vi.fn()

vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: (args: unknown) => requireSiteScope(args),
}))
vi.mock('@/lib/cms/site-context', () => ({ getSiteContext: () => getSiteContext() }))

import { GET } from '../../src/app/api/giphy/route'

const fetchMock = vi.fn()
const call = (query = '') => GET(new NextRequest(`http://localhost/api/giphy${query}`))
const upstream = () => new URL(fetchMock.mock.calls[0]![0] as string)

describe('GET /api/giphy', () => {
  beforeEach(() => {
    requireSiteScope.mockReset().mockResolvedValue({ ok: true })
    getSiteContext.mockReset().mockResolvedValue({ siteId: 'site-1' })
    fetchMock.mockReset().mockImplementation(async () => new Response(JSON.stringify({ data: [] })))
    vi.stubGlobal('fetch', fetchMock)
    delete process.env.GIPHY_API_KEY
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    delete process.env.GIPHY_API_KEY
  })

  it('401 sem permissão de edição, sem chamar o serviço externo', async () => {
    requireSiteScope.mockResolvedValue({ ok: false, reason: 'unauthenticated' })
    const res = await call()
    expect(res.status).toBe(401)
    expect(requireSiteScope).toHaveBeenCalledWith({ area: 'cms', siteId: 'site-1', mode: 'edit' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('401 quando o site não é resolvido', async () => {
    getSiteContext.mockRejectedValue(new Error('no site'))
    expect((await call()).status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    ['', '12'],
    ['?limit=12', '12'],
    ['?limit=0', '12'],
    ['?limit=-5', '1'],
    ['?limit=999', '50'],
    ['?limit=7.9', '7'],
    ['?limit=abc', '12'],
    ['?limit=1%26rating%3Dr', '12'],
  ])('limit de "%s" vira %s', async (query, expected) => {
    await call(query)
    expect(upstream().searchParams.getAll('limit')).toEqual([expected])
    expect(upstream().searchParams.getAll('rating')).toEqual(['g'])
  })

  it('usa GIPHY_API_KEY quando existe', async () => {
    process.env.GIPHY_API_KEY = 'chave-de-teste'
    await call('?q=gato')
    expect(upstream().searchParams.get('api_key')).toBe('chave-de-teste')
    expect(upstream().searchParams.get('q')).toBe('gato')
  })

  it('sem a variável continua com a chave atual', async () => {
    await call()
    // Só o tamanho: a falha não pode imprimir o valor.
    expect((upstream().searchParams.get('api_key') ?? '').length).toBeGreaterThan(0)
  })
})
