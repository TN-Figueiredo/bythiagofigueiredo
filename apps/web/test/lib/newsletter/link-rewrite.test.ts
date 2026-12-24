import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeTrackedLinks } from '../../helpers/fake-tracked-links'
import {
  rewriteLinksForTracking,
  rewriteLinksUnified,
} from '../../../lib/newsletter/link-tracking'

const captureMessage = vi.fn()
vi.mock('@sentry/nextjs', () => ({
  captureMessage: (...args: unknown[]) => captureMessage(...args),
  captureException: vi.fn(),
}))

// ---------------------------------------------------------------------------
// Legacy rewriter (unchanged behaviour)
// ---------------------------------------------------------------------------
describe('rewriteLinksForTracking (legacy)', () => {
  it('rewrites a plain href', () => {
    const html = '<a href="https://example.com">click</a>'
    const result = rewriteLinksForTracking(html, 'send-1', 'https://app.test')
    expect(result).toContain('/api/newsletters/track/click?s=send-1')
    expect(result).toContain('u=')
    expect(result).not.toContain('href="https://example.com"')
  })

  it('skips mailto links', () => {
    const html = '<a href="mailto:a@b.com">mail</a>'
    expect(rewriteLinksForTracking(html, 's', 'https://app')).toContain('href="mailto:a@b.com"')
  })

  it('skips anchor links', () => {
    const html = '<a href="#section">jump</a>'
    expect(rewriteLinksForTracking(html, 's', 'https://app')).toContain('href="#section"')
  })

  it('skips unsubscribe links', () => {
    const html = '<a href="https://app/newsletter/unsubscribe?token=abc">unsub</a>'
    expect(rewriteLinksForTracking(html, 's', 'https://app')).toContain('/newsletter/unsubscribe')
  })

  it('returns empty string for empty html', () => {
    expect(rewriteLinksForTracking('', 's', 'https://app')).toBe('')
  })

  it('rewrites multiple links independently', () => {
    const html =
      '<a href="https://a.com">A</a> and <a href="https://b.com">B</a>'
    const result = rewriteLinksForTracking(html, 's', 'https://app')
    const matches = [...result.matchAll(/track\/click/g)]
    expect(matches.length).toBe(2)
  })
})

// ---------------------------------------------------------------------------
// Unified rewriter (new path)
// ---------------------------------------------------------------------------
describe('rewriteLinksUnified', () => {
  const baseOpts = {
    siteId: 'site-1',
    editionId: 'ed-1',
    shortDomain: 'go.example.com',
    campaignSlug: 'my-newsletter',
  }
  let db: ReturnType<typeof fakeTrackedLinks>
  const run = (html: string, extra: Partial<typeof baseOpts> = {}) =>
    rewriteLinksUnified({ ...baseOpts, ...extra, html, supabase: db as never })
  const links = (html: string) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]!.replace(/&amp;/g, '&'))

  beforeEach(() => {
    db = fakeTrackedLinks()
    captureMessage.mockClear()
  })

  it('returns original html + linkCount=0 for empty html', async () => {
    expect(await run('')).toEqual({ html: '', linkCount: 0 })
  })

  it('creates one row with its own code and the utm values per destination', async () => {
    const result = await run('<a href="https://a.test/x">A</a> <a href="https://b.test">B</a> <a href="https://a.test/x">A again</a>')
    expect(db.rows).toHaveLength(2)
    expect(db.rows[0]).toMatchObject({
      site_id: 'site-1', destination_url: 'https://a.test/x', source_type: 'newsletter', source_id: null,
      utm_source: 'newsletter', utm_medium: 'email', utm_campaign: 'my-newsletter',
    })
    const codes = db.rows.map((r) => r.code as string)
    expect(codes.every((c) => /^[A-Za-z0-9]{7}$/.test(c))).toBe(true)
    expect(new Set(codes).size).toBe(2)
    expect(links(result.html).map((h) => new URL(h).pathname)).toEqual([`/${codes[0]}`, `/${codes[1]}`, `/${codes[0]}`])
    expect(result.linkCount).toBe(3)
    expect(captureMessage).not.toHaveBeenCalled()
  })

  it('reuses the existing link on a re-run and creates only the missing ones', async () => {
    const first = await run('<a href="https://a.test">A</a>')
    const again = await run('<a href="https://a.test">A</a>')
    expect(again.html).toBe(first.html)
    await run('<a href="https://a.test">A</a> <a href="https://b.test">B</a>')
    expect(db.rows.map((r) => r.destination_url)).toEqual(['https://a.test', 'https://b.test'])
  })

  it('does not reuse a link of another edition or one that could be unavailable', async () => {
    const base = { site_id: 'site-1', destination_url: 'https://a.test', source_type: 'newsletter', active: true, utm_campaign: 'my-newsletter', tags: ['edition:ed-1'] }
    db.rows.push(
      { ...base, code: 'other', tags: ['edition:ed-0'] },
      { ...base, code: 'untagged', tags: [] },
      { ...base, code: 'locked', password_hash: 'x' },
      { ...base, code: 'expired', expires_at: '2000-01-01' },
      { ...base, code: 'capped', click_limit: 1 },
      { ...base, code: 'later', activates_at: '2999-01-01' },
      { ...base, code: 'off', active: false },
      { ...base, code: 'gone', deleted_at: '2000-01-01' },
      { ...base, code: 'manual', source_type: 'manual' },
    )
    const result = await run('<a href="https://a.test">A</a>')
    expect(db.insertCalls).toBe(1)
    expect(new URL(links(result.html)[0]!).pathname).toBe(`/${db.rows.at(-1)!.code}`)
  })

  it.each([
    ['a plain destination', 'https://a.test/x'],
    ['a destination with its own utm', 'https://a.test/x?utm_source=mine'],
  ])('ties each link to its edition: %s', async (_case, url) => {
    const html = `<a href="${url}">A</a>`
    const first = await run(html)
    const other = await run(html, { editionId: 'ed-2' })
    expect(db.rows.map((r) => r.tags)).toEqual([['edition:ed-1'], ['edition:ed-2']])
    expect(new Set(db.rows.map((r) => r.code)).size).toBe(2)
    expect((await run(html)).html).toBe(first.html)
    expect((await run(html, { editionId: 'ed-2' })).html).toBe(other.html)
    expect(db.rows).toHaveLength(2)
  })

  it('keeps the same link when the edition is retried with a new subject', async () => {
    await run('<a href="https://a.test">A</a>')
    await run('<a href="https://a.test">A</a>', { campaignSlug: 'fixed-subject' })
    expect(db.rows).toHaveLength(1)
  })

  it('decodes &amp; before storing and always starts the short link query with ?', async () => {
    const result = await run('<a href="https://a.test/?a=1&amp;b=2">x</a>')
    expect(db.rows[0]!.destination_url).toBe('https://a.test/?a=1&b=2')
    const url = new URL(links(result.html)[0]!)
    expect(url.pathname).toBe(`/${db.rows[0]!.code}`)
    expect(url.searchParams.get('utm_campaign')).toBe('my-newsletter')
    expect(result.html).toContain('?utm_source=newsletter&amp;utm_medium=email&amp;utm_campaign=my-newsletter"')
  })

  it.each([
    ['&quot;', '"'],
    ['&lt;', '<'],
    ['&gt;', '>'],
    ['&nbsp;', '\u00a0'],
  ])('decodes %s before storing', async (entity, char) => {
    await run(`<a href="https://a.test/?q=${entity}x">x</a>`)
    expect(db.rows[0]!.destination_url).toBe(`https://a.test/?q=${char}x`)
  })

  it('decodes each entity once', async () => {
    await run('<a href="https://a.test/?q=&amp;quot;">x</a>')
    expect(db.rows[0]!.destination_url).toBe('https://a.test/?q=&quot;')
  })

  it('keeps the destination utm values when it already has them', async () => {
    const result = await run('<a href="https://example.com?utm_source=existing">x</a>')
    expect(db.rows[0]).toMatchObject({ utm_source: null, utm_medium: null, utm_campaign: null })
    expect(result.html).toBe(`<a href="https://go.example.com/${db.rows[0]!.code}">x</a>`)
    await run('<a href="https://example.com?utm_source=existing">x</a>')
    expect(db.rows).toHaveLength(1)
  })

  it.each([
    ['ends in a hyphen', 'a-long-subject-', 'a-long-subject'],
    ['has nothing usable', '', 'newsletter-ed-1'],
  ])('stores a campaign the database keeps as is when the slug %s', async (_case, campaignSlug, stored) => {
    await run('<a href="https://a.test">A</a>', { campaignSlug })
    await run('<a href="https://a.test">A</a>', { campaignSlug })
    expect(db.rows.map((r) => r.utm_campaign)).toEqual([stored])
  })

  it('leaves alone what the redirect route cannot serve', async () => {
    const html = '<a href="/blog">a</a> <a href="page">b</a> <a href="ftp://a.test">c</a> <a href="https://">d</a> <a href="{{x}}">e</a>'
    expect(await run(html)).toEqual({ html, linkCount: 0 })
    expect(db.rows).toHaveLength(0)
  })

  it('tries a new code when the code is taken', async () => {
    db.insertErrors.push({ code: '23505', message: 'duplicate key' }, { code: '23505', message: 'duplicate key' })
    const result = await run('<a href="https://a.test">A</a>')
    expect(db.insertCalls).toBe(3)
    expect(result.linkCount).toBe(1)
  })

  it.each([
    ['the code is taken three times', '23505', 3],
    ['the insert fails', '42501', 1],
  ])('keeps the original link and reports it without the URL when %s', async (_case, code, calls) => {
    db.insertErrors.push(...Array.from({ length: calls }, () => ({ code, message: 'https://secret.test refused' })))
    const html = '<a href="https://secret.test/?a=1&amp;b=2">A</a>'
    expect(await run(html)).toEqual({ html, linkCount: 0 })
    expect(db.insertCalls).toBe(calls)
    expect(captureMessage).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(captureMessage.mock.calls)).not.toContain('secret.test')
  })

  it('keeps every original link when the lookup fails', async () => {
    db.selectError = { code: '57014', message: 'timeout' }
    const html = '<a href="https://a.test">A</a>'
    expect(await run(html)).toEqual({ html, linkCount: 0 })
    expect(db.insertCalls).toBe(0)
    expect(captureMessage).toHaveBeenCalledTimes(1)
  })

  it('never touches unsubscribe, mailto or marker links', async () => {
    const html = '<a href="https://app/newsletter/unsubscribe?t=1">u</a> <a href="mailto:a@b.com">m</a> <a href="__UNSUB_URL__">p</a>'
    expect(await run(html)).toEqual({ html, linkCount: 0 })
    expect(db.rows).toHaveLength(0)
  })
})
