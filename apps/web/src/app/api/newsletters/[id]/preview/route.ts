import { NextResponse } from 'next/server'
import { getSupabaseServiceClient } from '../../../../../../lib/supabase/service'
import { requireSiteScope } from '@tn-figueiredo/auth-nextjs/server'
import { sanitizeForEmail } from '../../../../../../lib/newsletter/email-sanitizer'
import { NEWSLETTER_PREVIEW_CSP } from '../../../../../lib/security/csp'

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params
  const supabase = getSupabaseServiceClient()

  const { data: edition } = await supabase
    .from('newsletter_editions')
    .select('content_html, content_mdx, subject, site_id, newsletter_type_id')
    .eq('id', id)
    .maybeSingle()

  if (!edition) return NextResponse.json({ error: 'not_found' }, { status: 404 })

  // Auth gate: only staff who can view this site's content
  const res = await requireSiteScope({ area: 'cms', siteId: edition.site_id, mode: 'view' })
  if (!res.ok) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  // Same sanitize + style inlining the send applies (cron/send-scheduled-newsletters).
  let html: string
  if (edition.content_html != null) {
    const { data: type } = edition.newsletter_type_id
      ? await supabase.from('newsletter_types').select('color').eq('id', edition.newsletter_type_id).maybeSingle()
      : { data: null }
    html = sanitizeForEmail(edition.content_html, type?.color ?? '#FF8240')
  } else {
    html = wrapBasicHtml(edition.content_mdx ?? '', edition.subject)
  }

  return new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy': NEWSLETTER_PREVIEW_CSP,
    },
  })
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function wrapBasicHtml(mdx: string, subject: string): string {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title>
<style>body{font-family:system-ui;max-width:640px;margin:2rem auto;padding:0 1rem;}</style>
</head><body><pre style="white-space:pre-wrap;">${escapeHtml(mdx)}</pre></body></html>`
}
