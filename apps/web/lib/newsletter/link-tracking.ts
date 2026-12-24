import type { SupabaseClient } from '@supabase/supabase-js'
import * as Sentry from '@sentry/nextjs'
import { generateShortCode } from '../../src/lib/links/auto-link'

// Never tracked nor shortened, in either mode.
const SKIP_PATTERNS = [
  /^mailto:/i,
  /^tel:/i,
  /^#/,
  // Per-recipient markers (__UNSUB_URL__, ...) are replaced after this step.
  /__[A-Z][A-Z_]*_URL__/,
  /\/newsletter\/archive\//i,
  /\/newsletter\/unsubscribe/i,
  /\/newsletter\/preferences/i,
  /\/api\/newsletters\/unsubscribe/i,
  /\/unsubscribe\//i,
  /list-unsubscribe/i,
]

// Links are swapped tag by tag, stepping over quoted values: a `<a href=` written
// inside an attribute value is that value, and matching it would consume its
// closing quote and turn the text into new attributes. Editing the parsed tree
// was not used because re-serializing changes the rendered e-mail document.
const TAG = /<[a-z](?:"[^"]*"|[^">])*>/gi
const ANCHOR_HREF = /^<a((?:\s+[^\s=>"]+(?:="[^"]*")?)*?)\shref="([^"]+)"([\s\S]*)>$/i

function replaceAnchorHref(
  html: string,
  fn: (match: string, before: string, href: string, after: string) => string,
): string {
  return html.replace(TAG, (tag) => tag.replace(ANCHOR_HREF, fn))
}

// An href read from the HTML still carries the entities; the address it names does not.
const ENTITIES: Record<string, string> = { '&amp;': '&', '&quot;': '"', '&lt;': '<', '&gt;': '>', '&nbsp;': '\u00a0' }
const decodeHref = (href: string) => href.replace(/&(?:amp|quot|lt|gt|nbsp);/g, (e) => ENTITIES[e]!)

// ---------------------------------------------------------------------------
// Legacy tracker — encodes the destination URL inline in the click-tracking
// URL. Used when LINKS_NEWSLETTER_REWRITE_ENABLED is false.
// ---------------------------------------------------------------------------
export function rewriteLinksForTracking(html: string, sendId: string, baseUrl: string): string {
  if (!html) return ''

  return replaceAnchorHref(
    html,
    (match, before, href, after) => {
      if (SKIP_PATTERNS.some((pat) => pat.test(href))) {
        return match
      }

      const encodedUrl = Buffer.from(decodeHref(href)).toString('base64url')
      const trackingUrl = `${baseUrl}/api/newsletters/track/click?s=${sendId}&u=${encodedUrl}`
      return `<a${before} href="${trackingUrl}"${after}>`
    },
  )
}

// ---------------------------------------------------------------------------
// Unified rewriter — persists each destination as a `tracked_links` row
// (source_type='newsletter') and rewrites every href to the short-domain
// redirect URL with UTM params appended.
//
// Behaviour contract:
//   - A link belongs to one edition (tag `edition:<id>`) and is reused by
//     destination within it, so a re-run keeps the same code. No index makes
//     that pair unique: two runs at once may each create one, and both work.
//   - source_id stays null: (site_id, source_type, source_id) is unique, so an
//     edition id there would allow a single link per edition.
//   - The UTM values live on the row, which is what /go applies to the
//     destination.
//   - A destination without a code keeps its original href, and Sentry is told.
// ---------------------------------------------------------------------------
export interface RewriteResult {
  html: string
  linkCount: number
}

const CODE_ATTEMPTS = 3

// /go builds the redirect with `new URL`, so only absolute web addresses.
function isShortenable(href: string): boolean {
  return !SKIP_PATTERNS.some((pat) => pat.test(href)) && /^https?:\/\//i.test(href) && URL.canParse(decodeHref(href))
}

function reportUncreated(editionId: string, count: number, errorCodes: string[]): void {
  // No URL nor database message: both can carry personal data.
  Sentry.captureMessage(`Newsletter edition ${editionId}: ${count} link(s) kept the original address`, {
    level: 'warning',
    tags: { component: 'newsletter', phase: 'link_tracking', editionId },
    extra: { editionId, count, errorCodes },
  })
}

async function ensureShortCodes(opts: {
  supabase: SupabaseClient
  siteId: string
  editionId: string
  campaign: string
  destinations: string[]
}): Promise<Map<string, string>> {
  const { supabase, siteId, editionId, campaign, destinations } = opts
  const utmFor = (destination: string) =>
    destination.includes('utm_source')
      ? { utm_source: null, utm_medium: null, utm_campaign: null }
      : { utm_source: 'newsletter', utm_medium: 'email', utm_campaign: campaign }

  const editionTag = `edition:${editionId}`

  // Only links that will still redirect when the reader clicks.
  const { data: existing, error: lookupError } = await supabase
    .from('tracked_links')
    .select('destination_url, code')
    .eq('site_id', siteId)
    .eq('source_type', 'newsletter')
    .eq('active', true)
    .is('deleted_at', null)
    .is('password_hash', null)
    .is('expires_at', null)
    .is('click_limit', null)
    .is('activates_at', null)
    .contains('tags', [editionTag])
    .order('created_at', { ascending: false })

  const codes = new Map<string, string>()
  // Without the lookup there is no telling which links are missing.
  if (lookupError) {
    reportUncreated(editionId, destinations.length, [lookupError.code])
    return codes
  }

  for (const link of existing ?? []) {
    codes.set(link.destination_url as string, link.code as string)
  }

  const errorCodes: string[] = []
  for (const destination of destinations) {
    if (codes.has(destination)) continue
    for (let attempt = 1; attempt <= CODE_ATTEMPTS; attempt++) {
      const code = generateShortCode()
      const { error } = await supabase.from('tracked_links').insert({
        site_id: siteId,
        code,
        destination_url: destination,
        source_type: 'newsletter',
        source_id: null,
        tags: [editionTag],
        ...utmFor(destination),
      })
      if (!error) {
        codes.set(destination, code)
        break
      }
      // 23505 = the code is taken.
      if (error.code !== '23505' || attempt === CODE_ATTEMPTS) {
        errorCodes.push(error.code)
        break
      }
    }
  }
  if (errorCodes.length > 0) reportUncreated(editionId, errorCodes.length, errorCodes)

  return codes
}

export async function rewriteLinksUnified(opts: {
  html: string
  supabase: SupabaseClient
  siteId: string
  editionId: string
  shortDomain: string
  campaignSlug: string
}): Promise<RewriteResult> {
  const { html, supabase, siteId, editionId, shortDomain, campaignSlug } = opts
  if (!html) return { html: '', linkCount: 0 }

  // 1. Collect every unique destination that should be shortened.
  const destinations = new Set<string>()
  replaceAnchorHref(html, (match, _before, href) => {
    if (isShortenable(href)) destinations.add(decodeHref(href))
    return match
  })

  if (destinations.size === 0) return { html, linkCount: 0 }

  // The database trims and collapses hyphens on write; store it that way so the
  // next lookup matches.
  const campaign =
    campaignSlug.replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '') || `newsletter-${editionId.slice(0, 8)}`

  // 2. Find or create the short links.
  const codes = await ensureShortCodes({ supabase, siteId, editionId, campaign, destinations: [...destinations] })

  // 3. Rewrite the hrefs that got a code.
  let linkCount = 0
  const rewritten = replaceAnchorHref(
    html,
    (match, before, href, after) => {
      if (!isShortenable(href)) return match
      const destination = decodeHref(href)
      const code = codes.get(destination)
      if (!code) return match
      // The query belongs to the short URL, which has none of its own.
      const utmSuffix = destination.includes('utm_source')
        ? ''
        : `?utm_source=newsletter&amp;utm_medium=email&amp;utm_campaign=${encodeURIComponent(campaign)}`
      linkCount++
      return `<a${before} href="https://${shortDomain}/${code}${utmSuffix}"${after}>`
    },
  )

  return { html: rewritten, linkCount }
}
