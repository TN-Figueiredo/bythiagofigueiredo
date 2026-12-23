import { recordClick, type RecordClickInput } from './click-recorder'
import type { ResolvedLink } from './resolver'

/**
 * Regra única de "este link entrega o destino?", usada pela rota /go/[code] e
 * pela página de senha. Devolve a resposta da recusa, ou null se está disponível.
 */
export function linkUnavailable(link: ResolvedLink): Response | null {
  if (
    !link.active ||
    link.deleted_at ||
    (link.expires_at && new Date(link.expires_at) < new Date()) ||
    (link.activates_at && new Date(link.activates_at) > new Date())
  ) {
    return new Response('Gone — this link has expired.', { status: 410 })
  }

  if (link.click_limit && link.total_clicks >= link.click_limit) {
    return new Response('Gone — this link has reached its click limit.', { status: 410 })
  }

  return null
}

export function recordLinkClick(
  link: ResolvedLink,
  siteId: string,
  requestHeaders: Headers,
  referrer: string | null,
  adClickIds: RecordClickInput['adClickIds'],
) {
  return recordClick({
    linkId: link.id,
    siteId,
    ip:
      requestHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() ??
      requestHeaders.get('x-real-ip') ??
      '0.0.0.0',
    userAgent: requestHeaders.get('user-agent') ?? '',
    referrer,
    headers: new Headers(
      [...requestHeaders.entries()].filter(
        ([k]) => k.startsWith('cf-') || k === 'x-forwarded-for',
      ),
    ),
    utmSource: link.utm_source,
    utmMedium: link.utm_medium,
    utmCampaign: link.utm_campaign,
    utmTerm: link.utm_term,
    utmContent: link.utm_content,
    utmId: link.utm_id,
    adClickIds,
  })
}
