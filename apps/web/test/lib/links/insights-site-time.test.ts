// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest'
import { getAiInsightsForLink } from '../../../src/lib/links/insights'

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
const since = vi.fn()
vi.mock('@/lib/supabase/service', () => {
  const rows = [{ date: '2026-12-24', clicks: 20, hourly_clicks: { '0': 20 } }]
  const query = { select: () => query, eq: () => query, gte: (_: string, value: string) => { since(value); return query }, order: async () => ({ data: rows, error: null }) }
  return { getSupabaseServiceClient: () => ({ from: () => query }) }
})

describe('best time insight', () => {
  it.each([
    // 00h UTC is 21h of the day before in São Paulo and 09h in Tokyo.
    ['America/Sao_Paulo', 'Best time: 18h-22h (site time)'],
    ['Asia/Tokyo', 'Best time: 6h-10h (site time)'],
  ])('reads the hours on the clock of %s', async (timeZone, expected) => {
    expect((await getAiInsightsForLink('l1', timeZone)).join(' ')).toContain(expected)
  })
})

describe('insights period', () => {
  afterEach(() => vi.useRealTimers())

  it('reads 30 UTC days counting today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-24T00:33:00Z'))
    await getAiInsightsForLink('l1', 'America/Sao_Paulo')
    expect(since).toHaveBeenLastCalledWith('2026-11-25')
  })
})
