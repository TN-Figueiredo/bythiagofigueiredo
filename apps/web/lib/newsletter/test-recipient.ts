// Who may receive a test send. Shared by the editor and the test center.

import { createHash } from 'node:crypto'
import { getSupabaseServiceClient } from '@/lib/supabase/service'

export type TestRecipientRefusal = 'recipient_suppressed' | 'recipient_bounced' | 'recipient_check_failed'

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

/**
 * The real send only mails confirmed subscriptions, so an address that bounced,
 * complained or unsubscribed gets no test either. Unsubscribed addresses are
 * stored as their SHA-256. A failed lookup refuses the send.
 *
 * Unsubscribing is marketing consent, so it never blocks a test that the logged
 * user asks to their own address. A permanent bounce or a complaint still does.
 */
export async function testRecipientRefusal(opts: {
  email: string
  userEmail: string | undefined
  siteId: string
  typeId: string | null
}): Promise<TestRecipientRefusal | null> {
  const { email, userEmail, siteId, typeId } = opts
  const isSelf = email.toLowerCase() === userEmail?.toLowerCase()
  const { data, error } = await getSupabaseServiceClient()
    .from('newsletter_subscriptions')
    .select('status, newsletter_id')
    .eq('site_id', siteId)
    .in('email', [email, sha256(email.toLowerCase()), sha256(email)])
  if (error || !data) return 'recipient_check_failed'
  if (data.some((s) => s.status === 'confirmed' && s.newsletter_id === typeId)) return null
  const has = (status: string) => data.some((s) => s.status === status)
  // The SES webhook only writes 'bounced' on a subscription for a hard bounce.
  if (has('bounced')) return 'recipient_bounced'
  if (has('complained') || (!isSelf && has('unsubscribed'))) return 'recipient_suppressed'
  return null
}
