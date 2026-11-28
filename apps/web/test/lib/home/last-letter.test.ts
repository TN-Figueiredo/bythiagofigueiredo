import { describe, it, expect, vi, beforeEach } from 'vitest'

const captureMessage = vi.fn()
vi.mock('@sentry/nextjs', () => ({ captureMessage: (...a: unknown[]) => captureMessage(...a), captureException: vi.fn() }))

type Result = { data: unknown; error: { message: string; code?: string } | null }

/** Builder encadeável que registra as chamadas e resolve (thenable) no resultado dado. */
function makeBuilder(result: Result, calls: Array<[string, unknown[]]>) {
  const b: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'order', 'limit', 'not', 'is', 'gt']) {
    b[m] = (...args: unknown[]) => { calls.push([m, args]); return b }
  }
  b.then = (res: (v: Result) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej)
  return b
}

async function load(result: Result) {
  const calls: Array<[string, unknown[]]> = []
  vi.resetModules()
  vi.doMock('../../../lib/supabase/service', () => ({
    getSupabaseServiceClient: () => ({ from: () => makeBuilder(result, calls) }),
  }))
  const mod = await import('../../../lib/home/last-letter')
  return { mod, calls }
}

describe('getHomeNewsletters', () => {
  beforeEach(() => { captureMessage.mockReset() })

  it('erro de leitura vira null e 1 Sentry com a tag do leitor', async () => {
    const { mod } = await load({ data: null, error: { message: 'boom', code: '42703' } })
    expect(await mod.getHomeNewsletters('site-1', 'pt-BR')).toBeNull()
    expect(captureMessage).toHaveBeenCalledTimes(1)
    expect(captureMessage.mock.calls[0]![1].tags.leitor).toBe('home: getHomeNewsletters')
  })

  it('nenhum tipo ativo vira [] sem Sentry', async () => {
    const { mod } = await load({ data: [], error: null })
    expect(await mod.getHomeNewsletters('site-1', 'pt-BR')).toEqual([])
    expect(captureMessage).not.toHaveBeenCalled()
  })

  it('filtra por site_id e is_internal e desempata por id; mapeia cadence_label', async () => {
    const row = { id: 'a', slug: 'a-slug', locale: 'pt-BR', name: 'A', tagline: null, cadence_label: 'semanal', color: '#fff' }
    const { mod, calls } = await load({ data: [row], error: null })
    const out = await mod.getHomeNewsletters('site-1', 'pt-BR')
    expect(out).toEqual([{ id: 'a', slug: 'a-slug', locale: 'pt-BR', name: 'A', tagline: null, cadence: 'semanal', color: '#fff' }])
    expect(calls).toContainEqual(['eq', ['site_id', 'site-1']])
    expect(calls).toContainEqual(['eq', ['locale', 'pt-BR']])
    expect(calls).toContainEqual(['eq', ['active', true]])
    expect(calls).toContainEqual(['eq', ['is_internal', false]])
    const orders = calls.filter(([m]) => m === 'order').map(([, a]) => a[0])
    expect(orders).toEqual(['sort_order', 'id'])
  })
})

describe('pickPrimaryNewsletter', () => {
  it('primeiro da lista, ou null', async () => {
    const { mod } = await load({ data: [], error: null })
    const n = { id: 'x', slug: 'x', name: 'X', tagline: null, cadence: null, color: '#000', locale: 'pt-BR' }
    expect(mod.pickPrimaryNewsletter([n, { ...n, id: 'y' }])).toBe(n)
    expect(mod.pickPrimaryNewsletter([])).toBeNull()
  })
})
