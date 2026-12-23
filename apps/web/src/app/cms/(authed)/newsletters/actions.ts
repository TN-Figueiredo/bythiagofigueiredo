'use server'

import { createHash } from 'node:crypto'
import * as Sentry from '@sentry/nextjs'
import { z } from 'zod'
import { revalidatePath, revalidateTag } from 'next/cache'
import { cookies } from 'next/headers'
import { createServerClient } from '@tn-figueiredo/auth-nextjs'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { getSiteContext } from '@/lib/cms/site-context'
import { requireSiteAdminForRow, requireSiteAdminScope, siteAdminOnlyMessage } from '@/lib/cms/auth-guards'
import { requireSiteScope } from '@tn-figueiredo/auth-nextjs/server'
import { getEmailService } from '@/lib/email/service'
import { render } from '@react-email/render'
import { Newsletter } from '@/emails/newsletter'
import { revalidateNewsletterTypeSeo } from '@/lib/seo/cache-invalidation'
import { generateCadenceSlots, describePattern, computeScheduledAt } from '@/lib/newsletter/cadence-slots'
import { trackMediaUsage } from '@/lib/media/track-usage'
import { todayInSiteTz } from '@/lib/cms/format-site-datetime'
import { buildNewsletterContentHtml, DEFAULT_TYPE_COLOR } from '@/lib/newsletter/email-content'
import { checkTestSendLimit, recordTestSend } from '@/lib/newsletter/test-send-limit'
import type { CadencePattern } from '@/lib/newsletter/cadence-pattern'

type ActionResult =
  | { ok: true; editionId?: string }
  | { ok: false; error: string }

async function getUserClient() {
  const cookieStore = await cookies()
  return createServerClient({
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
}

// ─── Degrau "administrar o site" ────────────────────────────────────────────
// Disparo para a base (enviar agora, agendar, reenviar), cancelamento de envio
// já agendado e exclusões que apagam assinantes/edições enviadas são só de quem
// administra o site (org_admin/super_admin). Redigir, editar e mandar TESTE
// continuam com `can_edit_site`.

const SEND_DENIED = { ok: false as const, error: siteAdminOnlyMessage('disparar, agendar ou cancelar o envio de newsletter') }
const DELETE_SENT_DENIED = { ok: false as const, error: siteAdminOnlyMessage('apagar uma edição agendada ou já enviada') }
const DELETE_TYPE_DENIED = { ok: false as const, error: siteAdminOnlyMessage('apagar um tipo de newsletter (apaga os assinantes junto)') }

// Mexer numa edição que o cron já pode enviar é mexer num envio real: o conteúdo
// e o tipo (= a lista de destinatários) passam a ser só de quem administra.
const SCHEDULED_EDIT_DENIED = { ok: false as const, error: 'Esta edição já está agendada; só quem administra o site pode alterá-la.' }
// Escrita condicionada ao status lido e nenhuma linha afetada: outra aba (ou o cron) mudou a edição no meio.
const STATE_CHANGED = { ok: false as const, error: 'O estado da edição mudou enquanto você trabalhava; recarregue a página.' }
/** Estados em que o cron de envio já pegou (ou pode pegar) a edição. */
const ADMIN_ONLY_EDIT_STATUSES = ['scheduled', 'queued', 'sending']

/** Pergunta feita no TOPO, antes de qualquer service client. Falha fechado. */
async function siteAdminAtTop(): Promise<{ admin: boolean; siteId: string }> {
  const ctx = await getSiteContext()
  return { admin: (await requireSiteAdminScope(ctx.siteId)).ok, siteId: ctx.siteId }
}

/**
 * Ação SEMPRE restrita sobre uma edição: administra o site da requisição (antes
 * do service client), pode editar a linha (guarda antigo, lança) e, se a linha
 * for de outro site, administra esse também.
 */
async function requireAdminForEdition(editionId: string): Promise<boolean> {
  const top = await siteAdminAtTop()
  if (!top.admin) return false
  const row = await requireSiteAdminForRow('newsletter_editions', editionId)
  return row.siteId === top.siteId || (await requireSiteAdminScope(row.siteId)).ok
}

/**
 * Ação restrita só em parte dos casos (ex.: cancelar só exige o degrau quando a
 * edição está agendada). Mesma pergunta no topo; devolve se quem chama
 * administra o site DA LINHA, para a action decidir depois de ler o status.
 */
async function editScopeWithAdminFlag(
  editionId: string,
  top?: { admin: boolean; siteId: string },
): Promise<boolean> {
  top ??= await siteAdminAtTop()
  const row = await requireSiteAdminForRow('newsletter_editions', editionId)
  if (!top.admin) return false
  return row.siteId === top.siteId || (await requireSiteAdminScope(row.siteId)).ok
}

// ─── Edition CRUD ───────────────────────────────────────────────────────────

/**
 * Só os campos de CONTEÚDO que o editor envia (`getSavePayload` e
 * `handleTypeChange` em `[id]/edit/edition-editor.tsx`). `.strict()`: qualquer
 * outra chave (status, scheduled_at, site_id, contadores…) recusa a chamada
 * inteira — status e agenda só mudam pelas actions próprias, para ninguém por aqui.
 */
const SaveEditionPatch = z
  .object({
    subject: z.string().optional(),
    preheader: z.string().optional(),
    content_json: z.string().optional(),
    content_html: z.string().optional(),
    content_mdx: z.string().optional(),
    segment: z.string().optional(),
    notes: z.string().optional(),
    newsletter_type_id: z.string().min(1).nullable().optional(),
  })
  .strict()

export async function saveEdition(
  editionId: string,
  patch: z.input<typeof SaveEditionPatch>,
): Promise<ActionResult> {
  // Antes de qualquer acesso ao banco: o tipo TypeScript não segura um POST forjado.
  const parsed = SaveEditionPatch.safeParse(patch)
  if (!parsed.success) {
    const campos = parsed.error.issues
      .flatMap((i) => (i.code === 'unrecognized_keys' ? i.keys : [i.path.join('.')]))
      .join(', ')
    return { ok: false, error: `Campo não aceito ao salvar a edição: ${campos}. Nada foi salvo.` }
  }

  const dbPatch: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(parsed.data)) {
    if (value !== undefined) dbPatch[key] = value
  }
  if (parsed.data.content_json) {
    try {
      dbPatch.content_json = JSON.parse(parsed.data.content_json)
    } catch {
      return { ok: false, error: 'Campo não aceito ao salvar a edição: content_json (não é JSON válido). Nada foi salvo.' }
    }
  }
  dbPatch.updated_at = new Date().toISOString()

  const isSiteAdmin = await editScopeWithAdminFlag(editionId)
  const supabase = getSupabaseServiceClient()

  const { data: current } = await supabase
    .from('newsletter_editions')
    .select('status, site_id')
    .eq('id', editionId)
    .single()

  const editableStatuses = ['idea', 'draft', 'ready', 'scheduled']
  if (!current || !editableStatuses.includes(current.status)) {
    return { ok: false, error: 'edition_locked' }
  }
  if (ADMIN_ONLY_EDIT_STATUSES.includes(current.status) && !isSiteAdmin) return SCHEDULED_EDIT_DENIED

  // O tipo decide para quem a edição vai: tem de ser do mesmo site da edição.
  if (typeof parsed.data.newsletter_type_id === 'string') {
    const { data: type } = await supabase
      .from('newsletter_types')
      .select('id')
      .eq('id', parsed.data.newsletter_type_id)
      .eq('site_id', current.site_id)
      .single()
    if (!type) return { ok: false, error: 'type_not_found' }
  }

  const { data: rows, error } = await supabase
    .from('newsletter_editions')
    .update(dbPatch)
    .eq('id', editionId)
    .eq('status', current.status)
    .select('id')
  if (error) return { ok: false, error: error.message }
  if (!rows || rows.length === 0) return STATE_CHANGED
  revalidateNewsletterHub()
  return { ok: true }
}

export async function createEdition(
  data: {
    subject: string
    preheader?: string
    content_json?: string
    content_html?: string
    newsletter_type_id?: string | null
    segment?: string
  },
): Promise<ActionResult> {
  if (!data.subject?.trim()) return { ok: false, error: 'subject_required' }

  const ctx = await getSiteContext()
  const res = await requireSiteScope({ area: 'cms', siteId: ctx.siteId, mode: 'edit' })
  if (!res.ok) throw new Error(res.reason === 'unauthenticated' ? 'unauthenticated' : 'forbidden')

  const supabase = getSupabaseServiceClient()

  if (data.newsletter_type_id) {
    const { data: type } = await supabase
      .from('newsletter_types')
      .select('id, active')
      .eq('id', data.newsletter_type_id)
      .eq('site_id', ctx.siteId)
      .single()

    if (!type) return { ok: false, error: 'type_not_found' }
    if (!type.active) return { ok: false, error: 'type_inactive' }
  }

  const userClient = await getUserClient()
  const { data: { user } } = await userClient.auth.getUser()

  const insertPayload: Record<string, unknown> = {
    site_id: ctx.siteId,
    newsletter_type_id: data.newsletter_type_id ?? null,
    subject: data.subject.trim(),
    status: 'draft',
    created_by: user?.id,
  }
  if (data.preheader) insertPayload.preheader = data.preheader
  if (data.content_json) insertPayload.content_json = JSON.parse(data.content_json)
  if (data.content_html) insertPayload.content_html = data.content_html
  if (data.segment) insertPayload.segment = data.segment

  const { data: row, error } = await supabase
    .from('newsletter_editions')
    .insert(insertPayload)
    .select('id')
    .single()
  if (error) return { ok: false, error: error.message }
  revalidateNewsletterHub()
  return { ok: true, editionId: row.id }
}

export async function createIdea(
  title: string,
  notes?: string,
  typeId?: string,
): Promise<ActionResult> {
  if (!title?.trim()) return { ok: false, error: 'title_required' }

  const ctx = await getSiteContext()
  const res = await requireSiteScope({ area: 'cms', siteId: ctx.siteId, mode: 'edit' })
  if (!res.ok) throw new Error(res.reason === 'unauthenticated' ? 'unauthenticated' : 'forbidden')

  const userClient = await getUserClient()
  const { data: { user } } = await userClient.auth.getUser()

  const supabase = getSupabaseServiceClient()
  const { data, error } = await supabase
    .from('newsletter_editions')
    .insert({
      site_id: ctx.siteId,
      newsletter_type_id: typeId ?? null,
      subject: title,
      notes: notes ?? null,
      status: 'idea',
      created_by: user?.id ?? null,
    })
    .select('id')
    .single()

  if (error) return { ok: false, error: error.message }
  revalidateNewsletterHub()
  return { ok: true, editionId: data.id }
}

export async function convertIdeaToEdition(
  editionId: string,
  typeId: string,
  subject?: string,
): Promise<ActionResult> {
  await requireSiteAdminForRow('newsletter_editions', editionId)
  const ctx = await getSiteContext()
  const supabase = getSupabaseServiceClient()

  // Verify current status is 'idea'
  const { data: current } = await supabase
    .from('newsletter_editions')
    .select('status')
    .eq('id', editionId)
    .single()
  if (!current || current.status !== 'idea') {
    return { ok: false, error: 'only_ideas_can_be_converted' }
  }

  // Verify type belongs to this site
  const { data: type } = await supabase
    .from('newsletter_types')
    .select('id')
    .eq('id', typeId)
    .eq('site_id', ctx.siteId)
    .single()
  if (!type) return { ok: false, error: 'invalid_type' }

  const updateData: Record<string, unknown> = {
    status: 'draft',
    newsletter_type_id: typeId,
    updated_at: new Date().toISOString(),
  }
  if (subject) updateData.subject = subject

  const { error } = await supabase
    .from('newsletter_editions')
    .update(updateData)
    .eq('id', editionId)
  if (error) return { ok: false, error: error.message }
  revalidateNewsletterHub()
  return { ok: true }
}

export async function duplicateEdition(editionId: string): Promise<ActionResult> {
  await requireSiteAdminForRow('newsletter_editions', editionId)
  const supabase = getSupabaseServiceClient()

  const { data: source } = await supabase
    .from('newsletter_editions')
    .select('subject, preheader, content_json, content_html, content_mdx, newsletter_type_id, segment, site_id')
    .eq('id', editionId)
    .single()
  if (!source) return { ok: false, error: 'not_found' }

  const userClient = await getUserClient()
  const { data: { user } } = await userClient.auth.getUser()

  const { data, error } = await supabase
    .from('newsletter_editions')
    .insert({
      site_id: source.site_id,
      newsletter_type_id: source.newsletter_type_id,
      subject: `Copy of ${source.subject}`,
      preheader: source.preheader,
      content_json: source.content_json,
      content_html: source.content_html,
      content_mdx: source.content_mdx,
      segment: source.segment,
      status: 'draft',
      created_by: user?.id ?? null,
    })
    .select('id')
    .single()
  if (error) return { ok: false, error: error.message }
  revalidateNewsletterHub()
  return { ok: true, editionId: data.id }
}

// ─── Lifecycle Actions ──────────────────────────────────────────────────────

export async function scheduleEdition(
  editionId: string,
  scheduledAt: string,
): Promise<ActionResult & { conflict?: { subject: string; scheduledAt: string } }> {
  if (!(await requireAdminForEdition(editionId))) return SEND_DENIED

  const parsed = new Date(scheduledAt)
  if (isNaN(parsed.getTime())) {
    return { ok: false, error: 'invalid_date_format' }
  }
  if (parsed.getTime() <= Date.now()) {
    return { ok: false, error: 'schedule_in_past' }
  }

  const supabase = getSupabaseServiceClient()

  const { data: edition } = await supabase
    .from('newsletter_editions')
    .select('status, newsletter_type_id')
    .eq('id', editionId)
    .single()

  if (!edition) return { ok: false, error: 'not_found' }

  const schedulableStatuses = ['idea', 'draft', 'ready', 'scheduled']
  if (!schedulableStatuses.includes(edition.status)) {
    return { ok: false, error: 'edition_not_schedulable' }
  }

  let conflict: { subject: string; scheduledAt: string } | undefined
  if (edition.newsletter_type_id) {
    const twoHoursMs = 2 * 60 * 60 * 1000
    const rangeStart = new Date(parsed.getTime() - twoHoursMs).toISOString()
    const rangeEnd = new Date(parsed.getTime() + twoHoursMs).toISOString()

    const { data: conflicts } = await supabase
      .from('newsletter_editions')
      .select('id, subject, scheduled_at')
      .eq('newsletter_type_id', edition.newsletter_type_id)
      .eq('status', 'scheduled')
      .neq('id', editionId)
      .gte('scheduled_at', rangeStart)
      .lte('scheduled_at', rangeEnd)
      .limit(1)

    const firstConflict = conflicts?.[0]
    if (firstConflict) {
      conflict = { subject: firstConflict.subject ?? '', scheduledAt: firstConflict.scheduled_at ?? '' }
    }
  }

  const { error } = await supabase
    .from('newsletter_editions')
    .update({ status: 'scheduled', scheduled_at: scheduledAt })
    .eq('id', editionId)
  if (error) return { ok: false, error: error.message }
  revalidateNewsletterHub()
  return { ok: true, ...(conflict ? { conflict } : {}) }
}

export async function cancelEdition(editionId: string): Promise<ActionResult> {
  const isSiteAdmin = await editScopeWithAdminFlag(editionId)
  const supabase = getSupabaseServiceClient()

  const { data: edition } = await supabase
    .from('newsletter_editions')
    .select('status')
    .eq('id', editionId)
    .single()

  const cancellableStatuses = ['idea', 'draft', 'ready', 'scheduled', 'queued']
  if (!edition || !cancellableStatuses.includes(edition.status)) {
    return { ok: false, error: 'cannot_cancel' }
  }
  // Cancelar um envio REAL (edição agendada) é do degrau; descartar rascunho não.
  if (edition.status === 'scheduled' && !isSiteAdmin) return SEND_DENIED

  const { data: rows, error } = await supabase
    .from('newsletter_editions')
    .update({ status: 'cancelled', scheduled_at: null })
    .eq('id', editionId)
    .eq('status', edition.status)
    .select('id')
  if (error) return { ok: false, error: error.message }
  if (!rows || rows.length === 0) return STATE_CHANGED
  revalidateNewsletterHub()
  return { ok: true }
}

export async function sendNow(editionId: string): Promise<ActionResult> {
  if (!(await requireAdminForEdition(editionId))) return SEND_DENIED
  const supabase = getSupabaseServiceClient()

  const { data: edition } = await supabase
    .from('newsletter_editions')
    .select('status, newsletter_type_id, site_id, social_config')
    .eq('id', editionId)
    .single()
  if (!edition) return { ok: false, error: 'not_found' }

  const sendableStatuses = ['idea', 'draft', 'ready', 'scheduled']
  if (!sendableStatuses.includes(edition.status)) {
    return { ok: false, error: 'cannot_send' }
  }

  if (!edition.newsletter_type_id) {
    return { ok: false, error: 'no_type_assigned' }
  }

  const { count } = await supabase
    .from('newsletter_subscriptions')
    .select('id', { count: 'exact', head: true })
    .eq('newsletter_id', edition.newsletter_type_id)
    .eq('status', 'confirmed')

  if (!count || count === 0) {
    return { ok: false, error: 'no_subscribers' }
  }

  const { error } = await supabase
    .from('newsletter_editions')
    .update({ status: 'scheduled', scheduled_at: new Date().toISOString() })
    .eq('id', editionId)
  if (error) return { ok: false, error: error.message }
  revalidateNewsletterHub()
  // Social auto-share: fire-and-forget
  const editionWithSocial = edition as typeof edition & { social_config?: { enabled: boolean } }
  if (editionWithSocial.social_config?.enabled) {
    import('@/lib/social/create-from-content').then(({ createSocialPostFromContent }) =>
      createSocialPostFromContent({
        supabase: getSupabaseServiceClient(),
        siteId: edition.site_id,
        contentType: 'newsletter',
        contentId: editionId,
        config: editionWithSocial.social_config as unknown as import('@/lib/social/types').SocialConfig,
        origin: 'auto',
        userId: 'system',
      }).catch((err) =>
        Sentry.captureException(err, {
          tags: { context: 'social-auto-share', contentType: 'newsletter' },
          extra: { editionId },
        }),
      ),
    )
  }
  return { ok: true }
}

export async function revertToDraft(editionId: string): Promise<ActionResult> {
  await requireSiteAdminForRow('newsletter_editions', editionId)
  const supabase = getSupabaseServiceClient()

  const { data: edition } = await supabase
    .from('newsletter_editions')
    .select('status')
    .eq('id', editionId)
    .single()
  if (!edition) return { ok: false, error: 'not_found' }

  if (!['cancelled', 'failed'].includes(edition.status)) {
    return { ok: false, error: 'cannot_revert' }
  }

  const { error } = await supabase
    .from('newsletter_editions')
    .update({ status: 'draft', scheduled_at: null, slot_date: null })
    .eq('id', editionId)
  if (error) return { ok: false, error: error.message }
  revalidateNewsletterHub()
  return { ok: true }
}

// ─── Testing & Preview ──────────────────────────────────────────────────────

const testRecipientSchema = z.string().trim().max(254).email()
const SUPPRESSED_STATUSES = ['unsubscribed', 'bounced', 'complained']

/**
 * The real send only mails confirmed subscriptions, so an address that bounced,
 * complained or unsubscribed gets no test either. Unsubscribed addresses are
 * stored as their SHA-256. A failed lookup refuses the send.
 */
async function testRecipientRefusal(
  email: string,
  siteId: string,
  typeId: string | null,
): Promise<'recipient_suppressed' | 'recipient_check_failed' | null> {
  const hash = createHash('sha256').update(email.toLowerCase()).digest('hex')
  const { data, error } = await getSupabaseServiceClient()
    .from('newsletter_subscriptions')
    .select('status, newsletter_id')
    .eq('site_id', siteId)
    .in('email', [email, hash])
  if (error || !data) return 'recipient_check_failed'
  if (data.some((s) => s.status === 'confirmed' && s.newsletter_id === typeId)) return null
  return data.some((s) => SUPPRESSED_STATUSES.includes(s.status as string)) ? 'recipient_suppressed' : null
}

export async function sendTestEmail(
  editionId: string,
  to?: string,
): Promise<{ ok: true; sentTo: string } | { ok: false; error: string }> {
  await requireSiteAdminForRow('newsletter_editions', editionId)
  const supabase = getSupabaseServiceClient()

  const { data: edition } = await supabase
    .from('newsletter_editions')
    .select('subject, preheader, content_html, content_mdx, newsletter_type_id, site_id, status, test_sent_at')
    .eq('id', editionId)
    .single()
  if (!edition) return { ok: false, error: 'not_found' }

  const testableStatuses = ['idea', 'draft', 'ready']
  if (!testableStatuses.includes(edition.status)) {
    return { ok: false, error: 'edition_not_testable' }
  }

  if (edition.test_sent_at) {
    const lastSent = new Date(edition.test_sent_at).getTime()
    if (Date.now() - lastSent < 60_000) {
      return { ok: false, error: 'rate_limited' }
    }
  }

  const { data: type } = await supabase
    .from('newsletter_types')
    .select('name, sender_name, sender_email, color, locale')
    .eq('id', edition.newsletter_type_id)
    .single()

  const senderName = type?.sender_name ?? 'Thiago Figueiredo'
  const senderEmail = type?.sender_email ?? 'newsletter@bythiagofigueiredo.com'
  const typeColor = type?.color ?? DEFAULT_TYPE_COLOR
  const locale = (type?.locale as string) ?? 'en'
  const localePrefix = locale === 'pt-BR' ? '/pt' : ''

  const userClient = await getUserClient()
  const { data: { user } } = await userClient.auth.getUser()
  if (!user?.id) return { ok: false, error: 'no_user_email' }

  const requested = to?.trim()
  if (requested && !testRecipientSchema.safeParse(requested).success) {
    return { ok: false, error: 'invalid_email' }
  }
  const toEmail = requested || user.email
  if (!toEmail) return { ok: false, error: 'no_user_email' }

  const limitError = checkTestSendLimit(user.id)
  if (limitError) return { ok: false, error: limitError }

  const refusal = await testRecipientRefusal(toEmail, edition.site_id, edition.newsletter_type_id)
  if (refusal) return { ok: false, error: refusal }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://bythiagofigueiredo.com'

  const html = await render(Newsletter({
    subject: edition.subject,
    preheader: edition.preheader ?? undefined,
    contentHtml: buildNewsletterContentHtml(edition, typeColor),
    typeName: type?.name ?? 'Newsletter',
    typeColor,
    unsubscribeUrl: `${appUrl}/newsletter/unsubscribe`,
    archiveUrl: `${appUrl}${localePrefix}/newsletter/archive/${editionId}`,
  }))

  try {
    const emailService = getEmailService()
    await emailService.send({
      from: { name: senderName, email: senderEmail },
      to: toEmail,
      subject: `[TEST] ${edition.subject}`,
      html,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'email_send_failed'
    return { ok: false, error: message }
  }

  recordTestSend(user.id)

  try {
    await supabase
      .from('newsletter_editions')
      .update({ test_sent_at: new Date().toISOString() })
      .eq('id', editionId)
  } catch {
    // Non-critical: test email was sent successfully, timestamp update failure is acceptable
  }

  return { ok: true, sentTo: toEmail }
}

export async function renderEmailPreview(
  editionId: string,
): Promise<{ ok: true; html: string } | { ok: false; error: string }> {
  await requireSiteAdminForRow('newsletter_editions', editionId)
  const supabase = getSupabaseServiceClient()

  const { data: edition } = await supabase
    .from('newsletter_editions')
    .select('subject, preheader, content_html, content_mdx, newsletter_type_id, site_id')
    .eq('id', editionId)
    .single()
  if (!edition) return { ok: false, error: 'not_found' }
  if (!edition.content_html) return { ok: false, error: 'no_content' }

  let typeName = 'Newsletter'
  let typeColor: string = DEFAULT_TYPE_COLOR

  let locale = 'en'

  if (edition.newsletter_type_id) {
    const { data: type } = await supabase
      .from('newsletter_types')
      .select('name, color, locale')
      .eq('id', edition.newsletter_type_id)
      .single()
    if (type) {
      typeName = type.name as string
      typeColor = (type.color ?? DEFAULT_TYPE_COLOR) as string
      locale = (type.locale as string) ?? 'en'
    }
  }

  const localePrefix = locale === 'pt-BR' ? '/pt' : ''
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://bythiagofigueiredo.com'

  const html = await render(Newsletter({
    subject: edition.subject,
    preheader: edition.preheader ?? undefined,
    contentHtml: buildNewsletterContentHtml(edition, typeColor),
    typeName,
    typeColor,
    unsubscribeUrl: `${appUrl}/newsletter/unsubscribe`,
    archiveUrl: `${appUrl}${localePrefix}/newsletter/archive/${editionId}`,
  }))

  return { ok: true, html }
}

// ─── Queue & Slot Management ────────────────────────────────────────────────

export async function assignToSlot(
  editionId: string,
  slotDate: string,
): Promise<ActionResult> {
  await requireSiteAdminForRow('newsletter_editions', editionId)
  const supabase = getSupabaseServiceClient()

  const { data: current } = await supabase
    .from('newsletter_editions')
    .select('status')
    .eq('id', editionId)
    .single()

  const slottableStatuses = ['draft', 'ready']
  if (!current || !slottableStatuses.includes(current.status)) {
    return { ok: false, error: 'invalid_status_for_slot' }
  }

  const { error } = await supabase
    .from('newsletter_editions')
    .update({
      status: 'queued',
      slot_date: slotDate,
      queue_position: null,
    })
    .eq('id', editionId)
  if (error) return { ok: false, error: error.message }
  revalidateNewsletterHub()
  revalidatePath('/cms/schedule')
  return { ok: true }
}

export async function unslotEdition(editionId: string): Promise<ActionResult> {
  await requireSiteAdminForRow('newsletter_editions', editionId)
  const supabase = getSupabaseServiceClient()

  const { data: current } = await supabase
    .from('newsletter_editions')
    .select('status')
    .eq('id', editionId)
    .single()

  if (!current || current.status !== 'queued') {
    return { ok: false, error: 'not_queued' }
  }

  const { error } = await supabase
    .from('newsletter_editions')
    .update({
      status: 'ready',
      slot_date: null,
      scheduled_at: null,
    })
    .eq('id', editionId)
  if (error) return { ok: false, error: error.message }
  revalidateNewsletterHub()
  revalidatePath('/cms/schedule')
  return { ok: true }
}

// ─── Cadence Slot Scheduling ───────────────────────────────────────────────

/**
 * CAS scheduling for cadence editions — claims a slot_date on the unique index.
 * Returns `{ ok: false, error: 'slot_taken' }` if the slot is already occupied.
 */
export async function scheduleEditionToSlot(
  editionId: string,
  slotDate: string,
  typeId: string,
): Promise<ActionResult> {
  if (!(await requireAdminForEdition(editionId))) return SEND_DENIED
  const supabase = getSupabaseServiceClient()

  // Validate slotDate format
  if (!/^\d{4}-\d{2}-\d{2}$/.test(slotDate)) {
    return { ok: false, error: 'invalid_date_format' }
  }

  // Fetch preferred_send_time and site timezone
  const { data: typeRow } = await supabase
    .from('newsletter_types')
    .select('preferred_send_time, site_id')
    .eq('id', typeId)
    .single()
  if (!typeRow) return { ok: false, error: 'type_not_found' }

  const { data: siteRow } = await supabase
    .from('sites')
    .select('timezone')
    .eq('id', typeRow.site_id)
    .single()

  const siteTimezone = (siteRow?.timezone as string) ?? 'America/Sao_Paulo'
  const sendTime = (typeRow.preferred_send_time as string) ?? '09:00'
  // preferred_send_time is stored as time (HH:MM:SS); extract HH:MM
  const sendTimeHHMM = sendTime.slice(0, 5)

  const scheduledAt = computeScheduledAt(slotDate, sendTimeHHMM, siteTimezone)

  // CAS update: only if status = 'ready' AND edition belongs to this type
  const { error } = await supabase
    .from('newsletter_editions')
    .update({
      status: 'scheduled',
      slot_date: slotDate,
      scheduled_at: scheduledAt,
      edition_kind: 'cadence',
      newsletter_type_id: typeId,
      updated_at: new Date().toISOString(),
    })
    .eq('id', editionId)
    .eq('status', 'ready')

  if (error) {
    // Unique index violation: slot already taken
    if (error.code === '23505') {
      return { ok: false, error: 'slot_taken' }
    }
    return { ok: false, error: error.message }
  }

  revalidateNewsletterHub()
  revalidatePath('/cms/schedule')
  return { ok: true }
}

/**
 * Swap: new edition takes an occupied slot, old edition returns to Ready.
 * Calls a PostgreSQL RPC that executes both updates in a single transaction
 * with FOR UPDATE locks to prevent races.
 */
export async function swapSlotEdition(
  newEditionId: string,
  slotDate: string,
  typeId: string,
): Promise<ActionResult> {
  if (!(await requireAdminForEdition(newEditionId))) return SEND_DENIED

  if (!/^\d{4}-\d{2}-\d{2}$/.test(slotDate)) {
    return { ok: false, error: 'invalid_date_format' }
  }

  const supabase = getSupabaseServiceClient()

  const { data, error } = await supabase.rpc('swap_slot_edition', {
    p_new_edition_id: newEditionId,
    p_slot_date: slotDate,
    p_type_id: typeId,
  })

  if (error) return { ok: false, error: error.message }

  const result = data as { ok: boolean; error?: string }
  if (!result.ok) return { ok: false, error: result.error ?? 'swap_failed' }

  revalidateNewsletterHub()
  revalidatePath('/cms/schedule')
  return { ok: true }
}

/**
 * Schedule as a special edition — free date, no cadence slot claim.
 */
export async function scheduleEditionAsSpecial(
  editionId: string,
  scheduledAt: string,
): Promise<ActionResult> {
  if (!(await requireAdminForEdition(editionId))) return SEND_DENIED

  const parsed = new Date(scheduledAt)
  if (isNaN(parsed.getTime())) {
    return { ok: false, error: 'invalid_date_format' }
  }
  if (parsed.getTime() <= Date.now()) {
    return { ok: false, error: 'schedule_in_past' }
  }

  const supabase = getSupabaseServiceClient()

  const { data: rows, error } = await supabase
    .from('newsletter_editions')
    .update({
      status: 'scheduled',
      scheduled_at: scheduledAt,
      edition_kind: 'special',
      slot_date: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', editionId)
    .eq('status', 'ready')
    .select('id')

  if (error) return { ok: false, error: error.message }
  if (!rows || rows.length === 0) return { ok: false, error: 'edition_not_ready' }

  revalidateNewsletterHub()
  revalidatePath('/cms/schedule')
  return { ok: true }
}

export type SlotInfo = {
  date: string
  dayOfWeek: string
  formattedDate: string
  time: string
  timezone: string
  occupied: boolean
  occupiedEdition?: { id: string; displayId: string; subject: string }
}

type AvailableSlotsResult =
  | { ok: true; slots: SlotInfo[]; patternDescription: string }
  | { ok: false; error: string }

/**
 * Compute the next cadence slots for a given newsletter type.
 * Returns both empty and occupied slots (with edition info for occupied ones).
 */
export async function getAvailableSlots(
  typeId: string,
  maxSlots?: number,
): Promise<AvailableSlotsResult> {
  const ctx = await getSiteContext()
  const res = await requireSiteScope({ area: 'cms', siteId: ctx.siteId, mode: 'edit' })
  if (!res.ok) throw new Error(res.reason === 'unauthenticated' ? 'unauthenticated' : 'forbidden')

  const supabase = getSupabaseServiceClient()

  const { data: typeRow } = await supabase
    .from('newsletter_types')
    .select('cadence_pattern, preferred_send_time, site_id')
    .eq('id', typeId)
    .eq('site_id', ctx.siteId)
    .single()
  if (!typeRow) return { ok: false, error: 'type_not_found' }

  const cadencePattern = typeRow.cadence_pattern as CadencePattern | null
  if (!cadencePattern) return { ok: false, error: 'no_cadence_pattern' }

  const { data: siteRow } = await supabase
    .from('sites')
    .select('timezone')
    .eq('id', typeRow.site_id)
    .single()

  const siteTimezone = (siteRow?.timezone as string) ?? 'America/Sao_Paulo'
  const sendTime = (typeRow.preferred_send_time as string) ?? '09:00'
  const sendTimeHHMM = sendTime.slice(0, 5)

  const today = todayInSiteTz(siteTimezone)

  // Fetch occupied editions for this type's slots (with sequential numbering)
  const { data: allEditions } = await supabase
    .from('newsletter_editions')
    .select('id, slot_date, subject, edition_kind, status, created_at')
    .eq('newsletter_type_id', typeId)
    .not('status', 'in', '("cancelled","archived")')
    .order('created_at', { ascending: true })

  // Build sequential displayId map (same logic as hub-queries)
  const editionIndex = new Map<string, number>()
  for (let i = 0; i < (allEditions ?? []).length; i++) {
    editionIndex.set(allEditions![i]!.id as string, i + 1)
  }

  const occupiedMap = new Map<string, { id: string; displayId: string; subject: string }>()
  for (const r of allEditions ?? []) {
    if (r.edition_kind === 'cadence' && r.slot_date && r.slot_date >= today) {
      const idx = editionIndex.get(r.id as string) ?? 0
      occupiedMap.set(r.slot_date as string, {
        id: r.id as string,
        displayId: `#${String(idx).padStart(3, '0')}`,
        subject: (r.subject as string) ?? '',
      })
    }
  }

  // Generate candidate slot dates (both empty and occupied)
  const slotsNeeded = maxSlots ?? 6
  const candidates = generateCadenceSlots(cadencePattern, {
    from: today,
    maxSlots: slotsNeeded,
  })

  const locale = (ctx.defaultLocale ?? 'pt-BR') as 'en' | 'pt-BR'

  const tzAbbr = formatTimezoneAbbr(siteTimezone)

  const slots: SlotInfo[] = candidates.map((date) => {
    const occupied = occupiedMap.get(date)
    return {
      date,
      dayOfWeek: formatDayOfWeek(date, locale),
      formattedDate: formatSlotDate(date, locale),
      time: sendTimeHHMM,
      timezone: tzAbbr,
      occupied: !!occupied,
      occupiedEdition: occupied ?? undefined,
    }
  })

  return { ok: true, slots, patternDescription: describePattern(cadencePattern, locale) }
}

function formatDayOfWeek(dateStr: string, locale: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const date = new Date(Date.UTC(y!, m! - 1, d!))
  return date.toLocaleDateString(locale, { weekday: 'long', timeZone: 'UTC' })
}

function formatSlotDate(dateStr: string, locale: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const date = new Date(Date.UTC(y!, m! - 1, d!))
  return date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

function formatTimezoneAbbr(timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'short' }).formatToParts(new Date())
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? timezone
  } catch {
    return timezone
  }
}

// ─── Tag Linking ───────────────────────────────────────────────────────────

export async function getUnlinkedTags(
  siteId: string,
  currentTypeId?: string,
): Promise<{ id: string; name: string; slug: string; color: string | null; colorDark: string | null }[]> {
  try {
    const ctx = await getSiteContext()
    const res = await requireSiteScope({ area: 'cms', siteId: ctx.siteId, mode: 'edit' })
    if (!res.ok) return []

    const supabase = getSupabaseServiceClient()

    const { data, error } = await supabase
      .from('blog_tags')
      .select('id, name, slug, color, color_dark')
      .eq('site_id', siteId)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true })

    if (error || !data) return []

    return data.map((t) => ({
      id: t.id as string,
      name: t.name as string,
      slug: t.slug as string,
      color: t.color as string | null,
      colorDark: t.color_dark as string | null,
    }))
  } catch (err) {
    console.error('[getUnlinkedTags] failed:', err)
    return []
  }
}

// ─── Type & Cadence Management ──────────────────────────────────────────────

const UpdateCadencePatch = z.object({
  cadence_days: z.number().int().min(1).max(365).optional(),
  preferred_send_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
  cadence_paused: z.boolean().optional(),
  cadence_start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})

export async function updateCadence(
  typeId: string,
  patch: { cadence_days?: number; preferred_send_time?: string; cadence_paused?: boolean; cadence_start_date?: string },
): Promise<ActionResult> {
  const ctx = await getSiteContext()
  const res = await requireSiteScope({ area: 'cms', siteId: ctx.siteId, mode: 'edit' })
  if (!res.ok) throw new Error(res.reason === 'unauthenticated' ? 'unauthenticated' : 'forbidden')

  const parsed = UpdateCadencePatch.safeParse(patch)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }

  const supabase = getSupabaseServiceClient()
  const { error } = await supabase
    .from('newsletter_types')
    .update(parsed.data)
    .eq('id', typeId)
    .eq('site_id', ctx.siteId)
  if (error) return { ok: false, error: error.message }
  revalidateNewsletterHub()
  revalidatePath('/cms/newsletters/settings')
  revalidatePath('/cms/schedule')
  return { ok: true }
}

function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

async function ensureUniqueSlug(supabase: ReturnType<typeof getSupabaseServiceClient>, slug: string): Promise<string> {
  const { data } = await supabase
    .from('newsletter_types')
    .select('slug')
    .like('slug', `${slug}%`)
  const taken = new Set((data ?? []).map((r: { slug: string }) => r.slug))
  if (!taken.has(slug)) return slug
  for (let i = 2; i < 100; i++) {
    const candidate = `${slug}-${i}`
    if (!taken.has(candidate)) return candidate
  }
  return `${slug}-${Date.now()}`
}

function revalidateNewsletterHub() {
  revalidatePath('/cms/newsletters')
  // tela de CMS compartilhada entre staff
  revalidateTag('newsletter-hub', { expire: 0 })
  // leitor: lib/newsletter/suggestions.ts → widget público em app/(public)/newsletters/[slug]/
  revalidateTag('newsletter-suggestions', { expire: 0 })
  // contador de navegação compartilhado entre staff
  revalidateTag('sidebar-badges', { expire: 0 })
}

const newsletterTypeSchema = z.object({
  name: z.string().min(1).max(100),
  locale: z.enum(['en', 'pt-BR']),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  colorDark: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  slug: z.string().min(3).max(80).regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/),
})

export async function createNewsletterType(data: {
  name: string
  locale: string
  color?: string
  tagline?: string
  slug?: string
  description?: string
  badge?: string
  colorDark?: string
  ogImageUrl?: string
  landingPromise?: string[]
  sortOrder?: number
  linkedTagId?: string
}): Promise<ActionResult> {
  const validation = newsletterTypeSchema.safeParse({
    name: data.name,
    locale: data.locale,
    color: data.color ?? '#7c3aed',
    colorDark: data.colorDark,
    slug: data.slug?.trim() || generateSlug(data.name),
  })
  if (!validation.success) return { ok: false, error: 'validation_failed' }

  const ctx = await getSiteContext()
  const res = await requireSiteScope({ area: 'cms', siteId: ctx.siteId, mode: 'edit' })
  if (!res.ok) throw new Error(res.reason === 'unauthenticated' ? 'unauthenticated' : 'forbidden')

  const supabase = getSupabaseServiceClient()

  const { data: existing } = await supabase
    .from('newsletter_types')
    .select('id')
    .eq('site_id', ctx.siteId)
    .eq('locale', data.locale)
    .eq('name', data.name)
    .maybeSingle()

  if (existing) return { ok: false, error: 'name_already_exists' }

  // Validate linked tag if provided
  if (data.linkedTagId) {
    const { data: tag } = await supabase
      .from('blog_tags')
      .select('id, site_id')
      .eq('id', data.linkedTagId)
      .single()
    if (!tag || tag.site_id !== ctx.siteId) return { ok: false, error: 'tag_not_found' }
  }

  const baseSlug = data.slug?.trim() || generateSlug(data.name)
  const slug = await ensureUniqueSlug(supabase, baseSlug)

  const landingContent = data.landingPromise?.length
    ? { promise: data.landingPromise.filter((s) => s.trim()) }
    : {}

  const insertPayload: Record<string, unknown> = {
    id: slug,
    site_id: ctx.siteId,
    name: data.name,
    locale: data.locale,
    slug,
    color: data.color ?? '#7c3aed',
    color_dark: data.colorDark ?? null,
    tagline: data.tagline ?? null,
    description: data.description ?? null,
    badge: data.badge ?? null,
    og_image_url: data.ogImageUrl ?? null,
    landing_content: landingContent,
    sort_order: data.sortOrder ?? 99,
    active: true,
  }
  if (data.linkedTagId) insertPayload.linked_tag_id = data.linkedTagId

  const { data: created, error } = await supabase
    .from('newsletter_types')
    .insert(insertPayload)
    .select('id')
    .single()
  if (error) return { ok: false, error: error.message }
  revalidateNewsletterHub()
  revalidateNewsletterTypeSeo(ctx.siteId, slug)
  if (data.linkedTagId) {
    // sem leitor — candidata a remoção
    revalidateTag('home-tags', { expire: 0 })
    revalidateTag('home-posts', { expire: 0 })
  }
  return { ok: true, editionId: created.id }
}

export async function updateNewsletterType(
  typeId: string,
  patch: {
    name?: string
    tagline?: string
    locale?: string
    color?: string
    colorDark?: string | null
    slug?: string
    description?: string | null
    badge?: string | null
    ogImageUrl?: string | null
    landingPromise?: string[]
    sortOrder?: number
    active?: boolean
    cadence_paused?: boolean
    linkedTagId?: string | null
  },
): Promise<ActionResult> {
  const partialSchema = newsletterTypeSchema.partial()
  const fieldsToValidate: Record<string, unknown> = {}
  if (patch.name !== undefined) fieldsToValidate.name = patch.name
  if (patch.locale !== undefined) fieldsToValidate.locale = patch.locale
  if (patch.color !== undefined) fieldsToValidate.color = patch.color
  if (patch.colorDark !== undefined && patch.colorDark !== null) fieldsToValidate.colorDark = patch.colorDark
  if (patch.slug !== undefined) fieldsToValidate.slug = patch.slug
  if (Object.keys(fieldsToValidate).length > 0) {
    const validation = partialSchema.safeParse(fieldsToValidate)
    if (!validation.success) return { ok: false, error: 'validation_failed' }
  }

  const ctx = await getSiteContext()
  const res = await requireSiteScope({ area: 'cms', siteId: ctx.siteId, mode: 'edit' })
  if (!res.ok) throw new Error(res.reason === 'unauthenticated' ? 'unauthenticated' : 'forbidden')

  const supabase = getSupabaseServiceClient()

  const { data: current } = await supabase
    .from('newsletter_types')
    .select('slug, linked_tag_id')
    .eq('id', typeId)
    .eq('site_id', ctx.siteId)
    .single()
  if (!current) return { ok: false, error: 'not_found' }

  // Validate linked tag if a new link is being set (string value)
  const linkChanged = patch.linkedTagId !== undefined
  if (linkChanged && typeof patch.linkedTagId === 'string') {
    const { data: tag } = await supabase
      .from('blog_tags')
      .select('id, site_id')
      .eq('id', patch.linkedTagId)
      .single()
    if (!tag || tag.site_id !== ctx.siteId) return { ok: false, error: 'tag_not_found' }
  }

  const updateData: Record<string, unknown> = {}
  if (patch.name !== undefined) updateData.name = patch.name
  if (patch.tagline !== undefined) updateData.tagline = patch.tagline
  if (patch.locale !== undefined) updateData.locale = patch.locale
  if (patch.color !== undefined) updateData.color = patch.color
  if (patch.colorDark !== undefined) updateData.color_dark = patch.colorDark
  if (patch.slug !== undefined) updateData.slug = patch.slug
  if (patch.description !== undefined) updateData.description = patch.description
  if (patch.badge !== undefined) updateData.badge = patch.badge
  if (patch.ogImageUrl !== undefined) updateData.og_image_url = patch.ogImageUrl
  if (patch.sortOrder !== undefined) updateData.sort_order = patch.sortOrder
  if (patch.active !== undefined) updateData.active = patch.active
  if (patch.cadence_paused !== undefined) updateData.cadence_paused = patch.cadence_paused
  if (patch.landingPromise !== undefined) {
    updateData.landing_content = patch.landingPromise.length
      ? { promise: patch.landingPromise.filter((s) => s.trim()) }
      : {}
  }
  if (linkChanged) updateData.linked_tag_id = patch.linkedTagId

  const { error } = await supabase
    .from('newsletter_types')
    .update(updateData)
    .eq('id', typeId)
    .eq('site_id', ctx.siteId)
  if (error) return { ok: false, error: error.message }

  const oldSlug = current.slug as string
  const newSlug = (patch.slug ?? oldSlug) as string
  if (oldSlug !== newSlug) revalidateNewsletterTypeSeo(ctx.siteId, oldSlug)
  revalidateNewsletterHub()
  revalidateNewsletterTypeSeo(ctx.siteId, newSlug)
  if (linkChanged) {
    // sem leitor — candidata a remoção
    revalidateTag('home-tags', { expire: 0 })
    revalidateTag('home-posts', { expire: 0 })
  }
  return { ok: true }
}

export async function deleteNewsletterType(
  typeId: string,
  opts?: { confirmed?: boolean; confirmText?: string },
): Promise<{ ok: true } | { ok: false; error: string; subscriberCount?: number; editionCount?: number }> {
  const ctx = await getSiteContext()
  // Apaga TODAS as assinaturas e edições do tipo: é exclusão de dados pessoais em lote.
  if (!(await requireSiteAdminScope(ctx.siteId)).ok) return DELETE_TYPE_DENIED
  const res = await requireSiteScope({ area: 'cms', siteId: ctx.siteId, mode: 'edit' })
  if (!res.ok) throw new Error(res.reason === 'unauthenticated' ? 'unauthenticated' : 'forbidden')

  const supabase = getSupabaseServiceClient()

  const { data: type } = await supabase
    .from('newsletter_types')
    .select('id, name, slug')
    .eq('id', typeId)
    .eq('site_id', ctx.siteId)
    .single()
  if (!type) return { ok: false, error: 'not_found' }

  const { count: subscriberCount } = await supabase
    .from('newsletter_subscriptions')
    .select('id', { count: 'exact', head: true })
    .eq('newsletter_id', typeId)
    .eq('status', 'confirmed')

  const { count: editionCount } = await supabase
    .from('newsletter_editions')
    .select('id', { count: 'exact', head: true })
    .eq('newsletter_type_id', typeId)

  const subs = subscriberCount ?? 0
  const editions = editionCount ?? 0

  if (!opts?.confirmed) {
    return { ok: false, error: 'requires_confirmation', subscriberCount: subs, editionCount: editions }
  }

  if (subs > 0 && opts.confirmText !== type.name) {
    return { ok: false, error: 'confirm_text_mismatch', subscriberCount: subs, editionCount: editions }
  }

  // Delete all dependent rows — both columns are NOT NULL with ON DELETE RESTRICT
  // newsletter_sends + newsletter_click_events cascade from editions automatically
  await supabase
    .from('newsletter_editions')
    .delete()
    .eq('newsletter_type_id', typeId)

  // Delete ALL subscriptions (not just confirmed — pending/unsubscribed also hold FK)
  await supabase
    .from('newsletter_subscriptions')
    .delete()
    .eq('newsletter_id', typeId)

  const typeSlug = type.slug as string
  const { error } = await supabase
    .from('newsletter_types')
    .delete()
    .eq('id', typeId)
    .eq('site_id', ctx.siteId)
  if (error) return { ok: false, error: error.message }
  revalidateNewsletterHub()
  revalidateNewsletterTypeSeo(ctx.siteId, typeSlug)
  return { ok: true }
}

export async function getNewsletterTypeForEdit(typeId: string): Promise<
  | { ok: true; type: {
      id: string; name: string; tagline: string | null; locale: string; slug: string
      badge: string | null; description: string | null; color: string; colorDark: string | null
      ogImageUrl: string | null; landingPromise: string[]; cadenceDays: number
      cadenceStartDate: string | null; cadencePaused: boolean; subscriberCount: number; editionCount: number
      linkedTag: { id: string; name: string; color: string | null } | null
    }}
  | { ok: false; error: string }
> {
  try {
    const ctx = await getSiteContext()
    const res = await requireSiteScope({ area: 'cms', siteId: ctx.siteId, mode: 'edit' })
    if (!res.ok) return { ok: false, error: res.reason === 'unauthenticated' ? 'unauthenticated' : 'forbidden' }

    const supabase = getSupabaseServiceClient()

    const { data: type } = await supabase
      .from('newsletter_types')
      .select('id, name, tagline, locale, slug, badge, description, color, color_dark, og_image_url, landing_content, cadence_days, cadence_start_date, cadence_paused, linked_tag_id')
      .eq('id', typeId)
      .eq('site_id', ctx.siteId)
      .single()
    if (!type) return { ok: false, error: 'not_found' }

    let linkedTag: { id: string; name: string; color: string | null } | null = null
    if (type.linked_tag_id) {
      const { data: tag } = await supabase
        .from('blog_tags')
        .select('id, name, color')
        .eq('id', type.linked_tag_id as string)
        .single()
      if (tag) linkedTag = { id: tag.id as string, name: tag.name as string, color: tag.color as string | null }
    }

    const { count: subscriberCount } = await supabase
      .from('newsletter_subscriptions')
      .select('id', { count: 'exact', head: true })
      .eq('newsletter_id', typeId)
      .eq('status', 'confirmed')

    const { count: editionCount } = await supabase
      .from('newsletter_editions')
      .select('id', { count: 'exact', head: true })
      .eq('newsletter_type_id', typeId)

    const lc = type.landing_content as { promise?: string[] } | null
    return {
      ok: true,
      type: {
        id: type.id as string,
        name: type.name as string,
        tagline: type.tagline as string | null,
        locale: type.locale as string,
        slug: type.slug as string,
        badge: type.badge as string | null,
        description: type.description as string | null,
        color: type.color as string,
        colorDark: type.color_dark as string | null,
        ogImageUrl: type.og_image_url as string | null,
        landingPromise: lc?.promise ?? [],
        cadenceDays: type.cadence_days as number,
        cadenceStartDate: type.cadence_start_date as string | null,
        cadencePaused: !!type.cadence_paused,
        subscriberCount: subscriberCount ?? 0,
        editionCount: editionCount ?? 0,
        linkedTag,
      },
    }
  } catch (err) {
    console.error('[getNewsletterTypeForEdit] failed:', err)
    return { ok: false, error: 'internal_error' }
  }
}

// ─── Image Upload ───────────────────────────────────────────────────────────

export async function uploadNewsletterImage(
  formData: FormData,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const file = formData.get('file') as File | null
  const editionId = formData.get('editionId') as string | null
  if (!file || !editionId) return { ok: false, error: 'missing_fields' }

  await requireSiteAdminForRow('newsletter_editions', editionId)

  const supabase = getSupabaseServiceClient()
  const { data: edition } = await supabase
    .from('newsletter_editions')
    .select('site_id')
    .eq('id', editionId)
    .single()
  if (!edition) return { ok: false, error: 'not_found' }

  const ctx = await getSiteContext()
  const authRes = await requireSiteScope({ area: 'cms', siteId: ctx.siteId, mode: 'edit' })
  const { uploadMediaAsset } = await import('@/lib/media/upload')
  const result = await uploadMediaAsset({
    file,
    filename: file.name,
    folder: 'newsletters',
    siteId: edition.site_id,
    uploadedBy: authRes.ok ? authRes.user.id : 'system',
    tags: [`edition:${editionId}`],
  })
  if (!result.ok) return { ok: false, error: result.error }
  await trackMediaUsage(result.asset.id, 'newsletter_edition', editionId, 'inline_image')
  return { ok: true, url: result.asset.blobUrl }
}

export async function uploadNewsletterTypeImage(
  formData: FormData,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const file = formData.get('file') as File | null
  if (!file) return { ok: false, error: 'missing_file' }

  const ctx = await getSiteContext()
  const res = await requireSiteScope({ area: 'cms', siteId: ctx.siteId, mode: 'edit' })
  if (!res.ok) throw new Error(res.reason === 'unauthenticated' ? 'unauthenticated' : 'forbidden')

  const { uploadMediaAsset } = await import('@/lib/media/upload')
  const result = await uploadMediaAsset({
    file,
    filename: file.name,
    folder: 'og',
    siteId: ctx.siteId,
    uploadedBy: res.user.id,
    tags: ['newsletter-type-og'],
  })
  if (!result.ok) return { ok: false, error: result.error }
  return { ok: true, url: result.asset.blobUrl }
}

// ─── Delete ─────────────────────────────────────────────────────────────────

type DeleteResult =
  | { ok: true }
  | { ok: false; error: string; impactLevel?: 'low' | 'medium' | 'high' }

export async function deleteEdition(
  editionId: string,
  opts?: { confirmed?: boolean; confirmText?: string },
): Promise<DeleteResult> {
  const isSiteAdmin = await editScopeWithAdminFlag(editionId)
  const supabase = getSupabaseServiceClient()

  const { data: edition } = await supabase
    .from('newsletter_editions')
    .select('status, subject, content_html, content_json, scheduled_at, site_id')
    .eq('id', editionId)
    .single()

  if (!edition) return { ok: false, error: 'not_found' }
  // Agendada (cancela envio real), enviando ou enviada (histórico irreversível): só quem administra.
  if (['scheduled', 'sending', 'sent'].includes(edition.status) && !isSiteAdmin) return DELETE_SENT_DENIED

  const hasContent = !!(edition.content_html || edition.content_json)
  const isSent = edition.status === 'sent'
  const isScheduled = edition.status === 'scheduled'

  let impactLevel: 'low' | 'medium' | 'high' = 'low'
  if (isSent) impactLevel = 'high'
  else if (hasContent || isScheduled) impactLevel = 'medium'

  if (impactLevel === 'high' && opts?.confirmText !== 'DELETE') {
    return { ok: false, error: 'requires_confirmation', impactLevel: 'high' }
  }
  if (impactLevel === 'medium' && !opts?.confirmed) {
    return { ok: false, error: 'requires_confirmation', impactLevel: 'medium' }
  }

  // Toda escrita é condicionada ao status lido acima: se outra aba agendou (ou
  // o cron começou a enviar) no meio, a permissão decidida aqui já não vale.
  let statusToDelete: string = edition.status
  if (edition.status === 'scheduled') {
    const { data: cancelled, error: cancelErr } = await supabase
      .from('newsletter_editions')
      .update({ status: 'cancelled', scheduled_at: null })
      .eq('id', editionId)
      .eq('status', 'scheduled')
      .select('id')
    if (cancelErr) return { ok: false, error: cancelErr.message }
    if (!cancelled || cancelled.length === 0) return STATE_CHANGED
    statusToDelete = 'cancelled'
  }

  const { data: deleted, error } = await supabase
    .from('newsletter_editions')
    .delete()
    .eq('id', editionId)
    .eq('status', statusToDelete)
    .select('id')
  if (error) return { ok: false, error: error.message }
  if (!deleted || deleted.length === 0) return STATE_CHANGED
  revalidateTag('home-latest-edition', { expire: 0 })

  const { data: files } = await supabase.storage
    .from('newsletter-assets')
    .list(`${edition.site_id}/${editionId}`)
  if (files && files.length > 0) {
    const paths = files.map((f) => `${edition.site_id}/${editionId}/${f.name}`)
    await supabase.storage.from('newsletter-assets').remove(paths)
  }

  revalidateNewsletterHub()
  return { ok: true }
}

// ─── Retry ──────────────────────────────────────────────────────────────────

export async function retryEdition(editionId: string): Promise<ActionResult> {
  if (!(await requireAdminForEdition(editionId))) return SEND_DENIED
  const supabase = getSupabaseServiceClient()

  const { data: edition } = await supabase
    .from('newsletter_editions')
    .select('id, status, retry_count, max_retries')
    .eq('id', editionId)
    .single()

  if (!edition) return { ok: false, error: 'not_found' }
  if (edition.status !== 'failed') return { ok: false, error: 'edition_not_failed' }

  const retryCount = edition.retry_count ?? 0
  const maxRetries = edition.max_retries ?? 3
  if (retryCount >= maxRetries) return { ok: false, error: 'max_retries_exceeded' }

  const { error } = await supabase
    .from('newsletter_editions')
    .update({
      status: 'scheduled',
      retry_count: retryCount + 1,
      error_message: null,
      scheduled_at: new Date().toISOString(),
    })
    .eq('id', editionId)

  if (error) return { ok: false, error: error.message }
  revalidateNewsletterHub()
  return { ok: true }
}

// ─── Newsletter Hub Actions ────────────────────────────────────────────────

export async function reassignEditionType(
  editionId: string,
  typeId: string | null,
): Promise<ActionResult> {
  const isSiteAdmin = await editScopeWithAdminFlag(editionId)
  const ctx = await getSiteContext()
  const supabase = getSupabaseServiceClient()

  const { data: current } = await supabase
    .from('newsletter_editions')
    .select('status')
    .eq('id', editionId)
    .single()
  if (!current) return { ok: false, error: 'not_found' }
  // Trocar o tipo troca a lista de destinatários de um envio já agendado.
  if (ADMIN_ONLY_EDIT_STATUSES.includes(current.status) && !isSiteAdmin) return SCHEDULED_EDIT_DENIED

  if (typeId) {
    const { data: type } = await supabase
      .from('newsletter_types')
      .select('id')
      .eq('id', typeId)
      .eq('site_id', ctx.siteId)
      .single()
    if (!type) return { ok: false, error: 'type_not_found' }
  }

  const { data: rows, error } = await supabase
    .from('newsletter_editions')
    .update({ newsletter_type_id: typeId, updated_at: new Date().toISOString() })
    .eq('id', editionId)
    .eq('status', current.status)
    .select('id')
  if (error) return { ok: false, error: error.message }
  if (!rows || rows.length === 0) return STATE_CHANGED
  revalidateTag('home-latest-edition', { expire: 0 })
  revalidateNewsletterHub()
  return { ok: true }
}

export async function moveEdition(
  editionId: string,
  newStatus: string,
  scheduledFor?: string,
): Promise<ActionResult> {
  const top = await siteAdminAtTop()
  // Agendar pelo kanban é disparo para a base: nega antes de tocar no banco.
  if (newStatus === 'scheduled' && !top.admin) return SEND_DENIED
  const isSiteAdmin = await editScopeWithAdminFlag(editionId, top)
  if (newStatus === 'scheduled' && !isSiteAdmin) return SEND_DENIED
  const supabase = getSupabaseServiceClient()

  const validStatuses = ['idea', 'draft', 'ready', 'review', 'scheduled', 'cancelled']
  if (!validStatuses.includes(newStatus)) {
    return { ok: false, error: 'invalid_target_status' }
  }

  const { data: current } = await supabase
    .from('newsletter_editions')
    .select('status, newsletter_type_id')
    .eq('id', editionId)
    .single()
  if (!current) return { ok: false, error: 'not_found' }
  // Tirar uma edição de "agendada" cancela um envio real.
  if (current.status === 'scheduled' && newStatus !== 'scheduled' && !isSiteAdmin) return SEND_DENIED

  const immutableStatuses = ['sending', 'sent']
  if (immutableStatuses.includes(current.status)) {
    return { ok: false, error: 'edition_locked' }
  }

  if ((newStatus === 'ready' || newStatus === 'scheduled') && !current.newsletter_type_id) {
    return { ok: false, error: 'type_required' }
  }

  const patch: Record<string, unknown> = { status: newStatus, updated_at: new Date().toISOString() }
  if (newStatus === 'review' && current.status !== 'review') {
    patch.review_entered_at = new Date().toISOString()
  }

  if (newStatus === 'scheduled') {
    if (!scheduledFor) {
      return { ok: false, error: 'scheduled_for_required' }
    }
    const parsed = new Date(scheduledFor)
    if (isNaN(parsed.getTime())) {
      return { ok: false, error: 'invalid_date' }
    }
    const fiveMinAgo = Date.now() - 5 * 60 * 1000
    if (parsed.getTime() < fiveMinAgo) {
      return { ok: false, error: 'date_in_past' }
    }
    patch.scheduled_at = scheduledFor
  }

  if (current.status === 'scheduled' && newStatus !== 'scheduled') {
    patch.scheduled_at = null
    patch.slot_date = null
  }

  const { data: rows, error } = await supabase
    .from('newsletter_editions')
    .update(patch)
    .eq('id', editionId)
    .eq('status', current.status)
    .select('id')
  if (error) return { ok: false, error: error.message }
  if (!rows || rows.length === 0) return { ok: false, error: 'conflict' }
  revalidateNewsletterHub()
  return { ok: true }
}

export async function toggleCadence(
  typeId: string,
  paused: boolean,
): Promise<ActionResult> {
  const ctx = await getSiteContext()
  const res = await requireSiteScope({ area: 'cms', siteId: ctx.siteId, mode: 'edit' })
  if (!res.ok) throw new Error(res.reason === 'unauthenticated' ? 'unauthenticated' : 'forbidden')

  const supabase = getSupabaseServiceClient()
  const { error } = await supabase
    .from('newsletter_types')
    .update({ cadence_paused: paused })
    .eq('id', typeId)
    .eq('site_id', ctx.siteId)
  if (error) return { ok: false, error: error.message }
  revalidateNewsletterHub()
  return { ok: true }
}

export async function updateSendTime(
  typeId: string,
  time: string,
): Promise<ActionResult> {
  const ctx = await getSiteContext()
  const res = await requireSiteScope({ area: 'cms', siteId: ctx.siteId, mode: 'edit' })
  if (!res.ok) throw new Error(res.reason === 'unauthenticated' ? 'unauthenticated' : 'forbidden')

  if (!/^\d{2}:\d{2}(:\d{2})?$/.test(time)) return { ok: false, error: 'Invalid time format' }

  const supabase = getSupabaseServiceClient()
  const { error } = await supabase
    .from('newsletter_types')
    .update({ preferred_send_time: time })
    .eq('id', typeId)
    .eq('site_id', ctx.siteId)
  if (error) return { ok: false, error: error.message }
  revalidateNewsletterHub()
  return { ok: true }
}

export async function toggleWorkflow(
  _workflowId: string,
  _enabled: boolean,
): Promise<ActionResult> {
  const ctx = await getSiteContext()
  const res = await requireSiteScope({ area: 'cms', siteId: ctx.siteId, mode: 'edit' })
  if (!res.ok) throw new Error(res.reason === 'unauthenticated' ? 'unauthenticated' : 'forbidden')
  // tela de CMS compartilhada entre staff (hub de automações)
  revalidateTag('newsletter-automations', { expire: 0 })
  return { ok: true }
}

export async function updateCadencePattern(
  typeId: string,
  pattern: CadencePattern,
  sendTime: string,
): Promise<ActionResult> {
  const ctx = await getSiteContext()
  const res = await requireSiteScope({ area: 'cms', siteId: ctx.siteId, mode: 'edit' })
  if (!res.ok) throw new Error(res.reason === 'unauthenticated' ? 'unauthenticated' : 'forbidden')

  if (!/^\d{2}:\d{2}(:\d{2})?$/.test(sendTime)) return { ok: false, error: 'Invalid time format' }

  // Validate pattern generates at least 1 slot in the next 365 days
  const today = todayInSiteTz(ctx.timezone)
  const slots = generateCadenceSlots(pattern, { from: today, maxSlots: 1 })
  if (slots.length === 0) return { ok: false, error: 'no_slots_generated' }

  const supabase = getSupabaseServiceClient()
  const { error } = await supabase
    .from('newsletter_types')
    .update({ cadence_pattern: pattern as unknown as Record<string, unknown>, preferred_send_time: sendTime })
    .eq('id', typeId)
    .eq('site_id', ctx.siteId)

  if (error) return { ok: false, error: error.message }
  // telas de CMS compartilhadas entre staff
  revalidateTag('newsletter-hub', { expire: 0 })
  revalidateTag('newsletter-schedule', { expire: 0 })
  return { ok: true }
}
