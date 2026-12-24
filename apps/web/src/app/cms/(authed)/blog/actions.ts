'use server'

import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { createServerClient } from '@tn-figueiredo/auth-nextjs'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { getSiteContext } from '@/lib/cms/site-context'
import { revalidateBlogPostSeo } from '@/lib/seo/cache-invalidation'
import { requireEditScope, revalidateBlogHub, generateTagSlug } from './_shared/server-utils'
import { isValidTransition } from './_hub/hub-utils'
import { syncPipelineOnPostStatusChange } from '@/lib/pipeline/blog-sync'
import { prepareBlogTranslationPatch, type BlogContentPatch } from '@/lib/pipeline/draft-to-blog'
import { ensureTrackedLink, deactivateSourceLinks } from '@/lib/links/auto-link'
import { buildShortUrl } from '@/lib/links/short-url'
import * as Sentry from '@sentry/nextjs'
import { afterWrite } from '@/lib/cms/after-write'
import { ensureTranslation, findIncompleteLanguages, toDbLocale } from '@/lib/cms/blog-locale'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://bythiagofigueiredo.com'
import { socialConfigSchema } from '@/lib/social/schemas'

import type { SocialConfig } from '@/lib/social/types'

export async function bulkPublish(
  postIds: string[],
): Promise<{ ok: true; count: number } | { ok: false; error: string; message?: string }> {
  if (postIds.length === 0) return { ok: true, count: 0 }

  const { siteId } = await getSiteContext()
  await requireEditScope(siteId)

  const supabase = getSupabaseServiceClient()
  const publishable = ['draft', 'ready', 'pending_review']

  // Um post com idioma incompleto barra o lote inteiro.
  const check = await findIncompleteLanguages(supabase, postIds)
  if (!check.ok) return { ok: false, error: check.error }
  if (check.problems.size > 0) {
    const { data: blocked, error: blockedError } = await supabase
      .from('blog_posts')
      .select('id')
      .in('id', [...check.problems.keys()])
      .eq('site_id', siteId)
      .in('status', publishable)
    if (blockedError) return { ok: false, error: blockedError.message }
    if (blocked?.length) {
      const id = blocked[0]!.id as string
      return { ok: false, error: 'incomplete_language', message: `"${check.titles.get(id)}": ${check.problems.get(id)}` }
    }
  }

  // CAS: only transition posts that are currently in publishable statuses
  const { data, error } = await supabase
    .from('blog_posts')
    .update({ status: 'published', published_at: new Date().toISOString() })
    .in('id', postIds)
    .eq('site_id', siteId)
    .in('status', publishable)
    .select('id, locale, social_config, blog_translations(locale, slug)')

  if (error) return { ok: false, error: error.message }

  const published = data ?? []
  if (published.length === 0) return { ok: false, error: 'no_posts_updated' }
  for (const post of published) {
    const postLocale = (post as { id: string; locale?: string }).locale
    const translations = (post as { id: string; blog_translations: Array<{ locale: string; slug: string }> }).blog_translations ?? []
    translations.sort((a, b) => {
      if (a.locale === postLocale) return -1
      if (b.locale === postLocale) return 1
      return a.locale.localeCompare(b.locale)
    })
    for (const tx of translations) {
      revalidateBlogPostSeo(siteId, post.id, tx.locale, tx.slug)
    }
    // Create tracked link (idempotent)
    const primaryTx = translations[0]
    if (primaryTx) {
      ensureTrackedLink(supabase, siteId, post.id, 'blog', `${APP_URL}/${primaryTx.locale}/blog/${primaryTx.slug}`, primaryTx.slug).catch(err => Sentry.captureException(err, { tags: { component: 'blog-actions', action: 'ensure-tracked-link' } }))
    }
  }

  // publicação em massa muda a home pública (home-posts/home-tags via blog-hub)
  revalidateBlogHub(siteId)
  for (const post of published) {
    syncPipelineOnPostStatusChange(post.id, 'published', 'draft').catch(err => Sentry.captureException(err, { tags: { component: 'blog-actions', action: 'pipeline-sync' } }))
  }
  // Social auto-share: fire-and-forget for each published post with social_config
  for (const post of published) {
    const p = post as { id: string; social_config?: { enabled: boolean } }
    if (p.social_config?.enabled) {
      import('@/lib/social/create-from-content').then(({ createSocialPostFromContent }) =>
        createSocialPostFromContent({
          supabase,
          siteId,
          contentType: 'blog',
          contentId: p.id,
          config: p.social_config as unknown as SocialConfig,
          origin: 'auto',
          userId: 'system',
        }).catch(err => Sentry.captureException(err, { tags: { component: 'blog-actions', action: 'social-publish' } })),
      )
    }
  }
  return { ok: true, count: published.length }
}

export async function bulkArchive(
  postIds: string[],
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  if (postIds.length === 0) return { ok: true, count: 0 }

  const { siteId } = await getSiteContext()
  await requireEditScope(siteId)

  const supabase = getSupabaseServiceClient()

  // CAS: only archive posts that are currently published or draft
  const { data, error } = await supabase
    .from('blog_posts')
    .update({ status: 'archived' })
    .in('id', postIds)
    .eq('site_id', siteId)
    .in('status', ['published', 'draft', 'ready', 'pending_review'])
    .select('id, blog_translations(locale, slug)')

  if (error) return { ok: false, error: error.message }

  const archived = data ?? []
  if (archived.length === 0) return { ok: false, error: 'no_posts_updated' }
  for (const post of archived) {
    const translations = (post as { id: string; blog_translations: Array<{ locale: string; slug: string }> }).blog_translations ?? []
    for (const tx of translations) {
      revalidateBlogPostSeo(siteId, post.id, tx.locale, tx.slug)
    }
    // Deactivate tracked links on archive
    deactivateSourceLinks(supabase, post.id, 'blog').catch(err => Sentry.captureException(err, { tags: { component: 'blog-actions', action: 'deactivate-links' } }))
  }

  // arquivar remove o post da home pública
  revalidateBlogHub(siteId)
  return { ok: true, count: archived.length }
}

export async function bulkDelete(
  postIds: string[],
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  if (postIds.length === 0) return { ok: true, count: 0 }

  const { siteId } = await getSiteContext()
  await requireEditScope(siteId)

  const supabase = getSupabaseServiceClient()

  // CAS: only delete drafts (safety — never delete published posts)
  const { data: toDelete, error: fetchError } = await supabase
    .from('blog_posts')
    .select('id, blog_translations(locale, slug)')
    .in('id', postIds)
    .eq('site_id', siteId)
    .in('status', ['draft', 'archived'])

  if (fetchError) return { ok: false, error: fetchError.message }

  const rows = toDelete ?? []
  if (rows.length === 0) return { ok: true, count: 0 }

  const deleteIds = rows.map((r) => r.id)
  const { error: deleteError } = await supabase
    .from('blog_posts')
    .delete()
    .in('id', deleteIds)
    .eq('site_id', siteId)

  if (deleteError) return { ok: false, error: deleteError.message }

  for (const post of rows) {
    const translations = (post as { id: string; blog_translations: Array<{ locale: string; slug: string }> }).blog_translations ?? []
    for (const tx of translations) {
      revalidateBlogPostSeo(siteId, post.id, tx.locale, tx.slug)
    }
    deactivateSourceLinks(supabase, post.id, 'blog').catch(err => Sentry.captureException(err, { tags: { component: 'blog-actions', action: 'deactivate-links' } }))
  }

  // delete remove o post da home pública
  revalidateBlogHub(siteId)
  return { ok: true, count: rows.length }
}

export async function bulkChangeAuthor(
  postIds: string[],
  newAuthorId: string,
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  if (postIds.length === 0) return { ok: true, count: 0 }
  if (!newAuthorId) return { ok: false, error: 'author_id_required' }

  const { siteId } = await getSiteContext()
  await requireEditScope(siteId)

  const supabase = getSupabaseServiceClient()

  // Verify author exists and belongs to site
  const { data: author, error: authorError } = await supabase
    .from('authors')
    .select('id')
    .eq('id', newAuthorId)
    .eq('site_id', siteId)
    .maybeSingle()

  if (authorError) return { ok: false, error: authorError.message }
  if (!author) return { ok: false, error: 'author_not_found' }

  const { data, error } = await supabase
    .from('blog_posts')
    .update({ author_id: newAuthorId })
    .in('id', postIds)
    .eq('site_id', siteId)
    .select('id')

  if (error) return { ok: false, error: error.message }
  if (!data?.length) return { ok: false, error: 'no_posts_updated' }

  revalidatePath('/cms/blog')
  return { ok: true, count: data.length }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────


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


// ─── Hub Mutations ────────────────────────────────────────────────────────────

export async function createPost(input: {
  title?: string
  locale: string
  tagId?: string | null
  status?: 'idea' | 'draft'
}): Promise<{ ok: true; postId: string; slug: string } | { ok: false; error: string }> {
  const { siteId } = await getSiteContext()
  await requireEditScope(siteId)

  const userClient = await getUserClient()
  const { data: { user } } = await userClient.auth.getUser()
  if (!user) return { ok: false, error: 'unauthenticated' }

  const supabase = getSupabaseServiceClient()

  // Resolve author: try linked user first, then site default
  let { data: author } = await supabase
    .from('authors')
    .select('id')
    .eq('user_id', user.id)
    .eq('site_id', siteId)
    .maybeSingle()

  if (!author) {
    const { data: defaultAuthor } = await supabase
      .from('authors')
      .select('id')
      .eq('site_id', siteId)
      .eq('is_default', true)
      .maybeSingle()
    author = defaultAuthor
  }

  if (!author) return { ok: false, error: 'no author found for this site' }

  const isPt = input.locale === 'pt-BR'
  const defaultTitle = isPt ? 'Sem título' : 'Untitled'
  const title = input.title?.trim() || defaultTitle
  const slug = `${generateTagSlug(title)}-${Date.now()}`

  const { data: post, error: postError } = await supabase
    .from('blog_posts')
    .insert({
      site_id: siteId,
      locale: input.locale,
      status: input.status ?? 'idea',
      tag_id: input.tagId ?? null,
      author_id: author.id,
      owner_user_id: user.id,
    })
    .select('id')
    .single()

  if (postError) return { ok: false, error: postError.message }

  const { error: txError } = await supabase
    .from('blog_translations')
    .insert({
      post_id: post.id,
      locale: input.locale,
      title,
      slug,
      content_mdx: '',
    })

  if (txError) {
    // Roll back the orphaned post
    await supabase.from('blog_posts').delete().eq('id', post.id)
    return { ok: false, error: txError.message }
  }

  revalidateBlogHub(siteId)
  return { ok: true, postId: post.id as string, slug }
}

export async function movePost(
  postId: string,
  newStatus: string,
  scheduledFor?: string,
): Promise<{ ok: true; shortUrl?: string } | { ok: false; error: string; message?: string }> {
  const { siteId } = await getSiteContext()
  await requireEditScope(siteId)

  const supabase = getSupabaseServiceClient()

  const { data: current, error: fetchError } = await supabase
    .from('blog_posts')
    .select('id, status, locale, site_id, tag_id, social_config, blog_translations(locale, slug)')
    .eq('id', postId)
    .eq('site_id', siteId)
    .single()

  if (fetchError || !current) return { ok: false, error: 'not_found' }
  if (!isValidTransition(current.status as string, newStatus)) {
    return { ok: false, error: 'invalid_transition' }
  }

  const patch: Record<string, unknown> = { status: newStatus }
  if (newStatus === 'published') {
    patch.published_at = new Date().toISOString()
  } else if (current.status === 'published') {
    patch.published_at = null
  }
  if (newStatus === 'scheduled') {
    if (!scheduledFor) return { ok: false, error: 'scheduled_for_required' }
    const scheduledDate = new Date(scheduledFor)
    if (isNaN(scheduledDate.getTime())) return { ok: false, error: 'invalid_date' }
    if (scheduledDate.getTime() < Date.now() - 5 * 60 * 1000) return { ok: false, error: 'date_in_past' }
    patch.scheduled_for = scheduledFor
  } else if (current.status === 'scheduled') {
    patch.scheduled_for = null
  }

  if ((newStatus === 'published' || newStatus === 'scheduled') && current.status !== 'published') {
    const check = await findIncompleteLanguages(supabase, [postId])
    if (!check.ok) return { ok: false, error: check.error }
    const message = check.problems.get(postId)
    if (message) return { ok: false, error: 'incomplete_language', message }
  }

  // CAS: only update if status hasn't changed since we read it
  const { data: updated, error: updateError } = await supabase
    .from('blog_posts')
    .update(patch)
    .eq('id', postId)
    .eq('site_id', siteId)
    .eq('status', current.status)
    .select('id')

  if (updateError) return { ok: false, error: updateError.message }
  if (!updated || updated.length === 0) return { ok: false, error: 'conflict' }

  // O status já mudou no banco: nada daqui para baixo pode fazer a ação falhar.
  let shortUrl: string | undefined
  const translations = (current as { id: string; status: string; site_id: string; blog_translations: Array<{ locale: string; slug: string }> }).blog_translations ?? []
  // O idioma do post vem primeiro: é o que o link curto usa logo abaixo.
  const postLocale = (current as { locale?: string }).locale
  translations.sort((a, b) => {
    if (a.locale === postLocale) return -1
    if (b.locale === postLocale) return 1
    return a.locale.localeCompare(b.locale)
  })
  for (const tx of translations) {
    await afterWrite('revalidate', postId, () => revalidateBlogPostSeo(siteId, postId, tx.locale, tx.slug))
  }

  // Link lifecycle: create on publish, deactivate on archive
  await afterWrite('links-social', postId, async () => {
    if (newStatus === 'published') {
      const primaryTx = translations[0]
      if (primaryTx) {
        const linkResult = await ensureTrackedLink(supabase, siteId, postId, 'blog', `${APP_URL}/${primaryTx.locale}/blog/${primaryTx.slug}`, primaryTx.slug).catch(() => null)
        if (linkResult) {
          shortUrl = buildShortUrl(linkResult.code)
        }
      }
      // Social auto-share: fire-and-forget
      const rawSocialConfig = (current as { social_config?: unknown }).social_config
      const parsedSocialConfig = socialConfigSchema.safeParse(rawSocialConfig)
      if (parsedSocialConfig.success && parsedSocialConfig.data.enabled) {
        const { createSocialPostFromContent } = await import('@/lib/social/create-from-content')
        void createSocialPostFromContent({
          supabase,
          siteId,
          contentType: 'blog',
          contentId: postId,
          config: parsedSocialConfig.data as SocialConfig,
          origin: 'auto',
          userId: 'system',
        }).catch(err => Sentry.captureException(err, { tags: { component: 'blog-actions', action: 'social-publish' } }))
      }
    } else if (newStatus === 'archived') {
      deactivateSourceLinks(supabase, postId, 'blog').catch(err => Sentry.captureException(err, { tags: { component: 'blog-actions', action: 'deactivate-links' } }))
    }
  })

  await afterWrite('hub', postId, () => revalidateBlogHub(siteId))
  await afterWrite('pipeline-sync', postId, () => {
    syncPipelineOnPostStatusChange(postId, newStatus, current.status as string).catch(err => Sentry.captureException(err, { tags: { component: 'blog-actions', action: 'pipeline-sync' } }))
  })
  return { ok: true, shortUrl }
}

export async function deleteHubPost(
  postId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { siteId } = await getSiteContext()
  await requireEditScope(siteId)

  const supabase = getSupabaseServiceClient()

  const { data: post, error: fetchError } = await supabase
    .from('blog_posts')
    .select('id, status, site_id, blog_translations(locale, slug)')
    .eq('id', postId)
    .eq('site_id', siteId)
    .single()

  if (fetchError || !post) return { ok: false, error: 'not_found' }

  const deletableStatuses = ['idea', 'draft', 'archived']
  if (!deletableStatuses.includes(post.status as string)) {
    return { ok: false, error: 'post_not_deletable' }
  }

  // CAS: only delete if status is still deletable
  const { data: deleted, error: deleteError } = await supabase
    .from('blog_posts')
    .delete()
    .eq('id', postId)
    .eq('site_id', siteId)
    .in('status', deletableStatuses)
    .select('id')

  if (deleteError) return { ok: false, error: deleteError.message }
  if (!deleted || deleted.length === 0) return { ok: false, error: 'conflict' }

  const translations = (post as { id: string; status: string; site_id: string; blog_translations: Array<{ locale: string; slug: string }> }).blog_translations ?? []
  for (const tx of translations) {
    revalidateBlogPostSeo(siteId, postId, tx.locale, tx.slug)
  }
  deactivateSourceLinks(supabase, postId, 'blog').catch(() => {})

  revalidateBlogHub(siteId)
  return { ok: true }
}

export async function reassignTag(
  postId: string,
  tagId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { siteId } = await getSiteContext()
  await requireEditScope(siteId)

  const supabase = getSupabaseServiceClient()

  if (tagId) {
    const { data: tag } = await supabase
      .from('blog_tags')
      .select('id')
      .eq('id', tagId)
      .eq('site_id', siteId)
      .maybeSingle()
    if (!tag) return { ok: false, error: 'tag_not_found' }
  }

  const { data: written, error } = await supabase
    .from('blog_posts')
    .update({ tag_id: tagId })
    .eq('id', postId)
    .eq('site_id', siteId)
    .select('id')

  if (error) return { ok: false, error: error.message }
  if (!written?.length) return { ok: false, error: 'not_found' }

  revalidateBlogHub(siteId)
  return { ok: true }
}

export async function addLocale(
  postId: string,
  locale: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { siteId } = await getSiteContext()
  await requireEditScope(siteId)

  const supabase = getSupabaseServiceClient()
  locale = toDbLocale(locale)

  // Verify post belongs to this site
  const { data: postCheck } = await supabase
    .from('blog_posts')
    .select('id')
    .eq('id', postId)
    .eq('site_id', siteId)
    .maybeSingle()
  if (!postCheck) return { ok: false, error: 'not_found' }

  // Fetch existing primary translation for title fallback
  const { data: existing } = await supabase
    .from('blog_translations')
    .select('title')
    .eq('post_id', postId)
    .limit(1)
    .maybeSingle()

  const baseTitle = (existing?.title as string | null) ?? 'Untitled'
  const baseSlug = generateTagSlug(baseTitle)

  const { data: slugConflict } = await supabase
    .from('blog_translations')
    .select('id, blog_posts!inner(site_id)')
    .eq('blog_posts.site_id', siteId)
    .eq('locale', locale)
    .eq('slug', baseSlug)
    .maybeSingle()

  const slug = slugConflict ? `${baseSlug}-${Date.now()}` : baseSlug

  const ensured = await ensureTranslation(supabase, postId, locale, { title: baseTitle, slug, content_mdx: '' })
  if (!ensured.ok) return { ok: false, error: ensured.error === 'db_error' ? ensured.message : ensured.error }
  if (!ensured.created) return { ok: false, error: 'locale_exists' }

  revalidateBlogHub(siteId)
  return { ok: true }
}

export async function changeTranslationLocale(
  postId: string,
  fromLocale: string,
  toLocale: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { siteId } = await getSiteContext()
  await requireEditScope(siteId)

  const supabase = getSupabaseServiceClient()

  // Verify post belongs to this site
  const { data: postCheck } = await supabase
    .from('blog_posts')
    .select('id')
    .eq('id', postId)
    .eq('site_id', siteId)
    .maybeSingle()
  if (!postCheck) return { ok: false, error: 'not_found' }

  const { data: existing } = await supabase
    .from('blog_translations')
    .select('id')
    .eq('post_id', postId)
    .eq('locale', toLocale)
    .maybeSingle()

  if (existing) return { ok: false, error: 'locale_exists' }

  const { data: moved, error: txError } = await supabase
    .from('blog_translations')
    .update({ locale: toLocale })
    .eq('post_id', postId)
    .eq('locale', fromLocale)
    .select('id')

  if (txError) return { ok: false, error: txError.message }
  if (!moved?.length) return { ok: false, error: 'not_found' }

  const { data: post } = await supabase
    .from('blog_posts')
    .select('locale')
    .eq('id', postId)
    .eq('site_id', siteId)
    .single()

  if (post && post.locale === fromLocale) {
    const { data: changed, error: postError } = await supabase
      .from('blog_posts')
      .update({ locale: toLocale })
      .eq('id', postId)
      .eq('site_id', siteId)
      .select('id')
    if (postError) return { ok: false, error: postError.message }
    if (!changed?.length) return { ok: false, error: 'not_found' }
  }

  revalidateBlogHub(siteId)
  return { ok: true }
}

export async function removeTranslationLocale(
  postId: string,
  locale: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { siteId } = await getSiteContext()
  await requireEditScope(siteId)

  const supabase = getSupabaseServiceClient()
  locale = toDbLocale(locale)

  // Verify post belongs to this site
  const { data: postCheck } = await supabase
    .from('blog_posts')
    .select('id')
    .eq('id', postId)
    .eq('site_id', siteId)
    .maybeSingle()
  if (!postCheck) return { ok: false, error: 'not_found' }

  const { data: translations, error: readError } = await supabase
    .from('blog_translations')
    .select('locale, slug')
    .eq('post_id', postId)
  if (readError) return { ok: false, error: readError.message }

  // Antes do último idioma: o que nunca foi salvo não tem linha a proteger.
  if (!translations?.some(t => t.locale === locale)) return { ok: false, error: 'locale_not_found' }
  if (translations.length <= 1) {
    return { ok: false, error: 'last_locale' }
  }

  const { error } = await supabase
    .from('blog_translations')
    .delete()
    .eq('post_id', postId)
    .eq('locale', locale)

  if (error) return { ok: false, error: error.message }

  // A linha já saiu: limpa o cache público do idioma removido e dos que ficam.
  for (const tx of translations) {
    await afterWrite('revalidate', postId, () => revalidateBlogPostSeo(siteId, postId, tx.locale as string, tx.slug as string))
  }

  const { data: post } = await supabase
    .from('blog_posts')
    .select('locale')
    .eq('id', postId)
    .eq('site_id', siteId)
    .single()

  if (post && post.locale === locale) {
    const remaining = translations.filter(t => t.locale !== locale)
    if (remaining[0]) {
      const { data: changed, error: postError } = await supabase
        .from('blog_posts')
        .update({ locale: remaining[0].locale as string })
        .eq('id', postId)
        .eq('site_id', siteId)
        .select('id')
      if (postError) return { ok: false, error: postError.message }
      if (!changed?.length) return { ok: false, error: 'not_found' }
    }
  }

  await afterWrite('hub', postId, () => revalidateBlogHub(siteId))
  return { ok: true }
}

export async function duplicatePost(
  postId: string,
): Promise<{ ok: true; newPostId: string } | { ok: false; error: string }> {
  const { siteId } = await getSiteContext()
  await requireEditScope(siteId)

  const userClient = await getUserClient()
  const { data: { user } } = await userClient.auth.getUser()

  const supabase = getSupabaseServiceClient()

  const { data: source, error: fetchError } = await supabase
    .from('blog_posts')
    .select('id, site_id, locale, author_id, tag_id, blog_translations(locale, title, slug, excerpt, content_mdx, meta_title, meta_description, og_image_url, cover_image_url)')
    .eq('id', postId)
    .eq('site_id', siteId)
    .single()

  if (fetchError || !source) return { ok: false, error: 'not_found' }

  const { data: newPost, error: postError } = await supabase
    .from('blog_posts')
    .insert({
      site_id: source.site_id,
      locale: source.locale,
      status: 'idea',
      tag_id: source.tag_id,
      author_id: source.author_id,
      owner_user_id: user?.id ?? null,
    })
    .select('id')
    .single()

  if (postError) return { ok: false, error: postError.message }

  const translations = (source as { id: string; site_id: string; locale: string; author_id: string | null; tag_id: string | null; blog_translations: Array<{ locale: string; title: string; slug: string; excerpt: string | null; content_mdx: string; meta_title: string | null; meta_description: string | null; og_image_url: string | null; cover_image_url: string | null }> }).blog_translations ?? []

  const txInserts = translations.map((tx) => ({
    post_id: newPost.id as string,
    locale: tx.locale,
    title: `${tx.title} (copy)`,
    slug: `${tx.slug}-copy-${Date.now()}`,
    excerpt: tx.excerpt,
    content_mdx: tx.content_mdx,
    meta_title: tx.meta_title,
    meta_description: tx.meta_description,
    og_image_url: tx.og_image_url,
    cover_image_url: tx.cover_image_url,
  }))

  const { error: txError } = await supabase
    .from('blog_translations')
    .insert(txInserts)

  if (txError) {
    await supabase.from('blog_posts').delete().eq('id', newPost.id)
    return { ok: false, error: txError.message }
  }

  revalidateBlogHub(siteId)
  return { ok: true, newPostId: newPost.id as string }
}

// ─── Pipeline Search & Create ─────────────────────────────────────────────────

export interface PipelineSearchResult {
  id: string
  code: string
  title: string
  format: string
  stage: string
  language: string
  priority: number
  hook: string | null
  blog_post_id: string | null
  linked_post_title: string | null
}

export async function searchPipelineItems(
  siteId: string,
  query: string,
): Promise<PipelineSearchResult[]> {
  const ctx = await getSiteContext()
  siteId = ctx.siteId
  await requireEditScope(siteId)
  const svc = getSupabaseServiceClient()
  const escaped = query.replace(/[%_\\]/g, '\\$&')
  if (!escaped.trim()) return []
  const pattern = `%${escaped}%`

  const { data } = await svc
    .from('content_pipeline')
    .select('id, code, title_pt, title_en, format, stage, language, priority, hook, blog_post_id')
    .eq('site_id', siteId)
    .eq('is_archived', false)
    .or(`title_pt.ilike.${pattern},title_en.ilike.${pattern},code.ilike.${pattern}`)
    .limit(10)

  if (!data || data.length === 0) return []

  const linkedPostIds = data
    .filter((item: { blog_post_id: string | null }) => item.blog_post_id)
    .map((item: { blog_post_id: string }) => item.blog_post_id)

  let titleMap = new Map<string, string>()
  if (linkedPostIds.length > 0) {
    const { data: translations } = await svc
      .from('blog_translations')
      .select('post_id, title')
      .in('post_id', linkedPostIds)
      .limit(linkedPostIds.length)

    if (translations) {
      titleMap = new Map(
        translations.map((t: { post_id: string; title: string }) => [t.post_id, t.title]),
      )
    }
  }

  return data.map(
    (item: {
      id: string
      code: string
      title_pt: string | null
      title_en: string | null
      format: string
      stage: string
      language: string
      priority: number
      hook: string | null
      blog_post_id: string | null
    }) => ({
      id: item.id,
      code: item.code,
      title: item.title_pt || item.title_en || 'Untitled',
      format: item.format,
      stage: item.stage,
      language: item.language,
      priority: item.priority,
      hook: item.hook,
      blog_post_id: item.blog_post_id,
      linked_post_title: item.blog_post_id ? (titleMap.get(item.blog_post_id) ?? null) : null,
    }),
  )
}

export async function createPostFromPipeline(
  siteId: string,
  pipelineItemId: string,
  locale: string,
  scheduledFor?: string,
): Promise<{ ok: true; postId: string; notScheduled?: true } | { ok: false; error: string }> {
  const ctx = await getSiteContext()
  siteId = ctx.siteId
  await requireEditScope(siteId)
  const svc = getSupabaseServiceClient()
  const userClient = await getUserClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user) return { ok: false, error: 'unauthenticated' }

  const { data: item, error: itemErr } = await svc
    .from('content_pipeline')
    .select('id, code, title_pt, title_en, hook, language, blog_post_id, sections, category, cover_image_url')
    .eq('id', pipelineItemId)
    .eq('site_id', siteId)
    .eq('is_archived', false)
    .single()

  if (itemErr || !item) return { ok: false, error: 'Pipeline item not found' }
  // Data pedida e não aplicada: a tela precisa avisar em vez de dar o sucesso normal.
  const existing = (postId: string) =>
    ({ ok: true as const, postId, ...(scheduledFor ? { notScheduled: true as const } : {}) })
  if (item.blog_post_id) return existing(item.blog_post_id as string)

  const isPt = locale === 'pt-BR'
  const title = (isPt ? item.title_pt : item.title_en) ?? item.title_pt ?? item.title_en ?? 'Untitled'
  const excerpt = item.hook ?? undefined

  let contentPatch: BlogContentPatch | null = null
  try {
    const itemSections = item.sections as Record<string, unknown> | null
    const normalizedLocale = locale === 'pt-BR' ? 'pt-br' : locale
    const patch = await prepareBlogTranslationPatch(itemSections, normalizedLocale)
    if (patch) contentPatch = patch
  } catch {
    // Best-effort
  }

  const result = await createPost({
    title,
    locale,
    status: 'idea',
  })
  if (!result.ok) return result

  // Conteúdo que não gravou: desfaz o post recém-criado em vez de entregá-lo vazio.
  const discard = async (error: string) => {
    const { error: deleteError } = await svc.from('blog_posts').delete().eq('id', result.postId)
    if (deleteError) Sentry.captureException(deleteError, { tags: { component: 'blog-actions', action: 'pipeline-discard' } })
    return { ok: false as const, error }
  }

  if (excerpt || contentPatch) {
    const { data: written, error } = await svc
      .from('blog_translations')
      .update({
        ...(excerpt ? { excerpt } : {}),
        ...(contentPatch ?? {}),
      })
      .eq('post_id', result.postId)
      .eq('locale', locale)
      .select('id')
    if (error || !written?.length) return discard(error?.message ?? 'content_not_saved')
  }

  // Transfer category + cover image to blog post
  if (item.category || item.cover_image_url) {
    const { data: written, error } = await svc.from('blog_posts').update({
      ...(item.category ? { category: item.category } : {}),
      ...(item.cover_image_url ? { cover_image_url: item.cover_image_url } : {}),
    }).eq('id', result.postId).select('id')
    if (error || !written?.length) return discard(error?.message ?? 'content_not_saved')
  }

  const { linkPostToItem } = await import('@/lib/pipeline/blog-link')
  const linkResult = await linkPostToItem(pipelineItemId, result.postId, siteId, user.id)
  if (!linkResult.ok) {
    console.error('[createPostFromPipeline] link failed:', linkResult.error)
    // Sem vínculo o post fica solto: apaga só o desta chamada, e só se ninguém mexeu nele.
    // DUPLICATE é o contrário: outro item já usa este post, então ele fica.
    if (linkResult.code !== 'DUPLICATE') {
      const { data: removed, error: removeError } = await svc
        .from('blog_posts')
        .delete()
        .eq('id', result.postId)
        .eq('status', 'idea')
        .is('published_at', null)
        .select('id')
      if (removeError || !removed?.length) {
        Sentry.captureException(removeError ?? new Error('unlinked post not removed'), {
          tags: { component: 'blog-actions', action: 'pipeline-unlinked-discard' },
        })
      }
    }
    revalidateBlogHub(siteId)

    if (linkResult.code === 'ALREADY_LINKED') {
      const { data: winner } = await svc
        .from('content_pipeline')
        .select('blog_post_id')
        .eq('id', pipelineItemId)
        .eq('site_id', siteId)
        .single()
      if (winner?.blog_post_id) return existing(winner.blog_post_id as string)
    }
    return { ok: false, error: linkResult.error }
  }

  if (scheduledFor && result.ok) {
    const moveResult = await movePost(result.postId, 'scheduled', scheduledFor)
    if (!moveResult.ok) {
      console.error('[createPostFromPipeline] schedule failed:', moveResult)
      return { ok: true, postId: result.postId, notScheduled: true }
    }
  }

  return { ok: true, postId: result.postId }
}

// ─── Cadence Management ───────────────────────────────────────────────────────

export async function updateBlogCadence(
  locale: string,
  patch: {
    cadence_days?: number
    preferred_send_time?: string
    cadence_paused?: boolean
    cadence_start_date?: string | null
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { siteId } = await getSiteContext()
  await requireEditScope(siteId)

  if (patch.cadence_days !== undefined) {
    if (!Number.isInteger(patch.cadence_days) || patch.cadence_days < 1 || patch.cadence_days > 365) {
      return { ok: false, error: 'cadence_days_out_of_range' }
    }
  }

  if (patch.preferred_send_time !== undefined) {
    const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/
    if (!timeRe.test(patch.preferred_send_time)) {
      return { ok: false, error: 'invalid_time_format' }
    }
  }

  const supabase = getSupabaseServiceClient()

  const upsertData: Record<string, unknown> = {
    site_id: siteId,
    locale,
    ...patch,
  }

  const { error } = await supabase
    .from('blog_cadence')
    .upsert(upsertData, { onConflict: 'site_id,locale' })

  if (error) return { ok: false, error: error.message }

  revalidateBlogHub(siteId)
  revalidatePath('/cms/blog')
  return { ok: true }
}
