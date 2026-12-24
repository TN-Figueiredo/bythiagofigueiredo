import { describe, it, expect, vi } from 'vitest'
import { getSiteContext } from '@/lib/cms/site-context'

let timezoneHeader: string | null = null

vi.mock('next/headers', () => ({
  headers: async () => {
    const h = new Headers({ 'x-site-id': 'site-1', 'x-org-id': 'org-1' })
    if (timezoneHeader !== null) h.set('x-site-timezone', timezoneHeader)
    return h
  },
}))

describe('getSiteContext timezone', () => {
  it.each([
    [null, 'America/Sao_Paulo'],
    ['', 'America/Sao_Paulo'],
    ['Brasil/SP', 'America/Sao_Paulo'],
    ['Asia/Tokyo', 'Asia/Tokyo'],
  ])('header %j resolves to %s', async (header, expected) => {
    timezoneHeader = header
    const { timezone } = await getSiteContext()
    expect(timezone).toBe(expected)
  })
})
