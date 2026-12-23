// @vitest-environment node
//
// Welcome and confirmation mail: final HTML and text as handed to SES.
import { describe, it, expect, vi, beforeEach } from 'vitest'

process.env.CRON_SECRET = 'test-secret'

const mockSend = vi.fn()
vi.mock('../../../lib/email/service', () => ({ getEmailService: () => ({ send: mockSend }) }))

import { sendWelcomeEmail } from '../../../lib/newsletter/welcome-email'
import { sendNewsletterConfirmEmail, buildConfirmUrl } from '../../../lib/newsletter/confirm-email'

type Sent = { html: string; text: string; metadata: { headers?: Record<string, string> } }
const MARKER = /__[A-Z][A-Z_]*_URL__/

beforeEach(() => {
  mockSend.mockReset()
  mockSend.mockResolvedValue({ messageId: 'm', provider: 'ses' })
})

describe('transactional newsletter mail links', () => {
  it('welcome carries the recipient unsubscribe link in body, text and header', async () => {
    const unsubscribeUrl = 'https://example.com/api/newsletters/unsubscribe?token=abc123'
    await sendWelcomeEmail({
      to: 'um@example.com', locale: 'pt-BR', unsubscribeUrl,
      archiveUrl: 'https://example.com/pt/newsletter/archive',
      newsletterNames: [{ name: 'Main', tagline: 'weekly', color: '#FF8240' }],
    })
    const sent = mockSend.mock.calls[0]![0] as Sent
    expect(sent.html).toContain(`href="${unsubscribeUrl}"`)
    expect(sent.html).toContain('href="https://example.com/pt/newsletter/archive"')
    expect(sent.text).toContain(unsubscribeUrl)
    expect(sent.metadata.headers?.['List-Unsubscribe']).toBe(`<${unsubscribeUrl}>`)
    expect(sent.metadata.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
    expect(sent.html + sent.text).not.toMatch(MARKER)
  })

  it('confirmation carries the confirm link untouched and no marker', async () => {
    await sendNewsletterConfirmEmail({ to: 'um@example.com', rawToken: 'tok', locale: 'en' })
    const sent = mockSend.mock.calls[0]![0] as Sent
    expect(sent.html).toContain(`href="${buildConfirmUrl('tok', 'en')}"`)
    expect(sent.text).toContain(buildConfirmUrl('tok', 'en'))
    expect(sent.html + sent.text).not.toMatch(MARKER)
  })
})
