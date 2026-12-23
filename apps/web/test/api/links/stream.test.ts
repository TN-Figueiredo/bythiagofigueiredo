// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { linksAuth, resetLinksAuth } from '../../helpers/links-auth-mocks'

vi.mock('@tn-figueiredo/auth-nextjs/server', async () => (await import('../../helpers/links-auth-mocks')).authModuleMock)
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }))
vi.mock('../../../lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({ from: linksAuth.from }),
}))

import { GET, maxDuration } from '../../../src/app/api/links/[id]/stream/route'

const call = (headers: Record<string, string> = {}) =>
  GET(new Request('http://localhost/api/links/link-1/stream', { headers }), {
    params: Promise.resolve({ id: 'link-1' }),
  })

const tablesRead = () => linksAuth.from.mock.calls.map((c) => c[0])

function signIn(sites: string[] = ['site-1']) {
  linksAuth.signedIn = true
  linksAuth.allowedSites = new Set(sites)
}

describe('GET /api/links/[id]/stream', () => {
  beforeEach(() => resetLinksAuth())
  afterEach(() => vi.useRealTimers())

  it('401 sem sessão, mesmo com x-site-id, sem ler o banco', async () => {
    const res = await call({ 'x-site-id': 'site-1' })
    expect(res.status).toBe(401)
    expect(linksAuth.from).not.toHaveBeenCalled()
    await res.body?.cancel()
  })

  it('sem permissão no site dono responde igual a link inexistente', async () => {
    signIn(['site-2'])
    const denied = await call({ 'x-site-id': 'site-1' })
    expect(tablesRead()).not.toContain('link_clicks')
    linksAuth.link = null
    const missing = await call({ 'x-site-id': 'site-1' })
    expect(denied.status).toBe(404)
    expect(missing.status).toBe(404)
    expect(await denied.text()).toBe(await missing.text())
  })

  it('pergunta a permissão de ver o site do link, não o do header', async () => {
    signIn()
    const res = await call({ 'x-site-id': 'site-2' })
    expect(res.status).toBe(200)
    expect(linksAuth.requireSiteScope).toHaveBeenCalledWith({ area: 'cms', siteId: 'site-1', mode: 'view' })
    await res.body!.cancel()
  })

  it('entrega os cliques como SSE a quem pode ver', async () => {
    signIn()
    linksAuth.clicks = [{ id: 'click-1', clicked_at: new Date().toISOString() }]
    const res = await call()
    expect(res.headers.get('content-type')).toBe('text/event-stream')
    expect(res.headers.get('cache-control')).toBe('no-cache')
    const reader = res.body!.getReader()
    const { value } = await reader.read()
    expect(new TextDecoder().decode(value)).toContain('click-1')
    await reader.cancel()
  })

  it('503 quando o banco falha ao buscar o link', async () => {
    signIn()
    linksAuth.linkError = { code: '57P01', message: 'terminating connection' }
    const res = await call()
    expect(res.status).toBe(503)
    expect(tablesRead()).not.toContain('link_clicks')
  })

  it('404 quando o id não é um uuid', async () => {
    signIn()
    linksAuth.linkError = { code: '22P02', message: 'invalid input syntax for type uuid' }
    expect((await call()).status).toBe(404)
  })

  it('encerra a conexão antes do limite da função, mesmo com cliques chegando', async () => {
    vi.useFakeTimers()
    signIn()
    const res = await call()
    const text = res.text()
    let done = false
    void text.then(() => { done = true })
    for (let i = 0; i < 25; i++) {
      linksAuth.clicks.push({ id: `c-${i}`, clicked_at: new Date().toISOString() })
      await vi.advanceTimersByTimeAsync(10_000)
    }
    expect(done).toBe(true)
    expect(await text).toContain('event: timeout')
    expect(maxDuration).toBe(300)
  })
})
