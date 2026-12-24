// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { fetchBlogSharedData } from '@/app/cms/(authed)/blog/_hub/hub-queries'
import { fetchSharedData } from '@/app/cms/(authed)/newsletters/_hub/hub-queries'

const site = { timezone: '' as string | null, name: 'Site' }

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock('@/lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({
    from: (table: string) => {
      let one = false
      const query: unknown = new Proxy({}, {
        get: (_, prop) => {
          if (prop === 'then') {
            const data = table === 'sites' ? (one ? site : [site]) : one ? null : []
            return (resolve: (v: unknown) => void) => resolve({ data, error: null, count: 0 })
          }
          return () => {
            if (prop === 'single' || prop === 'maybeSingle') one = true
            return query
          }
        },
      })
      return query
    },
    rpc: async () => ({ data: [], error: null }),
  }),
}))

describe.each([
  ['blog', fetchBlogSharedData],
  ['newsletters', fetchSharedData],
])('%s hub: stored site timezone', (_, fetchShared) => {
  it.each([
    ['', 'America/Sao_Paulo'],
    ['Nope/Zone', 'America/Sao_Paulo'],
    [null, 'America/Sao_Paulo'],
    ['Asia/Tokyo', 'Asia/Tokyo'],
  ])('%s becomes %s', async (stored, expected) => {
    site.timezone = stored
    expect((await fetchShared('site-1')).siteTimezone).toBe(expected)
  })
})
