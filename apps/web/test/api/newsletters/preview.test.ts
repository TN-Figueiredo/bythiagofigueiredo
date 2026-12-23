// @vitest-environment node
// Server-only: isomorphic-dompurify must build its own jsdom window (see
// test/unit/newsletter/email-sanitizer.test.ts).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@react-email/render'
import { NextRequest, NextResponse } from 'next/server'

let edition: Record<string, unknown> | null = null
let typeRow: Record<string, unknown> | null = null
const scopeMock = vi.fn()

vi.mock('../../../lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({
    from: (table: string) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => ({ data: table === 'newsletter_types' ? typeRow : edition, error: null }),
      }
      return chain
    },
  }),
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: (opts: unknown) => scopeMock(opts),
}))
vi.mock('@tn-figueiredo/auth-nextjs/middleware', () => ({
  createAuthMiddleware: () => vi.fn().mockImplementation(async () => NextResponse.next()),
}))
vi.mock('@tn-figueiredo/cms/ring', () => ({
  SupabaseRingContext: class {
    getSiteByDomain() {
      return Promise.resolve({ id: 'site-1', org_id: 'org-1', default_locale: 'en', supported_locales: ['en'], cms_enabled: true })
    }
  },
}))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import { GET } from '../../../src/app/api/newsletters/[id]/preview/route'
import { sanitizeForEmail } from '../../../lib/newsletter/email-sanitizer'
import { WelcomeEmail } from '../../../src/emails/welcome'
import { NEWSLETTER_PREVIEW_CSP, buildLegacyCsp } from '../../../src/lib/security/csp'

const get = () =>
  GET(new Request('http://localhost/api/newsletters/ed-1/preview'), { params: Promise.resolve({ id: 'ed-1' }) })

const HOSTILE = [
  '<p>Hello</p><script>alert(1)</script>',
  '<img src="https://img.example.com/a.png" onerror="alert(2)">',
  '<a href="javascript:alert(3)">x</a><a href=" JaVaScRiPt&#58;alert(4)">y</a>',
  '<div onclick="alert(5)"><iframe src="https://evil.example"></iframe></div>',
  '<svg onload="alert(6)"></svg>',
].join('')

beforeEach(() => {
  edition = { content_html: HOSTILE, content_mdx: null, subject: 'S', site_id: 'site-1', newsletter_type_id: 't1' }
  typeRow = { color: '#123456' }
  scopeMock.mockReset()
  scopeMock.mockResolvedValue({ ok: true, user: { id: 'u1' } })
})

describe('newsletter preview route', () => {
  it('strips script, on* handlers, javascript: URIs and iframes', async () => {
    const body = await (await get()).text()
    expect(body).toContain('Hello')
    expect(body).toContain('https://img.example.com/a.png')
    expect(body).not.toMatch(/<script|<iframe|<svg|javascript:|\son[a-z]+\s*=|alert\(/i)
  })

  it('sends a CSP that forbids script execution', async () => {
    const res = await get()
    expect(res.headers.get('content-security-policy')).toBe(NEWSLETTER_PREVIEW_CSP)
    expect(NEWSLETTER_PREVIEW_CSP).toContain("default-src 'none'")
    expect(NEWSLETTER_PREVIEW_CSP).not.toContain('script-src')
    expect(NEWSLETTER_PREVIEW_CSP).toMatch(/(^|; )sandbox( |;)/)
    expect(NEWSLETTER_PREVIEW_CSP).not.toMatch(/allow-scripts|allow-same-origin/)
    expect(NEWSLETTER_PREVIEW_CSP).toContain("style-src 'unsafe-inline'")
    expect(NEWSLETTER_PREVIEW_CSP).toMatch(/img-src [^;]*https:/)
  })

  it('returns the same HTML the send embeds, with the type color', async () => {
    const content = '<p>Hi</p><a class="cta-button" href="https://example.com">Go</a>'
    edition = { ...edition, content_html: content }
    expect(await (await get()).text()).toBe(sanitizeForEmail(content, '#123456'))
  })

  it('falls back to the send default color when the type is missing', async () => {
    edition = { ...edition, content_html: '<a href="https://example.com">l</a>', newsletter_type_id: null }
    expect(await (await get()).text()).toContain('color:#FF8240')
  })

  it('keeps every inline style and image of a real repository email', async () => {
    const full = await render(
      WelcomeEmail({
        locale: 'pt-BR',
        newsletterNames: [{ name: 'Diario', tagline: 'Toda semana', color: '#FF8240' }],
        latestArticle: { title: 'T', url: 'https://bythiagofigueiredo.com/blog/t', excerpt: 'E' },
        unsubscribeUrl: 'https://bythiagofigueiredo.com/unsubscribe/x',
        senderEmail: 'newsletter@bythiagofigueiredo.com',
      }),
    )
    const content =
      (/<body[^>]*>([\s\S]*)<\/body>/i.exec(full)?.[1] ?? '') +
      '<img src="https://x.public.blob.vercel-storage.com/c.png" alt="c" style="border:1px solid red">'
    edition = { ...edition, content_html: content }
    const body = await (await get()).text()

    const declarations = (html: string) =>
      [...html.matchAll(/style="([^"]*)"/g)].flatMap((m) =>
        m[1]!.replace(/&quot;|&#x27;|&#39;/g, "'").split(';')
          .map((d) => d.replace(/\s*:\s*/, ':').trim().replace(/"/g, "'"))
          .filter((d) => d.includes(':')),
      )
    const before = declarations(content)
    const after = new Set(declarations(body))
    expect(before.length).toBeGreaterThan(20)
    expect(before.filter((d) => !after.has(d))).toEqual([])
    for (const [, src] of content.matchAll(/<img[^>]*\ssrc="([^"]*)"/g)) expect(body).toContain(src)
  })

  it.each([
    ['content_mdx', '# m <img src=x onerror=alert(1)>', 'S'],
    ['subject', null, '</title><script>alert(1)</script>Assunto'],
  ])('without content_html shows what the send would embed (from %s)', async (_from, mdx, subject) => {
    edition = { ...edition, content_html: null, content_mdx: mdx, subject }
    const body = await (await get()).text()
    // Same expression as cron/send-scheduled-newsletters.
    expect(body).toBe(sanitizeForEmail(`<p>${mdx ?? subject}</p>`, '#123456'))
    expect(body).not.toMatch(/<script|onerror|<pre/i)
  })

  it('returns 403 without access to the edition site', async () => {
    scopeMock.mockResolvedValue({ ok: false, reason: 'insufficient_access' })
    const res = await get()
    expect(res.status).toBe(403)
    expect(scopeMock).toHaveBeenCalledWith({ area: 'cms', siteId: 'site-1', mode: 'view' })
    expect(await res.text()).not.toContain('Hello')
  })
})

describe('middleware CSP for the preview path', () => {
  async function csp(path: string) {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://localhost:54321')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon')
    const { middleware } = await import('../../../src/middleware')
    const res = await middleware(
      new NextRequest(`https://bythiagofigueiredo.com${path}`, { headers: { host: 'bythiagofigueiredo.com' } }),
    )
    return res
  }

  it.each(
    [
      '/api/newsletters/ed-1/preview',
      '/pt/api/newsletters/ed-1/preview',
      '/api/newsletters/ed-1/preview/',
      '/pt/api/newsletters/ed-1/preview/',
      '/api/newsletters/ed-1/%70review',
      '/pt/api/newsletters/ed-1/%70review',
      '/api/%6Eewsletters/ed-1/preview',
      '/pt/api/newsletters/a%2Fb/preview',
    ].flatMap((path) => [[path, 'false'], [path, 'true']]),
  )('serves the strict policy on %s (nonce enforced=%s)', async (path, enforced) => {
    vi.stubEnv('CSP_NONCE_ENABLED', enforced)
    const res = await csp(path)
    expect(res.headers.get('content-security-policy')).toBe(NEWSLETTER_PREVIEW_CSP)
    vi.unstubAllEnvs()
  })

  it.each([
    '/api/newsletters/unsubscribe',
    '/api/newsletters/ed-1/previewx',
    '/cms/newsletters/ed-1/preview',
    '/pt/newsletters/ed-1/preview',
  ])('leaves %s on the global policy', async (path) => {
    delete process.env.CSP_NONCE_ENABLED
    const res = await csp(path)
    expect(res.headers.get('content-security-policy')).toBe(buildLegacyCsp(true))
    vi.unstubAllEnvs()
  })
})
