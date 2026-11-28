import { describe, it, expect, vi, beforeEach } from 'vitest'

// Cliente de serviço roteirizado: a 1ª operação da cadeia (select/update/delete) decide o resultado.
type Scenario = { write: { data: unknown; error: { message: string } | null } }
let scenario: Scenario

function makeChain() {
  let op: 'select' | 'update' | 'delete' | null = null
  let single = false
  const handler: ProxyHandler<Record<string, unknown>> = {
    get(_t, prop: string) {
      if (prop === 'then') {
        return (resolve?: (v: unknown) => void) => {
          if (op === 'select' && single) return resolve?.({ data: { status: 'draft', site_id: 'site-1', id: 'type-1' }, error: null })
          return resolve?.(scenario.write)
        }
      }
      if (prop === 'single' || prop === 'maybeSingle') return () => { single = true; return new Proxy({}, handler) }
      if (prop === 'select' || prop === 'update' || prop === 'delete') {
        return () => { if (op === null) op = prop; return new Proxy({}, handler) }
      }
      if (prop === 'storage') return { from: () => ({ list: async () => ({ data: [], error: null }), remove: async () => ({ error: null }) }) }
      return () => new Proxy({}, handler)
    },
  }
  return new Proxy({}, handler)
}

const revalidateTag = vi.fn()

vi.mock('@/lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({
    from: () => makeChain(),
    storage: { from: () => ({ list: async () => ({ data: [], error: null }), remove: async () => ({ error: null }) }) },
  }),
}))
vi.mock('@/lib/cms/site-context', () => ({
  getSiteContext: () => Promise.resolve({ siteId: 'site-1', orgId: 'org-1' }),
}))
vi.mock('@/lib/cms/auth-guards', () => ({
  requireSiteAdminForRow: () => Promise.resolve({ siteId: 'site-1' }),
  requireSiteAdminScope: () => Promise.resolve({ ok: true, user: { id: 'user-1' } }),
  siteAdminOnlyMessage: (acao: string) => `Só quem administra o site pode ${acao}.`,
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: () => Promise.resolve({ ok: true }),
  createServerClient: vi.fn().mockReturnValue({ auth: { getUser: () => Promise.resolve({ data: { user: { id: 'user-1', email: 'test@test.com' } } }) } }),
}))
vi.mock('next/cache', () => ({
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: (...a: unknown[]) => revalidateTag(...a),
}))
vi.mock('next/headers', () => ({ cookies: () => Promise.resolve({ getAll: () => [], set: vi.fn() }) }))
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({ auth: { getUser: () => Promise.resolve({ data: { user: { id: 'user-1', email: 'test@test.com' } } }) } }),
}))
vi.mock('@react-email/render', () => ({ render: vi.fn().mockResolvedValue('<html>test</html>') }))
vi.mock('@/emails/newsletter', () => ({ Newsletter: vi.fn().mockReturnValue(null) }))
vi.mock('@/lib/email/service', () => ({ getEmailService: () => ({ send: vi.fn().mockResolvedValue({ ok: true }) }) }))
vi.mock('@/lib/newsletter/email-sanitizer', () => ({ sanitizeForEmail: vi.fn().mockReturnValue('<p>x</p>') }))

import { deleteEdition, reassignEditionType } from '@/app/cms/(authed)/newsletters/actions'

const homeCalls = () => revalidateTag.mock.calls.filter(([tag]) => tag === 'home-latest-edition')

describe('invalidação de home-latest-edition nas actions de edição', () => {
  beforeEach(() => { revalidateTag.mockClear() })

  describe('deleteEdition', () => {
    it('sucesso → 1 chamada com { expire: 0 }', async () => {
      scenario = { write: { data: [{ id: 'ed-1' }], error: null } }
      expect((await deleteEdition('ed-1')).ok).toBe(true)
      expect(homeCalls()).toEqual([['home-latest-edition', { expire: 0 }]])
    })
    it('STATE_CHANGED → 0 chamadas', async () => {
      scenario = { write: { data: [], error: null } }
      expect((await deleteEdition('ed-1')).ok).toBe(false)
      expect(homeCalls()).toHaveLength(0)
    })
    it('erro → 0 chamadas', async () => {
      scenario = { write: { data: null, error: { message: 'boom' } } }
      expect((await deleteEdition('ed-1')).ok).toBe(false)
      expect(homeCalls()).toHaveLength(0)
    })
  })

  describe('reassignEditionType', () => {
    it('sucesso → 1 chamada com { expire: 0 }', async () => {
      scenario = { write: { data: [{ id: 'ed-1' }], error: null } }
      expect((await reassignEditionType('ed-1', null)).ok).toBe(true)
      expect(homeCalls()).toEqual([['home-latest-edition', { expire: 0 }]])
    })
    it('STATE_CHANGED → 0 chamadas', async () => {
      scenario = { write: { data: [], error: null } }
      expect((await reassignEditionType('ed-1', null)).ok).toBe(false)
      expect(homeCalls()).toHaveLength(0)
    })
    it('erro → 0 chamadas', async () => {
      scenario = { write: { data: null, error: { message: 'boom' } } }
      expect((await reassignEditionType('ed-1', null)).ok).toBe(false)
      expect(homeCalls()).toHaveLength(0)
    })
  })
})
