import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('next/headers', () => ({
  headers: vi.fn().mockResolvedValue(new Headers({ 'x-forwarded-for': '127.0.0.1' })),
}))

const mockRateCheck = vi.fn().mockResolvedValue({ data: true, error: null })
const mockInsert = vi.fn().mockResolvedValue({ data: { id: 'sub-1' }, error: null })
const mockUpdate = vi.fn().mockResolvedValue({ data: null, error: null })
const mockMaybeSingle = vi.fn().mockResolvedValue({ data: null, error: null })
const mockFrom = vi.fn()

function buildFromReturn(overrides?: { insert?: typeof mockInsert }) {
  const eqChain = { eq: vi.fn().mockReturnThis(), neq: vi.fn().mockReturnThis(), maybeSingle: mockMaybeSingle }
  return {
    select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue(eqChain) }),
    insert: overrides?.insert ?? mockInsert,
    update: vi.fn().mockReturnValue({ eq: mockUpdate }),
  }
}

vi.mock('../../../../lib/supabase/service', () => ({
  getSupabaseServiceClient: vi.fn(() => ({
    rpc: mockRateCheck,
    from: mockFrom.mockImplementation(() => buildFromReturn()),
  })),
}))

const mockSend = vi.fn().mockResolvedValue({ messageId: 'x', provider: 'ses' })
vi.mock('../../../../lib/email/service', () => ({
  getEmailService: () => ({ send: mockSend }),
}))

vi.mock('../../../../lib/cms/site-context', () => ({
  getSiteContext: vi.fn().mockResolvedValue({ siteId: 'test-site-uuid', orgId: 'org-1', defaultLocale: 'pt-BR' }),
}))

vi.mock('../../../../lib/turnstile', () => ({
  verifyTurnstileToken: vi.fn().mockResolvedValue(true),
}))

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  getClient: () => ({}),
}))

vi.mock('../../../../lib/request-ip', () => ({
  getClientIp: vi.fn().mockReturnValue('127.0.0.1'),
  isValidInet: vi.fn().mockReturnValue(true),
}))

import { subscribeNewsletterInline } from '../../../../src/app/(public)/actions/newsletter-inline'

describe('subscribeNewsletterInline', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns error for invalid email', async () => {
    const fd = new FormData()
    fd.set('email', 'not-an-email')
    fd.set('newsletter_id', 'main-pt')
    fd.set('locale', 'pt-BR')

    const result = await subscribeNewsletterInline(undefined, fd)
    expect(result.error).toBeDefined()
    expect(result.success).toBeFalsy()
    expect(result.code).toBe('invalid_email')
  })

  it('returns success for valid email', async () => {
    mockRateCheck.mockResolvedValueOnce({ data: true, error: null })
    const fd = new FormData()
    fd.set('email', 'user@example.com')
    fd.set('newsletter_id', 'main-en')
    fd.set('locale', 'en')
    fd.set('turnstile_token', 'ok-token')

    const result = await subscribeNewsletterInline(undefined, fd)
    expect(result.success).toBe(true)
  })

  it('returns rate-limited error', async () => {
    mockRateCheck.mockResolvedValueOnce({ data: false, error: null })
    const fd = new FormData()
    fd.set('email', 'user@example.com')
    fd.set('newsletter_id', 'main-pt')
    fd.set('locale', 'pt-BR')
    fd.set('turnstile_token', 'ok-token')

    const result = await subscribeNewsletterInline(undefined, fd)
    expect(result.error).toMatch(/rate|limit|tente/i)
    expect(result.code).toBe('rate_limited')
  })

  it('builds confirmation URL with /newsletter/confirm/{token} path', async () => {
    mockRateCheck.mockResolvedValueOnce({ data: true, error: null })
    mockSend.mockResolvedValueOnce({ messageId: 'x', provider: 'ses' })

    const fd = new FormData()
    fd.set('email', 'user@example.com')
    fd.set('newsletter_id', 'main-en')
    fd.set('locale', 'en')
    fd.set('turnstile_token', 'ok-token')

    await subscribeNewsletterInline(undefined, fd)

    expect(mockSend).toHaveBeenCalledOnce()
    const html = mockSend.mock.calls[0][0].html as string
    expect(html).toMatch(/\/newsletter\/confirm\/[a-f0-9]+/)
    expect(html).not.toContain('?token=')
  })

  it('insert payload includes ip and user_agent', async () => {
    mockRateCheck.mockResolvedValueOnce({ data: true, error: null })
    mockSend.mockResolvedValueOnce({ messageId: 'x', provider: 'ses' })

    const fd = new FormData()
    fd.set('email', 'user@example.com')
    fd.set('newsletter_id', 'main-en')
    fd.set('locale', 'en')
    fd.set('turnstile_token', 'ok-token')

    await subscribeNewsletterInline(undefined, fd)

    expect(mockInsert).toHaveBeenCalledOnce()
    const payload = mockInsert.mock.calls[0][0]
    expect(payload).toHaveProperty('ip')
    expect(payload).toHaveProperty('user_agent')
  })

  it('insert payload includes sanitized utm attribution + referrer', async () => {
    mockRateCheck.mockResolvedValueOnce({ data: true, error: null })
    mockSend.mockResolvedValueOnce({ messageId: 'x', provider: 'ses' })

    const fd = new FormData()
    fd.set('email', 'user@example.com')
    fd.set('newsletter_id', 'main-en')
    fd.set('locale', 'en')
    fd.set('turnstile_token', 'ok-token')
    fd.set('utm_source', 'newsletter')
    fd.set('utm_campaign', 'ai-empire')
    fd.set('utm_medium', 'email')

    await subscribeNewsletterInline(undefined, fd)

    expect(mockInsert).toHaveBeenCalledOnce()
    const payload = mockInsert.mock.calls[0][0]
    expect(payload.utm_campaign).toBe('ai-empire')
    expect(payload.utm_source).toBe('newsletter')
    expect(payload.utm_medium).toBe('email')
    // unset UTM params are stored as null
    expect(payload.utm_term).toBeNull()
    expect(payload).toHaveProperty('referrer')
  })

  it('caps overly long utm values at 200 chars and drops control chars', async () => {
    mockRateCheck.mockResolvedValueOnce({ data: true, error: null })
    mockSend.mockResolvedValueOnce({ messageId: 'x', provider: 'ses' })

    const fd = new FormData()
    fd.set('email', 'user@example.com')
    fd.set('newsletter_id', 'main-en')
    fd.set('locale', 'en')
    fd.set('turnstile_token', 'ok-token')
    fd.set('utm_campaign', 'a'.repeat(500) + '\n\tinjected')

    await subscribeNewsletterInline(undefined, fd)

    const payload = mockInsert.mock.calls[0][0]
    expect((payload.utm_campaign as string).length).toBe(200)
    expect(payload.utm_campaign).not.toContain('\n')
    expect(payload.utm_campaign).not.toContain('\t')
  })

  it('rate check receives p_ip', async () => {
    mockRateCheck.mockResolvedValueOnce({ data: true, error: null })
    mockSend.mockResolvedValueOnce({ messageId: 'x', provider: 'ses' })

    const fd = new FormData()
    fd.set('email', 'user@example.com')
    fd.set('newsletter_id', 'main-en')
    fd.set('locale', 'en')
    fd.set('turnstile_token', 'ok-token')

    await subscribeNewsletterInline(undefined, fd)

    expect(mockRateCheck).toHaveBeenCalledWith('newsletter_rate_check', expect.objectContaining({ p_ip: expect.any(String) }))
  })

  it('returns email_failed error when email send fails', async () => {
    mockRateCheck.mockResolvedValueOnce({ data: true, error: null })
    mockSend.mockRejectedValueOnce(new Error('SMTP timeout'))

    const fd = new FormData()
    fd.set('email', 'user@example.com')
    fd.set('newsletter_id', 'main-en')
    fd.set('locale', 'en')
    fd.set('turnstile_token', 'ok-token')

    const result = await subscribeNewsletterInline(undefined, fd)
    expect(result.success).toBeFalsy()
    expect(result.error).toBe('email_failed')
    expect(result.code).toBe('email_failed')
  })

  it('returns success without email for already-confirmed subscription', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: 'existing-1', status: 'confirmed' }, error: null })

    const fd = new FormData()
    fd.set('email', 'user@example.com')
    fd.set('newsletter_id', 'main-en')
    fd.set('locale', 'en')
    fd.set('turnstile_token', 'ok-token')

    const result = await subscribeNewsletterInline(undefined, fd)
    expect(result.success).toBe(true)
    expect(mockSend).not.toHaveBeenCalled()
    expect(result).toStrictEqual({ success: true })
  })

  it('new subscriber returns the identical body { success: true }', async () => {
    const result = await subscribeNewsletterInline(undefined, raceForm())
    expect(result).toStrictEqual({ success: true })
  })

  it('missing turnstile token / failed verification -> code verification', async () => {
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'site-key'
    try {
      const fd = raceForm()
      fd.set('turnstile_token', '')
      expect((await subscribeNewsletterInline(undefined, fd)).code).toBe('verification')
      const { verifyTurnstileToken } = await import('../../../../lib/turnstile')
      vi.mocked(verifyTurnstileToken).mockResolvedValueOnce(false)
      expect((await subscribeNewsletterInline(undefined, raceForm())).code).toBe('verification')
    } finally {
      delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
    }
  })

  it('campo turnstile_token ausente (fd.delete): com chave -> verification', async () => {
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'site-key'
    try {
      const fd = raceForm()
      fd.delete('turnstile_token')
      expect((await subscribeNewsletterInline(undefined, fd)).code).toBe('verification')
    } finally {
      delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
    }
  })

  it('campo turnstile_token ausente (fd.delete): sem chave -> success', async () => {
    delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
    const fd = raceForm()
    fd.delete('turnstile_token')
    expect(await subscribeNewsletterInline(undefined, fd)).toStrictEqual({ success: true })
  })

  it('insert error (non-23505) -> code internal', async () => {
    mockInsert.mockResolvedValueOnce({ data: null, error: { code: '500', message: 'boom' } })
    const r = await subscribeNewsletterInline(undefined, raceForm())
    expect(r.code).toBe('internal')
    expect(r.error).toBe('Internal error. Try again.')
  })

  it('update error on existing pending row -> code internal', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: { id: 'e1', status: 'pending_confirmation' }, error: null })
    mockUpdate.mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
    const r = await subscribeNewsletterInline(undefined, raceForm())
    expect(r.code).toBe('internal')
  })

  it('23505-race fallback com erro no update de conserto -> code internal', async () => {
    const { fallbackChain } = mockRaceFallbackFlow([])
    fallbackChain.select.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    const r = await subscribeNewsletterInline(undefined, raceForm())
    expect(r.code).toBe('internal')
  })

  it('outer catch -> code internal', async () => {
    mockRateCheck.mockRejectedValueOnce(new Error('boom'))
    const r = await subscribeNewsletterInline(undefined, raceForm())
    expect(r.code).toBe('internal')
  })

  /**
   * 23505-race fallback (mirrors subscribe-newsletters.ts):
   * select misses the row (e.g. status='unsubscribed' excluded by .neq),
   * insert hits the unique constraint, and the action must reactivate the row
   * IN PLACE — writing the new token hash — before emailing a confirm link.
   * Without that write the emailed token isn't in the DB → 'Link não encontrado'.
   */
  function mockRaceFallbackFlow(updatedRows: Array<{ id: string }>) {
    const fallbackChain = {
      eq: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(),
      select: vi.fn().mockResolvedValue({ data: updatedRows, error: null }),
    }
    const fallbackUpdateMock = vi.fn().mockReturnValue(fallbackChain)
    mockInsert.mockResolvedValueOnce({ data: null, error: { code: '23505', message: 'duplicate key' } })
    // from() call order: 1 existing select · 2 insert (23505) · 3 fallback
    // update · 4 newsletter_types lookup (base impl). mockImplementationOnce
    // survives the base-implementation reset done by the service mock factory.
    mockFrom
      .mockImplementationOnce(() => buildFromReturn())
      .mockImplementationOnce(() => buildFromReturn())
      .mockImplementationOnce(() => ({ update: fallbackUpdateMock }))
    return { fallbackUpdateMock, fallbackChain }
  }

  function raceForm(): FormData {
    const fd = new FormData()
    fd.set('email', 'ghost@example.com')
    fd.set('newsletter_id', 'main-en')
    fd.set('locale', 'en')
    fd.set('turnstile_token', 'ok-token')
    return fd
  }

  it('FIX: 23505-race fallback reactivates the row with the NEW token before emailing the confirm link', async () => {
    const { fallbackUpdateMock, fallbackChain } = mockRaceFallbackFlow([{ id: 'sub-ghost' }])

    const result = await subscribeNewsletterInline(undefined, raceForm())

    expect(result.success).toBe(true)
    expect(fallbackUpdateMock).toHaveBeenCalledOnce()
    const payload = fallbackUpdateMock.mock.calls[0]![0] as Record<string, unknown>
    // Row fully reactivated: pending + un-unsubscribed + fresh hashed token
    // (the SAME token the confirm email carries — sha256 hex at rest).
    expect(payload.status).toBe('pending_confirmation')
    expect(payload.unsubscribed_at).toBeNull()
    expect(payload.confirmation_token_hash).toMatch(/^[a-f0-9]{64}$/)
    expect(payload).toHaveProperty('ip')
    expect(payload).toHaveProperty('user_agent')
    // Guard pinned at the query level: suppressed/confirmed rows excluded.
    expect(fallbackChain.neq).toHaveBeenCalledWith('status', 'bounced')
    expect(fallbackChain.neq).toHaveBeenCalledWith('status', 'complained')
    expect(fallbackChain.neq).toHaveBeenCalledWith('status', 'confirmed')
    // ≥1 row updated → fresh double opt-in: confirm email goes out.
    expect(mockSend).toHaveBeenCalledOnce()
  })

  it('23505-race fallback never resurrects suppressed rows: 0 rows updated → silent ok, NO confirm email', async () => {
    const { fallbackUpdateMock } = mockRaceFallbackFlow([])

    const result = await subscribeNewsletterInline(undefined, raceForm())

    // No-oracle response: looks like success, but nothing was emailed —
    // the token was never persisted, so a confirm link would be dead.
    expect(result.success).toBe(true)
    expect(fallbackUpdateMock).toHaveBeenCalledOnce()
    expect(mockSend).not.toHaveBeenCalled()
  })
})
