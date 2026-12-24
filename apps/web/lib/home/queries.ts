import type { HomeChannel, HomeNewsletter, HomePost, HomeTag, HomeVideo } from './types'
import { getSupabaseServiceClient } from '../supabase/service'
import { getSiteContext } from '../cms/site-context'
import { COLD_START_THRESHOLD } from '../tracking/config'
import { resolveScheduleLabel } from '@/lib/youtube/schedule-label'
import type { SyncScheduleEntry } from '@/lib/youtube/types'
import { showcaseChannels, showcaseChannelId, type ChannelOrderRow } from '@/lib/youtube/showcase'
import { unstable_cache } from 'next/cache'
import { guardReader, ReaderError } from './reader-guard'
import * as Sentry from '@sentry/nextjs'

function mapRowToHomePost(row: Record<string, unknown>): HomePost {
  const post = row['blog_posts'] as Record<string, unknown>
  const tag = post['blog_tags'] as Record<string, unknown> | null
  return {
    id: post['id'] as string,
    slug: row['slug'] as string,
    locale: row['locale'] as string,
    title: row['title'] as string,
    excerpt: row['excerpt'] as string | null,
    publishedAt: post['published_at'] as string,
    category: post['category'] as string | null,
    readingTimeMin: row['reading_time_min'] as number,
    coverImageUrl: (row['cover_image_url'] as string | null) ?? (post['cover_image_url'] as string | null),
    isFeatured: post['is_featured'] as boolean,
    tagName: (tag?.['name'] as string) ?? null,
    tagBadge: (tag?.['badge'] as string) ?? null,
    tagColor: (tag?.['color'] as string) ?? null,
    tagColorDark: (tag?.['color_dark'] as string | null) ?? null,
  }
}

// ── Blog / newsletter home queries (cached) ──
//
// A home dispara 13 queries Postgres por visita. As de blog/newsletter são
// idênticas para todo visitante — não dependem de sessão, cookie, consentimento
// nem A/B; variam só por `locale` (header posto pelo middleware) e `siteId` —
// então vivem no data cache. O `unstable_cache` inclui os argumentos na chave,
// além do keyPart explícito.
//
// FRESCOR: cada função carrega as tags que TODA mutação capaz de mudar o que a
// home exibe dispara com `{ expire: 0 }` (purga imediata, paridade Next 15 —
// ver test/lib/cache/revalidate-tag-parity.test.ts). `revalidate: HOME_TTL` é
// rede de segurança, não o mecanismo principal.
//
//   home-posts + blog-hub → publish/unpublish/archive/delete/edit de post
//       (cms/blog/actions.ts, cms/blog/[id]/edit/actions.ts via revalidateBlogHub,
//        bulk* em cms/blog/actions.ts, cron publish-scheduled)
//   home-tags  + blog-hub → CRUD de blog_tags (cms/blog/tag-actions.ts)
//   most-read             → cron aggregate-content-metrics (view_count)
//   newsletter-hub        → CRUD de newsletter_types (cms/newsletters/actions.ts)
// ORDEM: `order=blog_posts(published_at)` ordena as traduções. Com `referencedTable` o
// PostgREST ordena só o embutido e o `limit` corta uma lista sem ordem definida.
// `post_id` desempata instantes iguais (o cron publish-scheduled grava o mesmo `published_at` em lote).
const HOME_TTL = 300
const HOME_POST_TAGS = ['home-posts', 'blog-hub']
const HOME_TAG_TAGS = ['home-tags', 'blog-hub']

const getFeaturedPostCore = unstable_cache(
  async (siteId: string, locale: string): Promise<HomePost | null> => {
    const db = getSupabaseServiceClient()
    const now = new Date().toISOString()

    const selectCols = `
      slug, locale, title, excerpt, reading_time_min, cover_image_url,
      blog_posts!inner(id, published_at, category, is_featured, status, cover_image_url,
        blog_tags(name, badge, color, color_dark)
      )
    `

    const { data: featured, error: featuredError } = await db
      .from('blog_translations')
      .select(selectCols)
      .eq('locale', locale)
      .eq('blog_posts.site_id', siteId)
      .eq('blog_posts.status', 'published')
      .eq('blog_posts.is_featured', true)
      .lte('blog_posts.published_at', now)
      .order('blog_posts(published_at)', { ascending: false })
      .order('post_id', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (featuredError) throw new ReaderError(featuredError.message, featuredError.code)

    const row = featured ?? await (async () => {
      const { data, error } = await db
        .from('blog_translations')
        .select(selectCols)
        .eq('locale', locale)
        .eq('blog_posts.site_id', siteId)
        .eq('blog_posts.status', 'published')
        .lte('blog_posts.published_at', now)
        .order('blog_posts(published_at)', { ascending: false })
        .order('post_id', { ascending: false })
        .limit(1)
      if (error) throw new ReaderError(error.message, error.code)
      return data?.[0] ?? null
    })()

    if (!row) return null
    return mapRowToHomePost(row)
  },
  ['home-featured-post-v3'],
  { revalidate: HOME_TTL, tags: HOME_POST_TAGS },
)

export const getFeaturedPost = (siteId: string, locale: string): Promise<HomePost | null> =>
  guardReader('home: getFeaturedPost', () => getFeaturedPostCore(siteId, locale), null)

/**
 * Corpo cru de `getLatestPosts`. Existe separado porque `getMostReadPosts` o
 * consome no fallback de cold start — chamar a versão cacheada de dentro de
 * outro `unstable_cache` aninharia dois caches com TTLs independentes.
 */
async function fetchLatestPosts(siteId: string, locale: string, limit: number): Promise<HomePost[]> {
  const db = getSupabaseServiceClient()
  const now = new Date().toISOString()

  const { data, error } = await db
    .from('blog_translations')
    .select(`
      slug, locale, title, excerpt, reading_time_min, cover_image_url,
      blog_posts!inner(id, published_at, category, is_featured, status, cover_image_url,
        blog_tags(name, badge, color, color_dark)
      )
    `)
    .eq('locale', locale)
    .eq('blog_posts.site_id', siteId)
    .eq('blog_posts.status', 'published')
    .lte('blog_posts.published_at', now)
    .order('blog_posts(published_at)', { ascending: false })
    .order('post_id', { ascending: false })
    .limit(limit)

  if (error) throw new ReaderError(error.message, error.code)
  return (data ?? []).map(mapRowToHomePost)
}

const getLatestPostsCore = unstable_cache(
  (siteId: string, locale: string, limit = 8): Promise<HomePost[]> => fetchLatestPosts(siteId, locale, limit),
  ['home-latest-posts-v3'],
  { revalidate: HOME_TTL, tags: HOME_POST_TAGS },
)

export const getLatestPosts = (siteId: string, locale: string, limit = 8): Promise<HomePost[]> =>
  guardReader('home: getLatestPosts', () => getLatestPostsCore(siteId, locale, limit), [])

const getNewslettersForLocaleCore = unstable_cache(
  async (locale: string): Promise<HomeNewsletter[]> => {
    const db = getSupabaseServiceClient()
    const { data, error } = await db
      .from('newsletter_types')
      .select('id, slug, locale, name, tagline, cadence_label, color')
      .eq('locale', locale)
      .eq('active', true)
      .order('sort_order')

    if (error) throw new Error(`newsletter_types: ${error.message}`)
    return (data ?? []).map((row) => {
      const { cadence_label, ...rest } = row as typeof row & { cadence_label: string | null }
      return { ...rest, cadence: cadence_label ?? null } as HomeNewsletter
    })
  },
  ['home-newsletter-types'],
  { revalidate: HOME_TTL, tags: ['newsletter-hub'] },
)

/** Erro lança dentro do cache (não guarda []); aqui vira Sentry + vazio só nesta chamada. */
export async function getNewslettersForLocale(locale: string): Promise<HomeNewsletter[]> {
  try {
    return await getNewslettersForLocaleCore(locale)
  } catch (err) {
    Sentry.captureException(err, { tags: { component: 'home-newsletter-types' } })
    return []
  }
}

async function fetchTopTags(siteId: string, _locale: string, limit = 4): Promise<HomeTag[]> {
  const db = getSupabaseServiceClient()

  const { data, error } = await db
    .from('blog_tags')
    .select('id, name, slug, color, color_dark, sort_order')
    .eq('site_id', siteId)
    .order('sort_order')
    .limit(limit)

  if (error) throw new Error(`blog_tags: ${error.message}`)
  if (!data) return []

  const tagIds = data.map(t => t.id)
  const now = new Date().toISOString()

  const { data: counts } = await db
    .from('blog_posts')
    .select('tag_id')
    .in('tag_id', tagIds)
    .eq('status', 'published')
    .lte('published_at', now)

  const countMap = new Map<string, number>()
  for (const row of counts ?? []) {
    const tid = (row as Record<string, unknown>)['tag_id'] as string
    countMap.set(tid, (countMap.get(tid) ?? 0) + 1)
  }

  return data
    .map(t => ({
      id: t.id as string,
      name: t.name as string,
      slug: t.slug as string,
      color: t.color as string,
      colorDark: t.color_dark as string | null,
      postCount: countMap.get(t.id as string) ?? 0,
    }))
    .filter(t => t.postCount > 0)
}

async function fetchPostsByTag(locale: string, tagId: string, limit = 2): Promise<HomePost[]> {
  const db = getSupabaseServiceClient()
  const now = new Date().toISOString()

  const { data, error } = await db
    .from('blog_translations')
    .select(`
      slug, locale, title, excerpt, reading_time_min, cover_image_url,
      blog_posts!inner(id, published_at, category, is_featured, status, tag_id, cover_image_url,
        blog_tags(name, badge, color, color_dark)
      )
    `)
    .eq('locale', locale)
    .eq('blog_posts.status', 'published')
    .eq('blog_posts.tag_id', tagId)
    .lte('blog_posts.published_at', now)
    .order('blog_posts(published_at)', { ascending: false })
    .order('post_id', { ascending: false })
    .limit(limit)

  if (error) throw new Error(`blog_translations: ${error.message}`)
  return (data ?? []).map(mapRowToHomePost)
}

/**
 * Tags do topo + posts de cada uma numa só entrada de cache (H5). Antes a home
 * chamava `getPostsByTag` depois do `Promise.all` (cascata). Aqui os posts das
 * tags vão em paralelo e, com o cache quente, é uma leitura só. Chama as
 * versões sem cache para não aninhar dois `unstable_cache`; devolve só grupos
 * com post.
 */
const getTagGroupsCore = unstable_cache(
  async (
    siteId: string,
    locale: string,
    tagLimit = 4,
    perTag = 2,
  ): Promise<Array<{ tag: HomeTag; posts: HomePost[] }>> => {
    const tags = await fetchTopTags(siteId, locale, tagLimit)
    const groups = await Promise.all(
      tags.map(async (tag) => ({ tag, posts: await fetchPostsByTag(locale, tag.id, perTag) })),
    )
    return groups.filter((g) => g.posts.length > 0)
  },
  ['home-tag-groups-v2'],
  { revalidate: HOME_TTL, tags: [...HOME_POST_TAGS, ...HOME_TAG_TAGS] },
)

/** Erro de consulta lança dentro do cache (não é guardado); aqui vira Sentry + vazio só nesta chamada. */
export async function getTagGroups(
  siteId: string,
  locale: string,
  tagLimit = 4,
  perTag = 2,
): Promise<Array<{ tag: HomeTag; posts: HomePost[] }>> {
  try {
    return await getTagGroupsCore(siteId, locale, tagLimit, perTag)
  } catch (err) {
    Sentry.captureException(err, { tags: { component: 'home-tag-groups' } })
    return []
  }
}

export const getMostReadPosts = unstable_cache(
  async (siteId: string, locale: string, limit = 5): Promise<HomePost[]> => {
    const db = getSupabaseServiceClient()
    const now = new Date().toISOString()

    // Check if we have enough real data (cold start check)
    const { data: maxRow } = await db
      .from('blog_posts')
      .select('view_count')
      .eq('site_id', siteId)
      .eq('status', 'published')
      .lte('published_at', now)
      .order('view_count', { ascending: false })
      .limit(1)
      .single()

    const maxViews = (maxRow?.view_count as number) ?? 0

    // Cold start fallback: pseudo-random if not enough views
    if (maxViews < COLD_START_THRESHOLD) {
      const posts = await fetchLatestPosts(siteId, locale, 20)
      if (posts.length === 0) return []
      const dayOfYear = Math.floor(
        (Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000
      )
      const seeded = posts.map((p, i) => ({
        post: p,
        score: ((i + 1) * 37 + dayOfYear * 13) % 97,
      }))
      seeded.sort((a, b) => b.score - a.score)
      return seeded.slice(0, limit).map(s => s.post)
    }

    // Real ranking by view_count
    const { data, error } = await db
      .from('blog_translations')
      .select(`
        slug, locale, title, excerpt, reading_time_min, cover_image_url,
        blog_posts!inner(id, published_at, category, is_featured, status, view_count, cover_image_url,
          blog_tags(name, badge, color, color_dark)
        )
      `)
      .eq('locale', locale)
      .eq('blog_posts.site_id', siteId)
      .eq('blog_posts.status', 'published')
      .lte('blog_posts.published_at', now)
      .order('blog_posts(view_count)', { ascending: false })
      .order('post_id', { ascending: false })
      .limit(limit)

    if (error) throw error
    return (data ?? []).map(mapRowToHomePost)
  },
  ['home-most-read-v3'],
  // `most-read`: o cron aggregate-content-metrics recalcula view_count e purga.
  { revalidate: HOME_TTL, tags: [...HOME_POST_TAGS, 'most-read'] },
)

export const getPostCount = unstable_cache(
  async (locale: string): Promise<number> => {
    const db = getSupabaseServiceClient()
    const now = new Date().toISOString()

    const { count, error } = await db
      .from('blog_translations')
      .select('slug, blog_posts!inner(id)', { count: 'exact', head: true })
      .eq('locale', locale)
      .eq('blog_posts.status', 'published')
      .lte('blog_posts.published_at', now)

    if (error) return 0
    return count ?? 0
  },
  ['home-post-count'],
  { revalidate: HOME_TTL, tags: HOME_POST_TAGS },
)

/**
 * Cacheado com TTL curto (H5, 26/11/2026). Os fluxos que mudam o total
 * (double opt-in, unsubscribe, webhook SES, cron de welcome, CMS de subscribers)
 * ainda não disparam a tag `subscriber-count`; até isso existir, o número pode
 * ficar até HOME_TTL (5 min) atrasado: atraso declarado, em troca de tirar a
 * única consulta Postgres por visita. `siteId` é argumento (e entra na chave)
 * porque `getSiteContext()` lê headers e não pode rodar dentro do cache.
 */
const getSubscriberCountCore = unstable_cache(
  async (siteId: string): Promise<number> => {
    const db = getSupabaseServiceClient()

    const { count, error } = await db
      .from('newsletter_subscriptions')
      .select('id', { count: 'exact', head: true })
      .eq('site_id', siteId)
      .eq('status', 'confirmed')

    if (error) throw new Error(`newsletter_subscriptions: ${error.message}`)
    return count ?? 0
  },
  ['home-subscriber-count'],
  { revalidate: HOME_TTL, tags: ['subscriber-count'] },
)

/** Erro lança dentro do cache (não guarda 0); aqui vira Sentry + 0 só nesta chamada. */
export async function getSubscriberCount(siteId: string): Promise<number> {
  try {
    return await getSubscriberCountCore(siteId)
  } catch (err) {
    Sentry.captureException(err, { tags: { component: 'home-subscriber-count' } })
    return 0
  }
}

// ── YouTube home queries ──

const DB_LOCALE_MAP: Record<string, 'pt' | 'en'> = { 'pt-BR': 'pt', en: 'en' }
const HOME_LOCALE_MAP: Record<string, 'en' | 'pt-BR'> = { pt: 'pt-BR', en: 'en' }
const LOCALE_FLAG: Record<string, string> = { pt: '🇧🇷', en: '🌎' }

// Vitrine (ver src/lib/youtube/showcase.ts): a home mostra um canal por idioma,
// o marcado no CMS. Os leitores de vídeo filtram por channel_id, nunca
// só por idioma, para não misturar canais.
const getChannelOrderRows = unstable_cache(
  async (siteId: string): Promise<ChannelOrderRow[]> => {
    const db = getSupabaseServiceClient()
    const { data, error } = await db
      .from('youtube_channels')
      .select('id, locale, created_at, showcase')
      .eq('site_id', siteId)
    if (error) throw new ReaderError(error.message, error.code)
    return (data ?? []) as ChannelOrderRow[]
  },
  ['channel-order'],
  { revalidate: 3600, tags: ['youtube'] },
)

const getHomeChannelsCore = unstable_cache(
  async (siteId: string): Promise<HomeChannel[]> => {
    const db = getSupabaseServiceClient()
    const { data, error } = await db
      .from('youtube_channels')
      .select('id, locale, created_at, showcase, handle, name, subscriber_count, thumbnail_url, schedule_label, sync_schedules')
      .eq('site_id', siteId)

    if (error) throw new ReaderError(error.message, error.code)
    return showcaseChannels(data ?? []).map((c) => {
      const homeLocale = HOME_LOCALE_MAP[c.locale as string] ?? 'en'
      return {
        id: c.id as string,
        locale: homeLocale,
        handle: c.handle as string,
        url: `https://www.youtube.com/${c.handle as string}`,
        flag: LOCALE_FLAG[c.locale as string] ?? '🌎',
        name: c.name as string,
        subscriberCount: (c.subscriber_count as number) ?? 0,
        thumbnailUrl: (c.thumbnail_url as string) ?? null,
        scheduleLabel: resolveScheduleLabel(
          c.schedule_label as string | null,
          c.sync_schedules as SyncScheduleEntry[] | null,
          homeLocale,
        ),
      }
    })
  },
  ['home-channels'],
  { revalidate: 3600, tags: ['youtube'] },
)

export const getHomeChannels = (siteId: string): Promise<HomeChannel[]> =>
  guardReader('home: getHomeChannels', () => getHomeChannelsCore(siteId), [])

const getHomeVideosCore = unstable_cache(
  async (siteId: string, locale: string, limit = 3): Promise<HomeVideo[]> => {
    const dbLocale = DB_LOCALE_MAP[locale] ?? locale
    const channelId = showcaseChannelId(await getChannelOrderRows(siteId), dbLocale)
    if (!channelId) return []
    const db = getSupabaseServiceClient()
    const { data, error } = await db
      .from('youtube_videos')
      .select(`
        id, youtube_video_id, title, description, thumbnail_url, duration,
        view_count, published_at, is_hidden, pinned_until,
        youtube_channels!inner(locale, handle),
        youtube_categories!category_id(slug, name_pt, name_en, color)
      `)
      .eq('site_id', siteId)
      .eq('channel_id', channelId)
      .eq('is_hidden', false)
      .eq('privacy_status', 'public')
      .order('published_at', { ascending: false })
      .limit(limit)

    if (error) throw new ReaderError(error.message, error.code)
    if (!data) return []
    return (data as Record<string, unknown>[]).map((row) => {
      const ch = row['youtube_channels'] as { locale: string; handle: string }
      const cat = row['youtube_categories'] as { slug: string; name_pt: string; name_en: string; color: string } | null
      const homeLocale = HOME_LOCALE_MAP[ch.locale] ?? 'en'
      const catName = cat ? (ch.locale === 'pt' ? cat.name_pt : cat.name_en) : null
      return {
        id: row['id'] as string,
        locale: homeLocale,
        title: row['title'] as string,
        description: (row['description'] as string) ?? '',
        thumbnailUrl: (row['thumbnail_url'] as string) ?? null,
        duration: row['duration'] as string,
        viewCount: row['view_count'] as number,
        publishedAt: row['published_at'] as string,
        categoryName: catName,
        categoryColor: cat?.color ?? null,
        youtubeUrl: `https://www.youtube.com/watch?v=${row['youtube_video_id'] as string}`,
        channelHandle: ch.handle,
        youtubeVideoId: row['youtube_video_id'] as string,
        isPinned: !!row['pinned_until'] && new Date(row['pinned_until'] as string) > new Date(),
      }
    })
  },
  ['home-videos'],
  { revalidate: 3600, tags: ['youtube'] },
)

export const getHomeVideos = (siteId: string, locale: string, limit = 3): Promise<HomeVideo[]> =>
  guardReader('home: getHomeVideos', () => getHomeVideosCore(siteId, locale, limit), [])

const getWeeklyPickCore = unstable_cache(
  async (siteId: string, locale: string): Promise<HomeVideo | null> => {
    const dbLocale = DB_LOCALE_MAP[locale] ?? locale
    const channelId = showcaseChannelId(await getChannelOrderRows(siteId), dbLocale)
    if (!channelId) return null
    const db = getSupabaseServiceClient()
    const selectCols = `
      id, youtube_video_id, title, description, thumbnail_url, duration,
      view_count, published_at, pinned_until,
      youtube_channels!inner(locale, handle),
      youtube_categories!category_id(slug, name_pt, name_en, color)
    `

    const { data: pinned, error: pinnedErr } = await db
      .from('youtube_videos')
      .select(selectCols)
      .eq('site_id', siteId)
      .eq('channel_id', channelId)
      .eq('is_hidden', false)
      .eq('privacy_status', 'public')
      .gt('pinned_until', new Date().toISOString())
      .order('pinned_until', { ascending: false })
      .limit(1)

    if (pinnedErr) throw new ReaderError(pinnedErr.message, pinnedErr.code)
    const row = (pinned as Record<string, unknown>[] | null)?.[0]

    const source = row ?? await (async () => {
      const { data, error } = await db
        .from('youtube_videos')
        .select(selectCols)
        .eq('site_id', siteId)
        .eq('channel_id', channelId)
        .eq('is_hidden', false)
        .eq('privacy_status', 'public')
        .order('published_at', { ascending: false })
        .limit(1)
      if (error) throw new ReaderError(error.message, error.code)
      return (data as Record<string, unknown>[] | null)?.[0] ?? null
    })()

    if (!source) return null

    const ch = source['youtube_channels'] as { locale: string; handle: string }
    const cat = source['youtube_categories'] as { slug: string; name_pt: string; name_en: string; color: string } | null
    const homeLocale = HOME_LOCALE_MAP[ch.locale] ?? 'en'
    const catName = cat ? (ch.locale === 'pt' ? cat.name_pt : cat.name_en) : null
    const pinnedUntil = source['pinned_until'] as string | null
    const isPinned = !!pinnedUntil && new Date(pinnedUntil) > new Date()

    return {
      id: source['id'] as string,
      locale: homeLocale,
      title: source['title'] as string,
      description: (source['description'] as string) ?? '',
      thumbnailUrl: (source['thumbnail_url'] as string) ?? null,
      duration: source['duration'] as string,
      viewCount: source['view_count'] as number,
      publishedAt: source['published_at'] as string,
      categoryName: catName,
      categoryColor: cat?.color ?? null,
      youtubeUrl: `https://www.youtube.com/watch?v=${source['youtube_video_id'] as string}`,
      channelHandle: ch.handle,
      youtubeVideoId: source['youtube_video_id'] as string,
      isPinned,
    }
  },
  ['weekly-pick'],
  { revalidate: 3600, tags: ['youtube'] },
)

export const getWeeklyPick = (siteId: string, locale: string): Promise<HomeVideo | null> =>
  guardReader('home: getWeeklyPick', () => getWeeklyPickCore(siteId, locale), null)

const getVideoCountCore = unstable_cache(
  async (siteId: string, locale: string): Promise<number> => {
    const dbLocale = DB_LOCALE_MAP[locale] ?? locale
    const channelId = showcaseChannelId(await getChannelOrderRows(siteId), dbLocale)
    if (!channelId) return 0
    const db = getSupabaseServiceClient()
    const { count, error } = await db
      .from('youtube_videos')
      .select('id, youtube_channels!inner(locale)', { count: 'exact', head: true })
      .eq('site_id', siteId)
      .eq('channel_id', channelId)
      .eq('is_hidden', false)
      .eq('privacy_status', 'public')

    if (error) throw new ReaderError(error.message, error.code)
    return count ?? 0
  },
  ['video-count'],
  { revalidate: 3600, tags: ['youtube'] },
)

export const getVideoCount = (siteId: string, locale: string): Promise<number> =>
  guardReader('home: getVideoCount', () => getVideoCountCore(siteId, locale), 0)
