// getBestTimes roda com o cliente de serviço (bypassa RLS): a separação entre sites
// depende do filtro por site_id na própria consulta.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const SITE_A = '00000000-0000-4000-a000-00000000000a'
const SITE_B = '00000000-0000-4000-a000-00000000000b'
const CONN_A = '00000000-0000-4000-a000-0000000000a1'
const CONN_B = '00000000-0000-4000-a000-0000000000b1'

const ctx = vi.hoisted(() => ({ siteId: '', client: vi.fn() }))

vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: ctx.client }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({
  getSiteContext: vi.fn(async () => ({ siteId: ctx.siteId, orgId: 'org-1', defaultLocale: 'pt-BR' })),
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: vi.fn().mockResolvedValue({ ok: true, user: { id: 'user-1' } }),
}))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import { getBestTimes } from '@/lib/social/actions/content'

const TABLES: Record<string, Array<Record<string, unknown>>> = {
  sites: [
    { id: SITE_A, social_defaults: { best_times: { youtube: ['10:00'] } } },
    { id: SITE_B, social_defaults: { best_times: { facebook: ['11:00'] } } },
  ],
  social_connections: [
    { id: CONN_A, site_id: SITE_A, provider: 'youtube' },
    { id: CONN_B, site_id: SITE_B, provider: 'facebook' },
  ],
}

/** Cliente que aplica de verdade `eq` e `in` sobre as linhas dos dois sites. */
function fakeClient() {
  return {
    from(table: string) {
      let rows = TABLES[table] ?? []
      const query = {
        select: () => query,
        eq: (col: string, value: unknown) => {
          rows = rows.filter((r) => r[col] === value)
          return query
        },
        in: (col: string, values: unknown[]) => {
          rows = rows.filter((r) => values.includes(r[col]))
          return query
        },
        single: async () => ({ data: rows[0] ?? null, error: null }),
        then: (resolve: (v: unknown) => void) => resolve({ data: rows, error: null }),
      }
      return query
    },
  }
}

beforeEach(() => {
  ctx.siteId = SITE_A
  ctx.client.mockImplementation(fakeClient)
})

describe('getBestTimes — separação por site', () => {
  it('conexão de outro site não revela o provider', async () => {
    expect(await getBestTimes([CONN_B])).toEqual({ ok: true, data: {} })
  })

  it('numa lista mista só voltam as conexões do site do contexto', async () => {
    expect(await getBestTimes([CONN_A, CONN_B])).toEqual({ ok: true, data: { youtube: ['10:00'] } })
  })

  it('o outro site vê a própria conexão', async () => {
    ctx.siteId = SITE_B
    expect(await getBestTimes([CONN_A, CONN_B])).toEqual({ ok: true, data: { facebook: ['11:00'] } })
  })
})
