'use server'

import * as Sentry from '@sentry/nextjs'
import { requireSiteScope } from '@tn-figueiredo/auth-nextjs/server'
import { revalidatePath, revalidateTag } from 'next/cache'
import { compileMdx, isSafeUrl, type CompiledMdx } from '@tn-figueiredo/cms'
import { postRepo } from '@/lib/cms/repositories'
import { blogRegistry } from '@/lib/cms/registry'
import { getSiteContext } from '@/lib/cms/site-context'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { requireSiteAdminForRow } from '@/lib/cms/auth-guards'
import { afterWrite } from '@/lib/cms/after-write'
import { revalidateBlogPostSeo } from '@/lib/seo/cache-invalidation'
import { parseMdxFrontmatter, SeoExtrasValidationError } from '@/lib/seo/frontmatter'
import { trackMediaUsage } from '@/lib/media/track-usage'
import { compileJsonContent } from '@/lib/cms/compile-json'
import { ensureTranslation, findIncompleteLanguages, toDbLocale } from '@/lib/cms/blog-locale'
import { sanitizeForLike } from '@/lib/pipeline/sanitize'
import type { JSONContent } from '@tiptap/core'
import type { ZodIssue } from 'zod'
import type { DistPlatformId, DistTiming } from './types'

export interface SavePostActionInput {
  content_mdx: string
  title: string
  slug: string
  excerpt?: string | null
  meta_title?: string | null
  meta_description?: string | null
  og_image_url?: string | null
  cover_image_url?: string | null
  tag_id?: string | null
  category?: string | null
  // Blog overhaul: structured content + series
  content_json?: Record<string, unknown> | null
  content_html?: string | null
  colophon?: string | null
  notes?: string[] | null
  pull_quote?: string | null
  key_points?: string[] | null
  previous_post_id?: string | null
  continues_in_next?: boolean
  hashtag_ids?: string[]
}

export type SavePostActionResult =
  | { ok: true; postId?: string }
  | { ok: false; error: 'validation_failed'; fields: Record<string, string> }
  | { ok: false; error: 'compile_failed'; message: string }
  | { ok: false; error: 'invalid_seo_extras'; details: ZodIssue[] }
  | { ok: false; error: 'db_error'; message: string }
  | { ok: false; error: 'post_live' | 'slug_taken' }

// supabase-js não lança: a falha de escrita volta em `error`.
function writeFailed(error: { message: string }) {
  return { ok: false as const, error: 'db_error' as const, message: error.message }
}

// 0 linhas não vem como erro: sem conferir, o "salvo" seria falso.
function writeProblem({ data, error }: { data: unknown[] | null; error: { message: string } | null }): string | null {
  return error?.message ?? (data?.length ? null : 'not_found')
}

export async function savePost(
  id: string,
  locale: string,
  input: SavePostActionInput,
): Promise<SavePostActionResult> {
  if (!input.title.trim()) {
    return { ok: false, error: 'validation_failed', fields: { title: 'required' } }
  }
  if (!input.slug.trim()) {
    return { ok: false, error: 'validation_failed', fields: { slug: 'required' } }
  }
  if (!isSafeUrl(input.og_image_url)) {
    return { ok: false, error: 'validation_failed', fields: { og_image_url: 'invalid_url' } }
  }
  if (!isSafeUrl(input.cover_image_url)) {
    return { ok: false, error: 'validation_failed', fields: { cover_image_url: 'invalid_url' } }
  }

  const { siteId } = await requireSiteAdminForRow('blog_posts', id)
  locale = toDbLocale(locale)
  // O update do repositório não insere: a linha do idioma tem de existir antes.
  const ensure = () => ensureTranslation(getSupabaseServiceClient(), id, locale, {
    title: input.title,
    slug: input.slug,
    content_mdx: '',
  })

  // TipTap JSON path — compile JSON to HTML, skip MDX pipeline entirely
  // Deep-clone to strip Next.js client reference proxies that block property access in server actions
  if (input.content_json && Object.keys(input.content_json).length > 0) {
    const plainJson = JSON.parse(JSON.stringify(input.content_json)) as JSONContent
    const compiled = await compileJsonContent(plainJson)

    const ensured = await ensure()
    if (!ensured.ok) return ensured

    try {
      await postRepo().update(id, {
        ...(input.cover_image_url !== undefined ? { cover_image_url: input.cover_image_url } : {}),
        translation: {
          locale,
          title: input.title,
          slug: input.slug,
          excerpt: input.excerpt ?? null,
          content_mdx: input.content_mdx || undefined,
          content_compiled: null,
          content_toc: compiled.toc,
          reading_time_min: compiled.readingTimeMin,
          ...(input.meta_title !== undefined ? { meta_title: input.meta_title } : {}),
          ...(input.meta_description !== undefined ? { meta_description: input.meta_description } : {}),
          ...(input.og_image_url !== undefined ? { og_image_url: input.og_image_url } : {}),
        },
      })
    } catch (e) {
      return { ok: false, error: 'db_error' as const, message: e instanceof Error ? e.message : String(e) }
    }

    try {
      const supabase = getSupabaseServiceClient()
      const txPatch: Record<string, unknown> = {
        content_json: plainJson,
        content_html: compiled.html,
      }
      if (input.colophon !== undefined) txPatch.colophon = input.colophon || null
      if (input.notes !== undefined) txPatch.notes = input.notes && input.notes.length > 0 ? input.notes : null
      if (input.pull_quote !== undefined) txPatch.pull_quote = input.pull_quote || null
      if (input.key_points !== undefined) txPatch.key_points = input.key_points && input.key_points.length > 0 ? input.key_points : null
      const failed = writeProblem(await supabase
        .from('blog_translations')
        .update(txPatch)
        .eq('post_id', id)
        .eq('locale', locale)
        .select('id'))
      if (failed) return writeFailed({ message: failed })
    } catch (e) {
      return { ok: false, error: 'db_error' as const, message: e instanceof Error ? e.message : String(e) }
    }

    {
      const supabase = getSupabaseServiceClient()
      const postPatch: Record<string, unknown> = {}
      if (input.tag_id !== undefined) postPatch.tag_id = input.tag_id
      if (input.category !== undefined) postPatch.category = input.category
      if (input.previous_post_id !== undefined) postPatch.previous_post_id = input.previous_post_id || null
      if (input.continues_in_next !== undefined) postPatch.continues_in_next = input.continues_in_next
      if (Object.keys(postPatch).length > 0) {
        const failed = writeProblem(await supabase.from('blog_posts').update(postPatch).eq('id', id).select('id'))
        if (failed) return writeFailed({ message: failed })
      }
    }

    if (input.hashtag_ids !== undefined) {
      const supabase = getSupabaseServiceClient()
      const { error: deleteError } = await supabase.from('post_hashtags').delete().eq('post_id', id)
      if (deleteError) return writeFailed(deleteError)
      if (input.hashtag_ids.length > 0) {
        const rows = input.hashtag_ids.map(hid => ({ post_id: id, hashtag_id: hid }))
        const { error } = await supabase.from('post_hashtags').insert(rows)
        if (error) return writeFailed(error)
      }
    }

    revalidateBlogPostSeo(siteId, id, locale, input.slug)
    revalidateTag('blog-hub', { expire: 0 })
    revalidateTag('pipeline-blog', { expire: 0 })
    return { ok: true, postId: id }
  }

  // Sprint 5b PR-C: parse YAML frontmatter (seo_extras) BEFORE compile.
  // Stripped content is what we compile + persist so the editor doesn't
  // re-render the frontmatter as MDX body on next open.
  let parsed: ReturnType<typeof parseMdxFrontmatter>
  try {
    parsed = parseMdxFrontmatter(input.content_mdx)
  } catch (e) {
    if (e instanceof SeoExtrasValidationError) {
      return { ok: false, error: 'invalid_seo_extras', details: e.issues }
    }
    throw e
  }
  const { content: strippedContent, seoExtras } = parsed

  let compiled: CompiledMdx
  try {
    compiled = await compileMdx(strippedContent, blogRegistry)
  } catch (e) {
    return {
      ok: false,
      error: 'compile_failed',
      message: e instanceof Error ? e.message : String(e),
    }
  }

  const ensured = await ensure()
  if (!ensured.ok) return ensured

  try {
    await postRepo().update(id, {
      ...(input.cover_image_url !== undefined ? { cover_image_url: input.cover_image_url } : {}),
      translation: {
        locale,
        title: input.title,
        slug: input.slug,
        excerpt: input.excerpt ?? null,
        content_mdx: strippedContent,
        content_compiled: compiled.compiledSource,
        content_toc: compiled.toc,
        reading_time_min: compiled.readingTimeMin,
        ...(input.meta_title !== undefined ? { meta_title: input.meta_title } : {}),
        ...(input.meta_description !== undefined ? { meta_description: input.meta_description } : {}),
        ...(input.og_image_url !== undefined ? { og_image_url: input.og_image_url } : {}),
      },
    })
  } catch (e) {
    return {
      ok: false,
      error: 'db_error',
      message: e instanceof Error ? e.message : String(e),
    }
  }

  {
    const supabase = getSupabaseServiceClient()
    const postPatch: Record<string, unknown> = {}
    if (input.tag_id !== undefined) postPatch.tag_id = input.tag_id
    if (input.category !== undefined) postPatch.category = input.category
    if (input.previous_post_id !== undefined) postPatch.previous_post_id = input.previous_post_id || null
    if (input.continues_in_next !== undefined) postPatch.continues_in_next = input.continues_in_next
    if (Object.keys(postPatch).length > 0) {
      const failed = writeProblem(await supabase.from('blog_posts').update(postPatch).eq('id', id).select('id'))
      if (failed) return writeFailed({ message: failed })
    }
  }

  // Workaround: @tn-figueiredo/cms@0.2.0 `UpdatePostInput.translation` does
  // NOT expose `seo_extras` (only set added by Sprint 5b PR-A migration
  // 20260501000002). Apply the column update via the service-role client
  // directly. Authorization already enforced via `requireSiteAdminForRow`.
  // TODO(cms): when @tn-figueiredo/cms ships seo_extras in UpdatePostInput,
  // collapse this into the call above.
  //
  // We only write when frontmatter actually parsed to a non-null value so
  // submitting the editor with plain MDX (no `---` block) leaves the existing
  // seo_extras untouched. To clear it the editor must emit an explicit
  // `seo_extras: {}` block (rejected by the Zod `.strict()` schema as empty
  // — Sprint 6+ admin UI will surface a "remove extras" affordance).
  if (seoExtras !== null) {
    try {
      const supabase = getSupabaseServiceClient()
      const failed = writeProblem(await supabase
        .from('blog_translations')
        .update({ seo_extras: seoExtras })
        .eq('post_id', id)
        .eq('locale', locale)
        .select('id'))
      if (failed) return writeFailed({ message: failed })
    } catch (e) {
      return {
        ok: false,
        error: 'db_error',
        message: e instanceof Error ? e.message : String(e),
      }
    }
  }

  // Blog overhaul: persist structured metadata columns
  {
    const txPatch: Record<string, unknown> = {}
    if (input.content_json !== undefined) txPatch.content_json = input.content_json
    if (input.content_html !== undefined) txPatch.content_html = input.content_html
    if (input.colophon !== undefined) txPatch.colophon = input.colophon || null
    if (input.notes !== undefined) txPatch.notes = input.notes && input.notes.length > 0 ? input.notes : null
    if (input.pull_quote !== undefined) txPatch.pull_quote = input.pull_quote || null
    if (input.key_points !== undefined) txPatch.key_points = input.key_points && input.key_points.length > 0 ? input.key_points : null

    if (Object.keys(txPatch).length > 0) {
      const supabase = getSupabaseServiceClient()
      const failed = writeProblem(await supabase
        .from('blog_translations')
        .update(txPatch)
        .eq('post_id', id)
        .eq('locale', locale)
        .select('id'))
      if (failed) return writeFailed({ message: failed })
    }
  }

  // Blog overhaul: sync hashtags
  if (input.hashtag_ids !== undefined) {
    const supabase = getSupabaseServiceClient()
    const { error: deleteError } = await supabase.from('post_hashtags').delete().eq('post_id', id)
    if (deleteError) return writeFailed(deleteError)

    if (input.hashtag_ids.length > 0) {
      const rows = input.hashtag_ids.map(hid => ({
        post_id: id,
        hashtag_id: hid,
      }))
      const { error } = await supabase.from('post_hashtags').insert(rows)
      if (error) return writeFailed(error)
    }
  }

  revalidateBlogPostSeo(siteId, id, locale, input.slug)
  revalidateTag('blog-hub', { expire: 0 })
  revalidateTag('pipeline-blog', { expire: 0 })
  return { ok: true, postId: id }
}

export async function publishPost(
  id: string,
): Promise<void | { ok: false; error: 'incomplete_language'; message: string }> {
  const { siteId } = await requireSiteAdminForRow('blog_posts', id)
  const db = getSupabaseServiceClient()
  const check = await findIncompleteLanguages(db, [id])
  if (!check.ok) throw new Error(check.error)
  const message = check.problems.get(id)
  if (message) {
    // Post já no ar segue atualizando: a trava é só para quem vai entrar no ar.
    const { data: current, error } = await db.from('blog_posts').select('status').eq('id', id).maybeSingle()
    if (error) throw new Error(error.message)
    if (current?.status !== 'published') return { ok: false, error: 'incomplete_language', message }
  }
  const post = await postRepo().publish(id)
  // Daqui para baixo o post já está no ar: nada pode fazer a ação falhar.
  for (const tx of post.translations) {
    await afterWrite('revalidate', id, () => revalidateBlogPostSeo(siteId, id, tx.locale, tx.slug))
  }
  // Sem await: o publicar não espera o pipeline.
  void afterWrite('pipeline-sync', id, async () => {
    const { syncPipelineOnPostStatusChange } = await import('@/lib/pipeline/blog-sync')
    await syncPipelineOnPostStatusChange(id, 'published', 'draft')
  })
  // Social auto-share: fire-and-forget
  const postWithSocial = post as typeof post & { social_config?: { enabled: boolean } }
  await afterWrite('social', id, async () => {
    if (!postWithSocial.social_config?.enabled) return
    const { createSocialPostFromContent } = await import('@/lib/social/create-from-content')
    // Sem await: o publicar não espera a rede social.
    void createSocialPostFromContent({
      supabase: getSupabaseServiceClient(),
      siteId,
      contentType: 'blog',
      contentId: id,
      config: postWithSocial.social_config as unknown as import('@/lib/social/types').SocialConfig,
      origin: 'auto',
      userId: 'system',
    }).catch((err: unknown) =>
      Sentry.captureException(err, {
        tags: { context: 'social-auto-share', contentType: 'blog' },
        extra: { postId: id },
      }),
    )
  })

  // Distribuição planejada no editor (stage Publicação) — materializa social post
  await afterWrite('distribution', id, async () => {
    const { data: postRow, error: planError } = await getSupabaseServiceClient()
      .from('blog_posts')
      .select('distribution_plan')
      .eq('id', id)
      .single()
    if (planError) throw planError
    const plan = (postRow?.distribution_plan ?? {}) as import('@/lib/social/distribution-to-config').BlogDistributionPlan
    if (Object.keys(plan).length > 0 && !postWithSocial.social_config?.enabled) {
      const [{ distributionToSocialConfig }, { createSocialPostFromContent }] = await Promise.all([
        import('@/lib/social/distribution-to-config'),
        import('@/lib/social/create-from-content'),
      ])
      const { data: tagRows, error: tagError } = await getSupabaseServiceClient()
        .from('post_hashtags').select('hashtags(name)').eq('post_id', id)
      if (tagError) throw tagError
      const hashtags = ((tagRows ?? []) as unknown as Array<{ hashtags: { name: string } | null }>)
        .map(r => r.hashtags?.name).filter((n): n is string => !!n)
      createSocialPostFromContent({
        supabase: getSupabaseServiceClient(),
        siteId,
        contentType: 'blog',
        contentId: id,
        config: distributionToSocialConfig(plan, hashtags),
        origin: 'publish_modal',
        userId: 'system',
      }).catch((err: unknown) =>
        Sentry.captureException(err, {
          tags: { context: 'blog-distribution-publish', contentType: 'blog' },
          extra: { postId: id },
        }),
      )
    }
  })
}

export async function unpublishPost(id: string): Promise<void> {
  const { siteId } = await requireSiteAdminForRow('blog_posts', id)
  const post = await postRepo().unpublish(id)
  for (const tx of post.translations) {
    await afterWrite('revalidate', id, () => revalidateBlogPostSeo(siteId, id, tx.locale, tx.slug))
  }
}

export async function archivePost(id: string): Promise<void> {
  const { siteId } = await requireSiteAdminForRow('blog_posts', id)
  const post = await postRepo().archive(id)
  // Sprint 5b PR-C bug fix: previously only `revalidatePath('/blog/${locale}')`
  // was called for the FIRST translation. The slug page was missed (stale
  // archived post visible until next on-demand revalidate). The SEO helper
  // covers both the index AND the slug page, plus tag-based invalidation.
  for (const tx of post.translations) {
    revalidateBlogPostSeo(siteId, id, tx.locale, tx.slug)
  }
}

export type DeletePostResult =
  | { ok: true }
  | { ok: false; error: 'already_published' | 'not_found' | 'db_error'; message?: string }

export async function deletePost(id: string): Promise<DeletePostResult> {
  const { siteId } = await requireSiteAdminForRow('blog_posts', id)
  const post = await postRepo().getById(id)
  if (!post) return { ok: false, error: 'not_found' }
  if (post.status !== 'draft' && post.status !== 'archived') {
    // Stale delete attempt from a list view that showed the post as deletable
    // before it was published elsewhere. Surface explicitly so the UI can
    // re-render.
    return { ok: false, error: 'already_published' }
  }
  try {
    await postRepo().delete(id)
  } catch (e) {
    return {
      ok: false,
      error: 'db_error',
      message: e instanceof Error ? e.message : String(e),
    }
  }
  for (const tx of post.translations) {
    revalidateBlogPostSeo(siteId, id, tx.locale, tx.slug)
  }
  revalidatePath('/cms/blog')
  return { ok: true }
}

export async function saveCoverImage(
  postId: string,
  url: string | null,
): Promise<{ ok: boolean; error?: string }> {
  await requireSiteAdminForRow('blog_posts', postId)
  if (url !== null && !isSafeUrl(url) && !url.startsWith('https://')) {
    return { ok: false, error: 'invalid_url' }
  }
  const supabase = getSupabaseServiceClient()
  const failed = writeProblem(await supabase
    .from('blog_posts')
    .update({ cover_image_url: url })
    .eq('id', postId)
    .select('id'))
  if (failed) return { ok: false, error: failed }
  return { ok: true }
}

export async function uploadAsset(file: File, postId: string): Promise<{ url: string }> {
  await requireSiteAdminForRow('blog_posts', postId)
  const ctx = await getSiteContext()

  const { uploadMediaAsset } = await import('@/lib/media/upload')
  const result = await uploadMediaAsset({
    file,
    filename: file.name,
    folder: 'blog',
    siteId: ctx.siteId,
    uploadedBy: 'system',
    tags: [`post:${postId}`],
  })
  if (!result.ok) throw new Error(result.error)

  await trackMediaUsage(result.asset.id, 'blog_post', postId, 'inline_image')
  return { url: result.asset.blobUrl }
}

export async function searchPosts(
  siteId: string,
  locale: string,
  query: string,
  excludeId: string | null,
): Promise<Array<{ id: string; title: string; slug: string }>> {
  const ctx = await getSiteContext()
  if (ctx.siteId !== siteId) return []
  const access = await requireSiteScope({ area: 'cms', siteId, mode: 'edit' })
  if (!access.ok) return []
  const db = getSupabaseServiceClient()
  let q = db
    .from('blog_translations')
    .select('post_id, title, slug, blog_posts!inner(id, site_id)')
    .eq('locale', locale)
    .eq('blog_posts.site_id', siteId)
    .ilike('title', `%${sanitizeForLike(query)}%`)
    .limit(10)

  if (excludeId) {
    q = q.neq('post_id', excludeId)
  }

  const { data } = await q
  return ((data ?? []) as unknown as Array<{ post_id: string; title: string; slug: string }>).map(row => ({
    id: row.post_id,
    title: row.title,
    slug: row.slug,
  }))
}

// ─── Pipeline Linking ────────────────────────────────────────────────────────

export async function linkToPipelineItem(
  postId: string,
  pipelineItemId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { siteId } = await getSiteContext()
  await requireSiteAdminForRow('blog_posts', postId)

  const { linkPostToItem } = await import('@/lib/pipeline/blog-link')
  const result = await linkPostToItem(pipelineItemId, postId, siteId, null)
  if (!result.ok) return { ok: false, error: result.error }

  return { ok: true }
}

export async function unlinkFromPipeline(
  postId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { siteId } = await getSiteContext()
  await requireSiteAdminForRow('blog_posts', postId)

  const { getPipelineItemForPost, unlinkPostFromItem } = await import('@/lib/pipeline/blog-link')
  const item = await getPipelineItemForPost(postId)
  if (!item) return { ok: true }

  return await unlinkPostFromItem(item.id, siteId, null)
}

export type { PipelineSearchResult } from '@/app/cms/(authed)/blog/actions'

export async function searchPipelineItems(
  siteId: string,
  query: string,
): Promise<import('@/app/cms/(authed)/blog/actions').PipelineSearchResult[]> {
  const ctx = await getSiteContext()
  if (ctx.siteId !== siteId) return []
  const { searchPipelineItems: search } = await import('@/app/cms/(authed)/blog/actions')
  return search(siteId, query)
}

// ─── Distribution Plan (stage Publicação) ───────────────────────────────────

const VALID_PLATFORMS = new Set<string>(
  ['instagram', 'bluesky', 'facebook', 'youtube'] satisfies DistPlatformId[],
)
const VALID_TIMINGS = new Set<string>(
  ['with', 'plus1', 'plus1d'] satisfies DistTiming[],
)

export async function saveDistributionPlan(
  postId: string,
  plan: Record<string, string>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireSiteAdminForRow('blog_posts', postId)
  } catch {
    return { ok: false, error: 'unauthorized' }
  }
  for (const [platform, timing] of Object.entries(plan)) {
    if (!VALID_PLATFORMS.has(platform) || !VALID_TIMINGS.has(timing)) {
      return { ok: false, error: 'invalid_plan' }
    }
  }
  const supabase = getSupabaseServiceClient()
  const failed = writeProblem(await supabase
    .from('blog_posts')
    .update({ distribution_plan: plan })
    .eq('id', postId)
    .select('id'))
  if (failed) return { ok: false, error: 'db_error' }
  return { ok: true }
}

// ─── Granular Field Save (Inspector) ────────────────────────────────────────

const POST_LEVEL_FIELDS = new Set(['tag_id', 'category', 'previous_post_id', 'continues_in_next'])
const TRANSLATION_LEVEL_FIELDS = new Set(['slug', 'excerpt', 'meta_title', 'meta_description', 'og_image_url'])
const SEO_FIELDS = new Set(['slug', 'meta_title', 'meta_description', 'og_image_url'])

export async function savePostField(
  postId: string,
  locale: string,
  field: string,
  value: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  let siteId: string
  try {
    const res = await requireSiteAdminForRow('blog_posts', postId)
    siteId = res.siteId
  } catch {
    return { ok: false, error: 'unauthorized' }
  }

  if (!POST_LEVEL_FIELDS.has(field) && !TRANSLATION_LEVEL_FIELDS.has(field)) {
    return { ok: false, error: 'invalid_field' }
  }

  const supabase = getSupabaseServiceClient()
  locale = toDbLocale(locale)

  if (POST_LEVEL_FIELDS.has(field)) {
    const failed = writeProblem(await supabase
      .from('blog_posts')
      .update({ [field]: value })
      .eq('id', postId)
      .select('id'))
    if (failed) return { ok: false, error: 'db_error' }
  } else {
    const failed = writeProblem(await supabase
      .from('blog_translations')
      .update({ [field]: value })
      .eq('post_id', postId)
      .eq('locale', locale)
      .select('id'))
    if (failed) return { ok: false, error: 'db_error' }
  }

  if (SEO_FIELDS.has(field)) {
    // When slug changes we pass the new value for path revalidation.
    // For other SEO fields (meta_title, meta_description, og_image_url) the
    // slug hasn't changed — tag-based invalidation covers the cache entries,
    // and the path param is unused for tag-only revalidation.
    const slug = field === 'slug' ? (value as string) : ''
    revalidateBlogPostSeo(siteId, postId, locale, slug)
    revalidateTag('blog-hub', { expire: 0 })
  }

  return { ok: true }
}
