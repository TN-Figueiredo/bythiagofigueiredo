import { describe, it, expect, vi, beforeEach } from 'vitest'

const capture = vi.fn()

interface Call { table: string; eq: Array<[string, unknown]> }

function setup(opts: { handles?: Array<{ handle: string }>; error?: { message: string; code?: string } | null }) {
  const calls: Call[] = []
  const cacheCalls: Array<{ keys: string[]; tags: string[] }> = []
  vi.doMock('@sentry/nextjs', () => ({ captureMessage: (...a: unknown[]) => capture(...a) }))
  // Cache que guarda só o que não lançou (como o unstable_cache real), por chave de argumentos.
  vi.doMock('next/cache', () => ({
    unstable_cache: <A extends unknown[], R>(fn: (...a: A) => Promise<R>, keys: string[], o: { tags?: string[] }) => {
      cacheCalls.push({ keys, tags: o.tags ?? [] })
      const memo = new Map<string, R>()
      return async (...args: A): Promise<R> => {
        const k = JSON.stringify(args)
        if (memo.has(k)) return memo.get(k) as R
        const v = await fn(...args)
        memo.set(k, v)
        return v
      }
    },
  }))
  vi.doMock('@/lib/supabase/service', () => ({
    getSupabaseServiceClient: () => ({
      from: (table: string) => {
        const call: Call = { table, eq: [] }
        calls.push(call)
        const b: Record<string, unknown> = {}
        b.select = () => b
        b.eq = (c: string, v: unknown) => { call.eq.push([c, v]); return b }
        b.order = () => b
        b.single = async () => ({
          data: {
            id: 'site-1', name: 'T', slug: 'bythiagofigueiredo', primary_domain: 'x.com',
            default_locale: 'pt-BR', supported_locales: ['pt-BR', 'en'], identity_type: 'person',
            primary_color: '#000', logo_url: null, twitter_handle: null, seo_default_og_image: null,
          },
          error: null,
        })
        b.then = (r: (v: unknown) => unknown, j: (e: unknown) => unknown) => {
          const showcaseOnly = call.eq.some(([c, v]) => c === 'showcase' && v === true)
          const rows = showcaseOnly ? opts.handles ?? [] : [{ handle: 'NAO-VITRINE' }]
          return Promise.resolve(opts.error ? { data: null, error: opts.error } : { data: rows, error: null }).then(r, j)
        }
        return b
      },
    }),
  }))
  return { calls, cacheCalls }
}

async function sameAs(): Promise<string[]> {
  const { getSiteSeoConfig } = await import('@/lib/seo/config')
  const c = await getSiteSeoConfig('site-1', 'x.com')
  return c.personIdentity!.sameAs
}

describe('getSiteSeoConfig + canais vitrine do YouTube', () => {
  beforeEach(() => { vi.resetModules(); capture.mockClear() })

  it('JSON-LD lista os handles dos canais showcase, e só eles', async () => {
    const { calls } = setup({ handles: [{ handle: 'pt' }, { handle: 'en' }] })
    const s = await sameAs()
    expect(s).toContain('https://www.youtube.com/@pt')
    expect(s).toContain('https://www.youtube.com/@en')
    expect(s.some((u) => u.includes('NAO-VITRINE'))).toBe(false)
    const ch = calls.find((c) => c.table === 'youtube_channels')!
    expect(ch.eq).toContainEqual(['showcase', true])
    expect(ch.eq).toContainEqual(['site_id', 'site-1'])
  })

  it("'@x' e 'x' → https://www.youtube.com/@x, sem duplicar", async () => {
    setup({ handles: [{ handle: '@x' }, { handle: 'x' }] })
    const s = await sameAs()
    expect(s.filter((u) => u === 'https://www.youtube.com/@x')).toHaveLength(1)
    expect(s.some((u) => u.includes('@@'))).toBe(false)
  })

  it('mantém instagram e github do perfil e não traz mais YouTube fixo', async () => {
    setup({ handles: [] })
    const s = await sameAs()
    expect(s.some((u) => u.includes('instagram.com'))).toBe(true)
    expect(s.some((u) => u.includes('github.com'))).toBe(true)
    expect(s.some((u) => u.includes('youtube.com'))).toBe(false)
  })

  it('a leitura dos handles leva a tag youtube (trocar a vitrine invalida o JSON-LD)', async () => {
    const { cacheCalls } = setup({ handles: [{ handle: 'pt' }] })
    await sameAs()
    const withYt = cacheCalls.filter((c) => c.tags.includes('youtube'))
    expect(withYt.length).toBeGreaterThan(0)
    expect(withYt.every((c) => c.tags.includes('seo-config'))).toBe(true)
  })

  it('erro da consulta → sameAs sem YouTube, Sentry error, e não guarda o vazio', async () => {
    const { calls } = setup({ error: { message: 'boom', code: '42501' } })
    const s = await sameAs()
    expect(s.some((u) => u.includes('youtube.com'))).toBe(false)
    expect(s.some((u) => u.includes('github.com'))).toBe(true)
    expect(capture).toHaveBeenCalledTimes(1)
    expect(capture.mock.calls[0][0]).toMatch(/seo: handles do YouTube/)
    expect(capture.mock.calls[0][1]).toMatchObject({ level: 'error', extra: { code: '42501' } })
    await sameAs()
    expect(calls.filter((c) => c.table === 'youtube_channels')).toHaveLength(2)
  })

  it('canal vitrine sem handle é ignorado', async () => {
    setup({ handles: [{ handle: '' }, { handle: 'ok' }] })
    const s = await sameAs()
    expect(s.filter((u) => u.includes('youtube.com'))).toEqual(['https://www.youtube.com/@ok'])
  })

  it('site com identidade de organização também recebe os canais vitrine', async () => {
    setup({ handles: [{ handle: 'org' }] })
    vi.doMock('@/lib/seo/identity-profiles', () => ({
      getIdentityProfile: () => ({
        type: 'organization', name: 'O', legalName: 'O', logoUrl: 'https://x/l.png', founderName: 'F',
        sameAs: ['https://github.com/o'],
      }),
    }))
    const { getSiteSeoConfig } = await import('@/lib/seo/config')
    const c = await getSiteSeoConfig('site-1', 'x.com')
    expect(c.personIdentity).toBeNull()
    expect(c.orgIdentity!.sameAs).toEqual(['https://github.com/o', 'https://www.youtube.com/@org'])
  })

  it('getSiteSeoConfig continua devolvendo a config (cache() do React não muda o resultado)', async () => {
    vi.doUnmock('@/lib/seo/identity-profiles')
    setup({ handles: [{ handle: 'pt' }] })
    const a = await sameAs()
    const b = await sameAs()
    expect(b).toEqual(a)
  })
})
