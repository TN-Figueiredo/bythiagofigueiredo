'use server'

import { z } from 'zod'
import * as Sentry from '@sentry/nextjs'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { requireEditAccess, type ActionResult, SENTRY_TAG, revalidateSocialPaths } from './_shared'
import { StorySlidesSchema } from '@/lib/social/story-types'
import { limitedZodMessage } from '../../../../lib/validation/bounded-array'
import { extractSlideMetadata } from '@/lib/social/slide-metadata'
import { publishSocialPost } from '@/lib/social/workflows'
import { failClaimedPost, publishFailure } from '@/lib/social/publish-now'
import type { SocialPostWithSlides } from '@/lib/social/workflows'

const UNIQUE_VIOLATION = '23505'

/** Id já usado fora do site (ou chamada repetida): responde como inexistente, deixando rastro. */
function duplicatedId(action: string) {
  Sentry.captureMessage('story: id de post já usado fora do site', {
    level: 'warning',
    tags: { ...SENTRY_TAG, action },
  })
  return { ok: false as const, error: 'Post não encontrado' }
}

// ---------------------------------------------------------------------------
// Shared content schema for story publish actions
// ---------------------------------------------------------------------------

const StoryContentSchema = z.object({
  caption: z.string().optional(),
}).optional()

type StoryContent = z.infer<typeof StoryContentSchema>

// ---------------------------------------------------------------------------
// Build the content object from slide metadata + optional caption.
// Centralised here so all three actions (draft / publish / schedule) produce
// identical content — the prior bug was that this extraction was missing.
// ---------------------------------------------------------------------------

function buildStoryContent(
  slides: unknown[],
  caption: string | undefined,
): Record<string, unknown> {
  const meta = extractSlideMetadata(slides)
  const content: Record<string, unknown> = {
    description: caption ?? '',
  }
  if (meta.title) content.title = meta.title
  if (meta.coverImageUrl) content.media_urls = [meta.coverImageUrl]
  return content
}

// ---------------------------------------------------------------------------
// Ensure an Instagram delivery row exists for a story post.
// Without this, the publish workflow finds zero deliveries and no-ops.
// ---------------------------------------------------------------------------

async function ensureStoryDelivery(
  supabase: ReturnType<typeof getSupabaseServiceClient>,
  postId: string,
  siteId: string,
): Promise<void> {
  const { data: existing } = await supabase
    .from('social_deliveries')
    .select('id, status')
    .eq('post_id', postId)
    .eq('provider', 'instagram')
    .eq('format', 'story')
    .limit(1)

  if (existing && existing.length > 0) {
    const row = existing[0]!
    if (row.status === 'failed' || row.status === 'skipped') {
      await supabase
        .from('social_deliveries')
        .update({ status: 'pending', attempt: 0, last_error: null })
        .eq('id', row.id)
    }
    return
  }

  const { data: igConn } = await supabase
    .from('social_connections')
    .select('id')
    .eq('site_id', siteId)
    .eq('provider', 'instagram')
    .is('revoked_at', null)
    .limit(1)
    .single()

  if (!igConn) {
    throw new Error('Nenhuma conta Instagram conectada. Conecte em Accounts antes de publicar.')
  }

  const { error } = await supabase.from('social_deliveries').insert({
    post_id: postId,
    connection_id: igConn.id,
    provider: 'instagram',
    format: 'story',
    status: 'pending',
    attempt: 0,
    max_attempts: 3,
    template_config: { storySlides: true },
  })

  if (error) throw new Error(`Falha ao criar delivery: ${error.message}`)
}

// ---------------------------------------------------------------------------
// saveStoryDraft
//
// Upsert a social_post with status='draft', storing story_slides.
// Guarded: refuses to overwrite posts with status 'publishing' or 'completed'.
// ---------------------------------------------------------------------------

export async function saveStoryDraft(
  siteId: string,
  postId: string,
  slides: unknown[],
  content?: StoryContent,
): Promise<ActionResult<{ id: string }>> {
  try {
    const { siteId: authorizedSiteId, userId } = await requireEditAccess()

    const idParsed = z.string().uuid().safeParse(siteId)
    if (!idParsed.success) return { ok: false, error: 'ID do site inválido' }

    const postIdParsed = z.string().uuid().safeParse(postId)
    if (!postIdParsed.success) return { ok: false, error: 'ID do post inválido' }

    const slidesParsed = StorySlidesSchema.safeParse(slides)
    if (!slidesParsed.success) {
      return { ok: false, error: `Invalid slides: ${limitedZodMessage(slidesParsed.error)}` }
    }

    if (idParsed.data !== authorizedSiteId) return { ok: false, error: 'Sem permissão' }

    const supabase = getSupabaseServiceClient()

    const patch = {
      created_by: userId,
      type: 'image' as const,
      status: 'draft' as const,
      story_slides: slidesParsed.data,
      content: buildStoryContent(slidesParsed.data, content?.caption),
      updated_at: new Date().toISOString(),
    }

    // Try UPDATE first with status guard — prevents overwriting publishing/completed posts
    const { data: updated, error: updateError } = await supabase
      .from('social_posts')
      .update(patch)
      .eq('id', postIdParsed.data)
      .eq('site_id', authorizedSiteId)
      .not('status', 'in', '("publishing","completed")')
      .select('id')
      .maybeSingle()

    if (updateError) {
      Sentry.captureException(updateError, { tags: { ...SENTRY_TAG, action: 'saveStoryDraft' } })
      return { ok: false, error: updateError.message }
    }

    if (updated) {
      revalidateSocialPaths()
      return { ok: true, data: { id: z.object({ id: z.string() }).parse(updated).id } }
    }

    // No row updated — either post doesn't exist (new) or status is blocked
    const { data: existing } = await supabase
      .from('social_posts')
      .select('status')
      .eq('id', postIdParsed.data)
      .eq('site_id', authorizedSiteId)
      .maybeSingle()

    if (existing) {
      // Post exists but status is publishing/completed — reject
      return {
        ok: false,
        error: existing.status === 'publishing'
          ? 'Não é possível editar — publicação em andamento.'
          : 'Não é possível editar — story já publicada.',
      }
    }

    // Post doesn't exist yet — INSERT
    const { data: inserted, error: insertError } = await supabase
      .from('social_posts')
      .insert({ id: postIdParsed.data, site_id: authorizedSiteId, ...patch })
      .select('id')
      .single()

    if (insertError?.code === '23505') return { ok: false, error: 'Post não encontrado' }
    if (insertError) {
      // Id já usado e invisível neste site: o post é de outro site.
      if (insertError.code === UNIQUE_VIOLATION) return duplicatedId('saveStoryDraft')

      Sentry.captureException(insertError, { tags: { ...SENTRY_TAG, action: 'saveStoryDraft' } })
      return { ok: false, error: insertError.message }
    }

    revalidateSocialPaths()
    return { ok: true, data: { id: z.object({ id: z.string() }).parse(inserted).id } }
  } catch (err) {
    Sentry.captureException(err, { tags: { ...SENTRY_TAG, action: 'saveStoryDraft' } })
    throw err
  }
}

// ---------------------------------------------------------------------------
// publishStoryNow
//
// Set status='publishing' and trigger the publish workflow.
// Guarded: atomic UPDATE with status filter prevents TOCTOU race conditions.
// ---------------------------------------------------------------------------

export async function publishStoryNow(
  siteId: string,
  postId: string,
  slides: unknown[],
  content?: StoryContent,
): Promise<ActionResult<{ id: string }>> {
  try {
    const { siteId: authorizedSiteId, userId } = await requireEditAccess()

    const idParsed = z.string().uuid().safeParse(siteId)
    if (!idParsed.success) return { ok: false, error: 'ID do site inválido' }

    const postIdParsed = z.string().uuid().safeParse(postId)
    if (!postIdParsed.success) return { ok: false, error: 'ID do post inválido' }

    const slidesParsed = StorySlidesSchema.safeParse(slides)
    if (!slidesParsed.success) {
      return { ok: false, error: `Invalid slides: ${limitedZodMessage(slidesParsed.error)}` }
    }

    if (idParsed.data !== authorizedSiteId) return { ok: false, error: 'Sem permissão' }

    const supabase = getSupabaseServiceClient()

    const storyContent = buildStoryContent(slidesParsed.data, content?.caption)

    const publishPatch = {
      created_by: userId,
      type: 'image' as const,
      status: 'publishing' as const,
      story_slides: slidesParsed.data,
      content: storyContent,
      updated_at: new Date().toISOString(),
    }

    // Atomic UPDATE with status guard — prevents TOCTOU race between concurrent calls
    const { data, error: updateError } = await supabase
      .from('social_posts')
      .update(publishPatch)
      .eq('id', postIdParsed.data)
      .eq('site_id', authorizedSiteId)
      .not('status', 'in', '("publishing","completed")')
      .select('*')
      .maybeSingle()

    let finalData = data

    if (updateError) {
      Sentry.captureException(updateError, { tags: { ...SENTRY_TAG, action: 'publishStoryNow' } })
      return { ok: false, error: updateError.message }
    }

    if (!finalData) {
      // No row updated — either post doesn't exist (new) or status is blocked
      const { data: existing } = await supabase
        .from('social_posts')
        .select('status')
        .eq('id', postIdParsed.data)
        .eq('site_id', authorizedSiteId)
        .maybeSingle()

      if (existing) {
        // Post exists but status is publishing/completed — reject
        return {
          ok: false,
          error: existing.status === 'publishing'
            ? 'Publicação já em andamento.'
            : 'Story já publicada.',
        }
      }

      // Post doesn't exist yet — INSERT for new posts
      const { data: inserted, error: insertError } = await supabase
        .from('social_posts')
        .insert({ id: postIdParsed.data, site_id: authorizedSiteId, ...publishPatch })
        .select('*')
        .single()

      if (insertError?.code === '23505') return { ok: false, error: 'Post não encontrado' }
      if (insertError) {
        // Id já usado e invisível neste site: o post é de outro site.
        if (insertError.code === UNIQUE_VIOLATION) return duplicatedId('publishStoryNow')

        Sentry.captureException(insertError, { tags: { ...SENTRY_TAG, action: 'publishStoryNow' } })
        return { ok: false, error: insertError.message }
      }

      finalData = inserted
    }

    // Daqui em diante o post está reservado: qualquer saída precisa tirá-lo de 'publishing'.
    let failure: string | null
    try {
      await ensureStoryDelivery(supabase, postIdParsed.data, authorizedSiteId)

      const postFields = z.object({
        user_timezone: z.string().nullable().default(null),
        template_id: z.string().nullable().default(null),
        idempotency_key: z.string().nullable().default(null),
        created_at: z.string().nullable().default(null),
      }).parse(finalData)

      const now = new Date().toISOString()
      const socialPost: SocialPostWithSlides = {
        id: postIdParsed.data,
        site_id: authorizedSiteId,
        created_by: userId,
        type: 'image',
        status: 'publishing',
        content: storyContent,
        scheduled_at: null,
        user_timezone: postFields.user_timezone ?? 'America/Sao_Paulo',
        published_at: null,
        template_id: postFields.template_id,
        idempotency_key: postFields.idempotency_key ?? crypto.randomUUID(),
        created_at: postFields.created_at ?? now,
        updated_at: now,
        story_slides: slidesParsed.data as unknown[],
      }

      // Espera o resultado para a falha do provedor chegar a quem clicou.
      failure = publishFailure(await publishSocialPost(socialPost, { alreadyClaimed: true }))
    } catch (err) {
      await failClaimedPost(supabase, postIdParsed.data, authorizedSiteId)
      Sentry.captureException(err, {
        tags: { ...SENTRY_TAG, action: 'publishStoryNow:workflow', postId: postIdParsed.data },
      })
      failure = err instanceof Error ? err.message : String(err)
    }

    revalidateSocialPaths()
    if (failure) return { ok: false, error: failure }
    return { ok: true, data: { id: postIdParsed.data } }
  } catch (err) {
    Sentry.captureException(err, { tags: { ...SENTRY_TAG, action: 'publishStoryNow' } })
    throw err
  }
}

// ---------------------------------------------------------------------------
// scheduleStory
//
// Upsert with status='scheduled' and a scheduled_at timestamp.
// Guarded: refuses to overwrite posts with status 'publishing' or 'completed'.
// ---------------------------------------------------------------------------

export async function scheduleStory(
  siteId: string,
  postId: string,
  slides: unknown[],
  scheduledAt: string,
  content?: StoryContent,
): Promise<ActionResult<{ id: string }>> {
  try {
    const { siteId: authorizedSiteId, userId } = await requireEditAccess()

    const idParsed = z.string().uuid().safeParse(siteId)
    if (!idParsed.success) return { ok: false, error: 'ID do site inválido' }

    const postIdParsed = z.string().uuid().safeParse(postId)
    if (!postIdParsed.success) return { ok: false, error: 'ID do post inválido' }

    const scheduledDate = new Date(scheduledAt)
    if (isNaN(scheduledDate.getTime())) {
      return { ok: false, error: 'Data/hora de agendamento inválida.' }
    }
    if (scheduledDate <= new Date()) {
      return { ok: false, error: 'O horário agendado deve ser no futuro.' }
    }
    const isoDate = scheduledDate.toISOString()

    const slidesParsed = StorySlidesSchema.safeParse(slides)
    if (!slidesParsed.success) {
      return { ok: false, error: `Invalid slides: ${limitedZodMessage(slidesParsed.error)}` }
    }

    if (idParsed.data !== authorizedSiteId) return { ok: false, error: 'Sem permissão' }

    const supabase = getSupabaseServiceClient()

    const patch = {
      created_by: userId,
      type: 'image' as const,
      status: 'scheduled' as const,
      story_slides: slidesParsed.data,
      scheduled_at: isoDate,
      content: buildStoryContent(slidesParsed.data, content?.caption),
      updated_at: new Date().toISOString(),
    }

    // Try UPDATE first with status guard — prevents overwriting publishing/completed posts
    const { data: updated, error: updateError } = await supabase
      .from('social_posts')
      .update(patch)
      .eq('id', postIdParsed.data)
      .eq('site_id', authorizedSiteId)
      .not('status', 'in', '("publishing","completed")')
      .select('id')
      .maybeSingle()

    if (updateError) {
      Sentry.captureException(updateError, { tags: { ...SENTRY_TAG, action: 'scheduleStory' } })
      return { ok: false, error: updateError.message }
    }

    if (updated) {
      await ensureStoryDelivery(supabase, postIdParsed.data, authorizedSiteId)
      revalidateSocialPaths()
      return { ok: true, data: { id: z.object({ id: z.string() }).parse(updated).id } }
    }

    // No row updated — either post doesn't exist (new) or status is blocked
    const { data: existing } = await supabase
      .from('social_posts')
      .select('status')
      .eq('id', postIdParsed.data)
      .eq('site_id', authorizedSiteId)
      .maybeSingle()

    if (existing) {
      // Post exists but status is publishing/completed — reject
      return {
        ok: false,
        error: existing.status === 'publishing'
          ? 'Não é possível agendar — publicação em andamento.'
          : 'Não é possível agendar — story já publicada.',
      }
    }

    // Post doesn't exist yet — INSERT
    const { data: inserted, error: insertError } = await supabase
      .from('social_posts')
      .insert({ id: postIdParsed.data, site_id: authorizedSiteId, ...patch })
      .select('id')
      .single()

    if (insertError?.code === '23505') return { ok: false, error: 'Post não encontrado' }
    if (insertError) {
      // Id já usado e invisível neste site: o post é de outro site.
      if (insertError.code === UNIQUE_VIOLATION) return duplicatedId('scheduleStory')

      Sentry.captureException(insertError, { tags: { ...SENTRY_TAG, action: 'scheduleStory' } })
      return { ok: false, error: insertError.message }
    }

    await ensureStoryDelivery(supabase, postIdParsed.data, authorizedSiteId)

    revalidateSocialPaths()
    return { ok: true, data: { id: z.object({ id: z.string() }).parse(inserted).id } }
  } catch (err) {
    Sentry.captureException(err, { tags: { ...SENTRY_TAG, action: 'scheduleStory' } })
    throw err
  }
}
