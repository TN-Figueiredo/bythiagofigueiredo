// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { linksAuth, resetLinksAuth } from '../helpers/links-auth-mocks'

vi.mock('@tn-figueiredo/auth-nextjs/server', async () => (await import('../helpers/links-auth-mocks')).authModuleMock)
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }))
vi.mock('../../lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({ from: linksAuth.from }),
}))

import { GET } from '../../src/app/api/links/[id]/pulse/route'

const call = (id = 'link-1') =>
  GET(new Request(`http://localhost/api/links/${id}/pulse`), { params: Promise.resolve({ id }) })

describe('links pulse SSE route', () => {
  beforeEach(() => resetLinksAuth())
  afterEach(() => vi.useRealTimers())

  function signIn() {
    linksAuth.signedIn = true
    linksAuth.allowedSites = new Set(['site-1'])
  }

  it('cancelar a conexão não deixa timer pendente', async () => {
    vi.useFakeTimers()
    signIn()
    const res = await call()
    await res.body!.cancel()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('encerra a conexão antes do limite da função', async () => {
    vi.useFakeTimers()
    signIn()
    const res = await call()
    let done = false
    const text = res.text().then((t) => {
      done = true
      return t
    })
    await vi.advanceTimersByTimeAsync(250_000)
    expect(done).toBe(true)
    expect(await text).toContain('event: timeout')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('404 para quem não pode ver o site do link', async () => {
    linksAuth.signedIn = true
    const res = await call()
    expect(res.status).toBe(404)
  })

  it('entrega o evento SSE inicial a quem pode ver', async () => {
    linksAuth.signedIn = true
    linksAuth.allowedSites = new Set(['site-1'])
    const res = await call()

    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('text/event-stream')
    expect(res.headers.get('Cache-Control')).toBe('no-cache, no-transform')
    expect(res.headers.get('X-Accel-Buffering')).toBe('no')

    const reader = res.body!.getReader()
    const { value } = await reader.read()
    const text = new TextDecoder().decode(value)
    expect(text.startsWith('data: ')).toBe(true)
    expect(text.endsWith('\n\n')).toBe(true)
    const parsed = JSON.parse(text.replace('data: ', '').trim())
    expect(parsed).toMatchObject({ linkId: 'link-1', clicks: 0 })
    expect(typeof parsed.ts).toBe('number')
    await reader.cancel()
  })
})
