// @vitest-environment node
//
// Whole send path with the real template, renderer, sanitizer and link rewriter.
// Only the database and SES are fakes. Assertions are about what each recipient gets.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { setLogger, resetLogger } from '../../../lib/logger'
import { fakeTrackedLinks, type FakeTrackedLinks } from '../../helpers/fake-tracked-links'

process.env.CRON_SECRET = 'test-secret'

const state = vi.hoisted(() => ({
  content: '',
  unsubscribeOverride: null as string | null,
  editionUpdates: [] as Array<Record<string, unknown>>,
  tracked: null as unknown as FakeTrackedLinks,
  sendUpdates: [] as Array<Record<string, unknown>>,
  tokenHashes: new Map<string, string>(),
}))

const SUBSCRIBERS = [
  { email: 'um@example.com', locale: 'pt-BR' },
  { email: 'two@example.com', locale: 'en' },
]

function query(table: string) {
  const call = { op: 'select', payload: null as unknown, head: false, columns: '' }
  const result = (): unknown => {
    if (table === 'newsletter_editions') {
      if (call.op === 'update') {
        const payload = call.payload as Record<string, unknown>
        if (payload.status === 'sending') return { data: [{ id: 'ed-1' }], error: null }
        if (payload.status === 'scheduled') return { data: [], error: null }
        state.editionUpdates.push(payload)
        return { data: null, error: null }
      }
      return {
        data: [{ id: 'ed-1', newsletter_type_id: 'main-pt', subject: 'Edition', preheader: 'Preview',
          content_html: state.content, content_mdx: null, segment: null, site_id: 'site-1' }],
        error: null,
      }
    }
    if (table === 'newsletter_subscriptions') return { data: SUBSCRIBERS, error: null }
    if (table === 'newsletter_sends') {
      if (call.head) return { count: SUBSCRIBERS.length, error: null }
      if (call.op === 'update') state.sendUpdates.push(call.payload as Record<string, unknown>)
      if (call.op !== 'select') return { data: null, error: null }
      return { data: SUBSCRIBERS.map((s, i) => ({ id: `send-${i}`, subscriber_email: s.email })), error: null }
    }
    if (table === 'newsletter_types') {
      return { data: { name: 'Main', color: '#FF8240', sender_name: 'T', sender_email: 'n@example.com', reply_to: null, max_bounce_rate_pct: 5 }, error: null }
    }
    if (table === 'unsubscribe_tokens') {
      for (const row of call.payload as Array<{ email: string; token_hash: string }>) state.tokenHashes.set(row.email, row.token_hash)
      return { data: null, error: null }
    }
    if (table === 'cron_health' || table === 'cron_runs') return { data: null, error: null }
    throw new Error(`unexpected table ${table}`)
  }
  const chain: Record<string, unknown> = new Proxy({}, {
    get(_t, prop: string) {
      if (prop === 'then') return (resolve: (v: unknown) => void) => resolve(result())
      return (...args: unknown[]) => {
        if (prop === 'update' || prop === 'upsert') { call.op = prop; call.payload = args[0] }
        if (prop === 'select' && (args[1] as { head?: boolean } | undefined)?.head) call.head = true
        return chain
      }
    },
  })
  return chain
}

vi.mock('../../../lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({
    from: (table: string) => (table === 'tracked_links' ? state.tracked.from() : query(table)), rpc: vi.fn().mockResolvedValue({ data: true, error: null }) }),
}))

const mockSend = vi.fn()
vi.mock('../../../lib/email/service', () => ({ getEmailService: () => ({ send: mockSend }) }))

const captureMessage = vi.fn()
const captureException = vi.fn()
vi.mock('@sentry/nextjs', () => ({
  captureException: (...args: unknown[]) => captureException(...args),
  captureMessage: (...args: unknown[]) => captureMessage(...args),
}))

vi.mock('next/cache', () => ({ updateTag: vi.fn(), revalidateTag: vi.fn() }))

// The real template, with a switch to simulate a footer that lost its unsubscribe link.
vi.mock('../../../src/emails/newsletter', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../src/emails/newsletter')>()
  return {
    Newsletter: (props: Parameters<typeof actual.Newsletter>[0]) =>
      actual.Newsletter({ ...props, unsubscribeUrl: state.unsubscribeOverride ?? props.unsubscribeUrl }),
  }
})

import { POST } from '../../../src/app/api/cron/send-scheduled-newsletters/route'

const APP = 'https://example.com'
const CONTENT = [
  '<p><a href="https://site.invalid/post">post</a></p>',
  '<p><a href="mailto:a@example.com">mail</a> <a href="tel:+15550100">phone</a> <a href="#top">top</a></p>',
  '<p><a href="__UNSUB_URL__">leave</a> <a href="__ARCHIVE_URL__">web</a></p>',
  `<p><a href="${APP}/newsletter/preferences">prefs</a> <a href="${APP}/pt/newsletter/archive/older">older</a></p>`,
  '<p>Set <code>__BASE_URL__</code> and __init__ before running.</p>',
].join('')

type Sent = { to: string; html: string; text: string; metadata: { headers: Record<string, string> } }

const run = () => POST(new Request('http://localhost/x', { method: 'POST', headers: { authorization: 'Bearer test-secret' } }))
const hrefs = (html: string) => [...html.matchAll(/<a\s[^>]*?href="([^"]*)"/g)].map((m) => m[1]!)

beforeEach(() => {
  vi.clearAllMocks()
  setLogger({ info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never)
  mockSend.mockResolvedValue({ messageId: 'm', provider: 'ses' })
  Object.assign(state, { content: CONTENT, unsubscribeOverride: null, editionUpdates: [], tracked: fakeTrackedLinks(), sendUpdates: [] })
  state.tokenHashes.clear()
  vi.stubEnv('NEXT_PUBLIC_APP_URL', APP)
  vi.stubEnv('ALLOW_LOCAL_NEWSLETTER_SEND', '1')
  vi.stubEnv('NEWSLETTER_DELIVERY_RECONCILE', '0')
})
afterEach(() => {
  resetLogger()
  vi.unstubAllEnvs()
})

describe.each([
  ['short domain', 'go.example.com'],
  ['legacy tracking', undefined],
])('send path links (%s)', (_name, shortDomain) => {
  beforeEach(() => {
    vi.stubEnv('LINKS_SHORT_DOMAIN', shortDomain as string)
    if (!shortDomain) delete process.env.LINKS_SHORT_DOMAIN
  })

  it('gives each recipient their own working unsubscribe and archive links', async () => {
    await run()
    const sent = mockSend.mock.calls.map((c) => c[0] as Sent)
    expect(sent.map((s) => s.to)).toEqual(SUBSCRIBERS.map((s) => s.email))

    for (const [i, message] of sent.entries()) {
      const unsubscribe = message.metadata.headers['List-Unsubscribe']!.slice(1, -1)
      expect(message.metadata.headers['List-Unsubscribe']).toBe(`<${unsubscribe}>`)
      expect(message.metadata.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
      const token = new URL(unsubscribe).searchParams.get('token')!
      expect(unsubscribe).toBe(`${APP}/api/newsletters/unsubscribe?token=${token}`)
      expect(createHash('sha256').update(token).digest('hex')).toBe(state.tokenHashes.get(message.to))
      const archive = `${APP}${i === 0 ? '/pt' : ''}/newsletter/archive/ed-1`

      const links = hrefs(message.html)
      expect(links.filter((h) => h === unsubscribe)).toHaveLength(2) // body + footer
      expect(links.filter((h) => h === archive)).toHaveLength(2)
      for (const kept of ['mailto:a@example.com', 'tel:+15550100', '#top',
        `${APP}/newsletter/preferences`, `${APP}/pt/newsletter/archive/older`]) {
        expect(links).toContain(kept)
      }
      expect(message.html).not.toMatch(/__(UNSUB|ARCHIVE)_URL__/)
      expect(links).not.toContain('https://site.invalid/post') // still tracked

      expect(message.text).toContain(unsubscribe)
      expect(message.text).toContain(archive)
      expect(message.text).not.toMatch(/__(UNSUB|ARCHIVE)_URL__/)
    }
    if (shortDomain) {
      expect(state.tracked.rows.map((r) => r.destination_url)).toEqual(['https://site.invalid/post'])
    }
    expect(state.sendUpdates.filter((u) => u.status === 'sent').map((u) => u.link_rewrite_enabled))
      .toEqual(SUBSCRIBERS.map(() => shortDomain !== undefined))
    expect(state.editionUpdates.at(-1)).toMatchObject({ status: 'sent' })
  })

  it.each([
    ['an unknown marker is left in a link', () => { state.content = '<p><a href="__PREFS_URL__">x</a></p>' }],
    ['the unsubscribe link is broken', () => { state.content = '<p>x</p>'; state.unsubscribeOverride = `${APP}/broken` }],
    ['the site address is not absolute', () => { vi.stubEnv('NEXT_PUBLIC_APP_URL', '') }],
  ])('does not send the edition when %s', async (_case, breakIt) => {
    breakIt()
    await run()
    expect(mockSend).not.toHaveBeenCalled()
    expect(state.editionUpdates).toEqual([expect.objectContaining({ status: 'failed', error_message: expect.any(String) })])
    expect(captureMessage).toHaveBeenCalledTimes(1)
    const reported = JSON.stringify(captureMessage.mock.calls)
    expect(reported).toContain('ed-1')
    expect(reported).not.toContain('@example.com')
  })

  it.each([
    ['percent-encoded marker', '<a href="%5F%5FUNSUB_URL%5F%5F">x</a>'],
    ['lowercase marker', '<a href="__unsub_url__">x</a>'],
    ['marker after http://', '<a href="http://__UNSUB_URL__">x</a>'],
    ['relative unsubscribe address', '<a href="/api/newsletters/unsubscribe">x</a>'],
    ['editor tag as address', '<a href="{{urls.unsubscribe}}">x</a>'],
    ['another tag as address', '<a href="https://a.test/{{subscriber.name}}">x</a>'],
    ['editor tag in the text', '<p>Leave: {{urls.unsubscribe}}</p>'],
  ])('blocks a %s before creating any short link', async (_case, broken) => {
    state.content = `<p><a href="https://site.invalid/post">post</a></p>${broken}`
    await run()
    expect(mockSend).not.toHaveBeenCalled()
    expect(state.editionUpdates).toEqual([expect.objectContaining({ status: 'failed', error_message: 'unreplaced_marker' })])
    expect(state.tracked.rows).toHaveLength(0)
  })

  it.each([
    ['another marker inside a real address', '<a href="https://docs.test/a/__BASE_URL__">x</a>'],
    ['markers and tags cited as code', '<p><code>__BASE_URL__</code> and <code>{{name}}</code></p>'],
    ['an article about unsubscribing', '<a href="https://a.test/how-to-unsubscribe">how to unsubscribe</a>'],
    ['a relative address', '<a href="/blog/unsubscribed-readers">x</a>'],
    ['an anchor tag written as code', '<p><code>&lt;a href="{{ url }}"&gt;</code></p>'],
    ['a relative unsubscribe path cited in prose', '<p>Write href="/unsubscribe" in the footer.</p>'],
  ])('still sends an edition with %s', async (_case, legit) => {
    state.content = legit
    await run()
    expect(mockSend).toHaveBeenCalledTimes(SUBSCRIBERS.length)
  })

  it('sends the original link and records no rewrite when the short link cannot be created', async () => {
    state.content = '<p><a href="https://site.invalid/post">post</a></p>'
    state.tracked.selectError = { code: '57014', message: 'timeout' }
    await run()
    const sent = mockSend.mock.calls[0]![0] as Sent
    if (shortDomain) {
      expect(hrefs(sent.html)).toContain('https://site.invalid/post')
      expect(sent.html).not.toContain(shortDomain)
    }
    expect(state.sendUpdates.filter((u) => u.status === 'sent').map((u) => u.link_rewrite_enabled))
      .toEqual(SUBSCRIBERS.map(() => false))
  })
})
