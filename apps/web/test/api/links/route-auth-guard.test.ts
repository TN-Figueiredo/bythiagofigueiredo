// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { linksAuth, resetLinksAuth } from '../../helpers/links-auth-mocks'

vi.mock('@tn-figueiredo/auth-nextjs/server', async () => (await import('../../helpers/links-auth-mocks')).authModuleMock)
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }))
vi.mock('../../../lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({ from: linksAuth.from }),
}))

/**
 * Rotas sob `api/links` que são públicas DE PROPÓSITO: caminho relativo → motivo.
 * Hoje nenhuma (o redirecionamento público vive em `/go/[code]`, fora daqui).
 */
const PUBLIC_ROUTES: Record<string, string> = {}

const ROOT = resolve(__dirname, '../../../src/app/api/links')
const routes = (readdirSync(ROOT, { recursive: true }) as string[])
  .filter((p) => /(^|\/)route\.tsx?$/.test(p))
  .sort()
const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']

describe('toda rota sob api/links exige sessão', () => {
  beforeEach(() => resetLinksAuth())

  it('encontra as rotas e a lista de públicas não tem entrada morta', () => {
    expect(routes.length).toBeGreaterThan(0)
    for (const [path, reason] of Object.entries(PUBLIC_ROUTES)) {
      expect(routes).toContain(path)
      expect(reason.trim()).not.toBe('')
    }
  })

  it.each(routes.filter((r) => !(r in PUBLIC_ROUTES)))('%s recusa anônimo sem ler o banco', async (route) => {
    const mod = (await import(/* @vite-ignore */ join(ROOT, route))) as Record<string, unknown>
    const handlers = METHODS.filter((m) => typeof mod[m] === 'function')
    expect(handlers.length).toBeGreaterThan(0)
    for (const method of handlers) {
      const handler = mod[method] as (req: Request, ctx: unknown) => Promise<Response>
      const res = await handler(
        new Request('http://localhost/api/links/x', { method, headers: { 'x-site-id': 'site-1' } }),
        { params: Promise.resolve({ id: 'link-1' }) },
      )
      await res.body?.cancel()
      expect(`${method} ${res.status}`).toBe(`${method} 401`)
    }
    expect(linksAuth.from).not.toHaveBeenCalled()
  })

  it.each(routes.filter((r) => !(r in PUBLIC_ROUTES)))('%s recusa quem não pode ver o site do link', async (route) => {
    linksAuth.signedIn = true
    const mod = (await import(/* @vite-ignore */ join(ROOT, route))) as Record<string, unknown>
    const handlers = METHODS.filter((m) => typeof mod[m] === 'function')
    expect(handlers.length).toBeGreaterThan(0)
    for (const method of handlers) {
      const handler = mod[method] as (req: Request, ctx: unknown) => Promise<Response>
      const res = await handler(
        new Request('http://localhost/api/links/x', { method, headers: { 'x-site-id': 'site-1' } }),
        { params: Promise.resolve({ id: 'link-1' }) },
      )
      await res.body?.cancel()
      expect(`${method} ${res.status}`).toBe(`${method} 404`)
    }
    expect(linksAuth.from.mock.calls.map((c) => c[0])).not.toContain('link_clicks')
  })
})
