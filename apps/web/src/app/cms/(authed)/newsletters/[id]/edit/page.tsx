import { notFound } from 'next/navigation'
import { cookies } from 'next/headers'
import { createServerClient } from '@tn-figueiredo/auth-nextjs'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { getSiteContext } from '@/lib/cms/site-context'
import { EditionEditor } from './edition-editor'
import { requireCmsPage } from '@/lib/cms/require-cms-page'

export const dynamic = 'force-dynamic'

export default async function EditEditionPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireCmsPage()
  const { id } = await params
  const ctx = await getSiteContext()
  const siteTimezone = ctx.timezone
  const supabase = getSupabaseServiceClient()

  const { data: edition } = await supabase
    .from('newsletter_editions')
    .select('*, newsletter_types(name, color, sender_name, sender_email)')
    .eq('id', id)
    .maybeSingle()

  if (!edition || edition.site_id !== ctx.siteId) return notFound()

  // Compute display ID: rank among all editions for this site ordered by created_at ASC
  const { count: positionCount } = await supabase
    .from('newsletter_editions')
    .select('id', { count: 'exact', head: true })
    .eq('site_id', ctx.siteId)
    .lte('created_at', edition.created_at)

  const displayId = `#${String(positionCount ?? 1).padStart(3, '0')}`

  const { count: subscriberCount } = await supabase
    .from('newsletter_subscriptions')
    .select('id', { count: 'exact', head: true })
    .eq('newsletter_id', edition.newsletter_type_id)
    .eq('status', 'confirmed')

  const { data: types } = await supabase
    .from('newsletter_types')
    .select('id, name, color')
    .eq('site_id', ctx.siteId)
    .eq('active', true)
    .order('sort_order')

  const cookieStore = await cookies()
  const userClient = createServerClient({
    env: {
      apiBaseUrl: process.env.NEXT_PUBLIC_API_URL ?? '',
      supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
      supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        for (const { name, value, options } of list) cookieStore.set(name, value, options)
      },
    },
  })
  const { data: { user } } = await userClient.auth.getUser()

  return (
    <EditionEditor
      displayId={displayId}
      siteTimezone={siteTimezone}
      nowMs={Date.now()}
      edition={{
        id: edition.id,
        subject: edition.subject,
        preheader: edition.preheader,
        content_json: edition.content_json,
        content_html: edition.content_html,
        status: edition.status,
        notes: edition.notes,
        newsletter_type_id: edition.newsletter_type_id,
        newsletter_types: edition.newsletter_types,
        segment: edition.segment,
        web_archive_enabled: edition.web_archive_enabled ?? true,
        scheduled_at: edition.scheduled_at ?? null,
        stats_delivered: edition.stats_delivered ?? null,
        stats_opens: edition.stats_opens ?? null,
        stats_clicks: edition.stats_clicks ?? null,
        stats_bounces: edition.stats_bounces ?? null,
        error_message: edition.error_message ?? null,
      }}
      subscriberCount={subscriberCount ?? 0}
      types={(types ?? []).map((t) => ({
        id: t.id as string,
        name: t.name as string,
        color: (t.color ?? '#7c3aed') as string,
      }))}
      userEmail={user?.email ?? ''}
      siteId={ctx.siteId}
      locale={(ctx.defaultLocale ?? 'pt-BR') as 'en' | 'pt-BR'}
    />
  )
}
