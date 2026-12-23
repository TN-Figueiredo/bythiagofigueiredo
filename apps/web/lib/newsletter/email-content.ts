import { sanitizeForEmail } from './email-sanitizer'

/** Color of an edition whose type has none. */
export const DEFAULT_TYPE_COLOR = '#FF8240'

/**
 * Body of an edition as it goes into an e-mail. The real send, the test send
 * and both previews build it here, so they cannot drift apart.
 */
export function buildNewsletterContentHtml(
  edition: { subject: string; content_html: string | null; content_mdx: string | null },
  typeColor: string | null | undefined,
): string {
  return sanitizeForEmail(
    edition.content_html ?? `<p>${edition.content_mdx ?? edition.subject}</p>`,
    typeColor ?? DEFAULT_TYPE_COLOR,
  )
}
