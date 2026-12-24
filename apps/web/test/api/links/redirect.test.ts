import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockLink = {
  id: 'link-1',
  site_id: 'site-1',
  code: 'abc',
  title: null,
  destination_url: 'https://example.com/page',
  redirect_type: 301,
  active: true,
  deleted_at: null,
  password_hash: null,
  click_limit: null,
  total_clicks: 5,
  expires_at: null,
  utm_source: null,
  utm_medium: null,
  utm_campaign: null,
  utm_term: null,
  utm_content: null,
  utm_id: null,
  launched_at: null,
  activates_at: null,
  custom_params: {},
  pass_click_ids: false,
}

const mockResolve = vi.fn()
const mockRecordClick = vi.fn().mockResolvedValue({ deduplicated: false, isBot: false })

const mockMaybeSingle = vi.fn().mockResolvedValue({ data: { id: 'site-1' }, error: null })
const mockContains = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle })
const mockSelect = vi.fn().mockReturnValue({ contains: mockContains })
const mockFrom = vi.fn().mockReturnValue({ select: mockSelect })

vi.mock('@/lib/links/resolver', () => ({
  resolveLink: (...args: unknown[]) => mockResolve(...args),
}))

vi.mock('@/lib/links/click-recorder', () => ({
  recordClick: (...args: unknown[]) => mockRecordClick(...args),
  isBot: (ua: string) => ua.includes('Googlebot'),
}))

vi.mock('@/lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({ from: mockFrom }),
}))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), addBreadcrumb: vi.fn() }))

vi.mock('next/cache', () => ({
  updateTag: vi.fn(),
  unstable_cache: (fn: Function) => fn,
}))

const afterTasks: Array<() => unknown> = []
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (task: () => unknown) => { afterTasks.push(task) },
}))

describe('GET /go/[code]', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    afterTasks.length = 0
  })

  it('returns 301 redirect for active link', async () => {
    mockResolve.mockResolvedValue(mockLink)
    const { GET } = await import('../../../src/app/go/[code]/route')
    const req = new Request('http://go.example.com/abc', {
      headers: {
        host: 'go.example.com',
        'x-forwarded-for': '1.2.3.4',
        'user-agent': 'Mozilla/5.0',
      },
    })
    const res = await GET(req, { params: Promise.resolve({ code: 'abc' }) })
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe('https://example.com/page')
  })

  it('returns 302 redirect when redirect_type is 302', async () => {
    mockResolve.mockResolvedValue({ ...mockLink, redirect_type: 302 })
    const { GET } = await import('../../../src/app/go/[code]/route')
    const req = new Request('http://go.example.com/abc', {
      headers: {
        host: 'go.example.com',
        'x-forwarded-for': '1.2.3.4',
        'user-agent': 'Mozilla/5.0',
      },
    })
    const res = await GET(req, { params: Promise.resolve({ code: 'abc' }) })
    expect(res.status).toBe(302)
  })

  it('returns 404 when link not found', async () => {
    mockResolve.mockResolvedValue(null)
    const { GET } = await import('../../../src/app/go/[code]/route')
    const req = new Request('http://go.example.com/nope', {
      headers: { host: 'go.example.com' },
    })
    const res = await GET(req, { params: Promise.resolve({ code: 'nope' }) })
    expect(res.status).toBe(404)
  })

  it('returns 410 when link is expired', async () => {
    mockResolve.mockResolvedValue({
      ...mockLink,
      active: false,
      deleted_at: null,
    })
    const { GET } = await import('../../../src/app/go/[code]/route')
    const req = new Request('http://go.example.com/abc', {
      headers: { host: 'go.example.com' },
    })
    const res = await GET(req, { params: Promise.resolve({ code: 'abc' }) })
    expect(res.status).toBe(410)
  })

  it('returns 410 when click limit reached', async () => {
    mockResolve.mockResolvedValue({
      ...mockLink,
      click_limit: 5,
      total_clicks: 5,
    })
    const { GET } = await import('../../../src/app/go/[code]/route')
    const req = new Request('http://go.example.com/abc', {
      headers: { host: 'go.example.com' },
    })
    const res = await GET(req, { params: Promise.resolve({ code: 'abc' }) })
    expect(res.status).toBe(410)
  })

  it('redirects to interstitial when password protected', async () => {
    mockResolve.mockResolvedValue({ ...mockLink, password_hash: '$2b$10$somehash' })
    const { GET } = await import('../../../src/app/go/[code]/route')
    const req = new Request('http://go.example.com/abc', {
      headers: { host: 'go.example.com' },
    })
    const res = await GET(req, { params: Promise.resolve({ code: 'abc' }) })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toContain('/go/abc/unlock')
  })

  it('records click non-blocking after redirect', async () => {
    mockResolve.mockResolvedValue(mockLink)
    const { GET } = await import('../../../src/app/go/[code]/route')
    const req = new Request('http://go.example.com/abc', {
      headers: {
        host: 'go.example.com',
        'x-forwarded-for': '1.2.3.4',
        'user-agent': 'Mozilla/5.0',
        referer: 'https://twitter.com/post',
      },
    })
    await GET(req, { params: Promise.resolve({ code: 'abc' }) })
    // recordClick is called but non-blocking (fire-and-forget)
    await Promise.all(afterTasks.map((task) => task()))
    expect(mockRecordClick).toHaveBeenCalledWith(
      expect.objectContaining({
        linkId: 'link-1',
        siteId: 'site-1',
        ip: '1.2.3.4',
      }),
    )
  })

  it('returns 400 when host does not resolve to a site', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null })
    const { GET } = await import('../../../src/app/go/[code]/route')
    const req = new Request('http://go.unknown.com/abc', {
      headers: { host: 'go.unknown.com' },
    })
    const res = await GET(req, { params: Promise.resolve({ code: 'abc' }) })
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('site_not_resolved')
  })

  it('records the click in after(), not before answering', async () => {
    mockResolve.mockResolvedValue(mockLink)
    const { GET } = await import('../../../src/app/go/[code]/route')
    const req = new Request('http://go.example.com/abc', { headers: { host: 'go.example.com' } })
    const res = await GET(req, { params: Promise.resolve({ code: 'abc' }) })
    expect(res.status).toBe(301)
    expect(mockRecordClick).not.toHaveBeenCalled()
    expect(afterTasks).toHaveLength(1)
    const pending = afterTasks[0]!()
    expect(pending).toBeInstanceOf(Promise)
    await pending
    expect(mockRecordClick).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['go.example.com', 'without password', null, 'Promo', 'Promo'],
    ['go.example.com', 'with password', '$2b$10$somehash', null, 'abc'],
    ['example.com', 'without password', null, null, 'abc'],
    ['example.com', 'with password', '$2b$10$somehash', 'Promo', 'Promo'],
  ])('on %s sends a scheduled link %s to coming-soon', async (host, _name, hash, title, shown) => {
    const activates = new Date(Date.now() + 60_000).toISOString()
    mockResolve.mockResolvedValue({ ...mockLink, title, password_hash: hash, activates_at: activates })
    const { GET } = await import('../../../src/app/go/[code]/route')
    const req = new Request(`http://${host}/go/abc`, { headers: { host } })
    const res = await GET(req, { params: Promise.resolve({ code: 'abc' }) })
    // Next recusa NextResponse.rewrite() em route handler e responde 500.
    expect(res.headers.has('x-middleware-rewrite')).toBe(false)
    expect(res.status).toBe(302)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const location = new URL(res.headers.get('location')!)
    expect(location.host).toBe(host)
    expect(location.pathname).toBe('/go/coming-soon')
    expect(location.searchParams.get('title')).toBe(shown)
    expect(location.searchParams.get('activates')).toBe(activates)
    expect(afterTasks).toHaveLength(0)
  })

  it.each([
    ['inactive', { active: false }],
    ['deleted', { deleted_at: '2020-01-01T00:00:00Z' }],
    ['expired', { expires_at: new Date(Date.now() - 60_000).toISOString() }],
  ])('keeps a %s link with a future activation as gone', async (_name, patch) => {
    mockResolve.mockResolvedValue({
      ...mockLink,
      ...patch,
      activates_at: new Date(Date.now() + 60_000).toISOString(),
    })
    const { GET } = await import('../../../src/app/go/[code]/route')
    const req = new Request('http://go.example.com/abc', { headers: { host: 'go.example.com' } })
    const res = await GET(req, { params: Promise.resolve({ code: 'abc' }) })
    expect(res.status).toBe(410)
  })

  it.each([
    ['unknown', null, 404],
    ['inactive', { ...mockLink, active: false }, 410],
    ['over the click limit', { ...mockLink, click_limit: 5 }, 410],
  ])('forbids caching the answer for an %s link', async (_name, link, status) => {
    mockResolve.mockResolvedValue(link)
    const { GET } = await import('../../../src/app/go/[code]/route')
    const req = new Request('http://go.example.com/abc', { headers: { host: 'go.example.com' } })
    const res = await GET(req, { params: Promise.resolve({ code: 'abc' }) })
    expect(res.status).toBe(status)
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('sends a failed click recording to Sentry', async () => {
    const Sentry = await import('@sentry/nextjs')
    const spy = vi.mocked(Sentry.captureException)
    mockResolve.mockResolvedValue(mockLink)
    const boom = new Error('insert failed')
    mockRecordClick.mockRejectedValueOnce(boom)
    const { GET } = await import('../../../src/app/go/[code]/route')
    const req = new Request('http://go.example.com/abc', { headers: { host: 'go.example.com' } })
    await GET(req, { params: Promise.resolve({ code: 'abc' }) })
    await Promise.all(afterTasks.map((task) => task()))
    expect(spy).toHaveBeenCalledWith(boom, { tags: { links: 'true', component: 'redirect' } })
  })
})
