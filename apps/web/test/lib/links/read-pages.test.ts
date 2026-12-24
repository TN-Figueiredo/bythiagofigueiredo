import { describe, it, expect, vi } from 'vitest'
import * as Sentry from '@sentry/nextjs'
import { readPages } from '../../../src/lib/links/read-pages'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

const source = (size: number) => {
  const rows = Array.from({ length: size }, (_, i) => i)
  return async (from: number, to: number) => ({ data: rows.slice(from, to + 1), error: null })
}

describe('readPages', () => {
  it('reads past the 1000-row cap', async () => {
    const out = await readPages(source(2500))
    expect(out).toHaveLength(2500)
    expect(out[2499]).toBe(2499)
  })

  it('stops at the page limit', async () => {
    expect(await readPages(source(7000), 5)).toHaveLength(5000)
  })

  it('returns nothing, not a partial list, when a page fails', async () => {
    const page = async (from: number) => from === 0
      ? { data: Array.from({ length: 1000 }, () => 1), error: null }
      : { data: null, error: { message: 'boom' } }
    expect(await readPages(page)).toEqual([])
    expect(Sentry.captureException).toHaveBeenCalledWith(
      { message: 'boom' },
      { tags: { links: 'true', component: 'read-pages' } },
    )
  })
})
