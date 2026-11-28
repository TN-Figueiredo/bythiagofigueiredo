import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToString } from 'react-dom/server'

// unstable_cache que guarda por keyParts + args (sobrescreve o alias de test/__stubs__/next-cache.ts)
const store = vi.hoisted(() => ({ map: new Map<string, unknown>() }))
vi.mock('next/cache', () => ({
  unstable_cache:
    <T extends (...a: never[]) => Promise<unknown>>(fn: T, keyParts: string[] = []) =>
    async (...args: unknown[]) => {
      const key = keyParts.join('/') + JSON.stringify(args)
      if (store.map.has(key)) return store.map.get(key)
      const v = await fn(...(args as never[]))
      store.map.set(key, v)
      return v
    },
  revalidatePath: () => {},
  revalidateTag: () => {},
}))

const fromSpy = vi.hoisted(() => ({ fn: vi.fn() }))
vi.mock('../../../lib/supabase/service', () => ({ getSupabaseServiceClient: () => ({ from: fromSpy.fn }) }))
vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: () => ({ from: fromSpy.fn }) }))
vi.mock('../../../lib/cms/site-context', () => ({ getSiteContext: async () => ({ siteId: 's1' }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn(), captureException: vi.fn() }))

import { HomePage } from '../../../src/app/(public)/components/home/home-page'

/** Builder encadeável: qualquer método devolve ele mesmo; `await` dá lista vazia, `maybeSingle` dá null. */
function chain(): unknown {
  const handler: ProxyHandler<object> = {
    get(_t, prop) {
      if (prop === 'then') return (res: (v: unknown) => void) => res({ data: [], error: null, count: 0 })
      if (prop === 'maybeSingle' || prop === 'single') return () => Promise.resolve({ data: null, error: null })
      return () => proxy
    },
  }
  const proxy: unknown = new Proxy({}, handler)
  return proxy
}

beforeEach(() => {
  store.map = new Map()
  fromSpy.fn.mockReset()
  fromSpy.fn.mockImplementation(() => chain())
})

describe('HomePage com cache quente', () => {
  it('2ª renderização não vai ao banco', async () => {
    const props = { locale: 'pt-BR' as const, siteId: 's1', action: vi.fn() }
    renderToString(await HomePage(props))
    expect(fromSpy.fn.mock.calls.length).toBeGreaterThan(0)
    fromSpy.fn.mockClear()
    renderToString(await HomePage(props))
    expect(fromSpy.fn).not.toHaveBeenCalled()
  })
})
