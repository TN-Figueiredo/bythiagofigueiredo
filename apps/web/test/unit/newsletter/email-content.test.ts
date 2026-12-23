// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { buildNewsletterContentHtml } from '../../../lib/newsletter/email-content'
import { sanitizeForEmail } from '../../../lib/newsletter/email-sanitizer'

const base = { subject: 'Assunto', content_html: null, content_mdx: null }

describe('buildNewsletterContentHtml', () => {
  it('prefere content_html, depois content_mdx, depois o assunto, sempre limpo', () => {
    expect(buildNewsletterContentHtml({ ...base, content_html: '<p>a</p>' }, '#112233'))
      .toBe(sanitizeForEmail('<p>a</p>', '#112233'))
    expect(buildNewsletterContentHtml({ ...base, content_mdx: 'b<script>x()</script>' }, '#112233'))
      .toBe(sanitizeForEmail('<p>b</p>', '#112233'))
    expect(buildNewsletterContentHtml(base, null)).toBe(sanitizeForEmail('<p>Assunto</p>', '#FF8240'))
  })
})
