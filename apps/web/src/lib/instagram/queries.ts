import { unstable_cache } from 'next/cache'
import * as Sentry from '@sentry/nextjs'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { resolveSlots } from './slots'
import type { InstagramAccountPublic, InstagramPostRow, InstagramFeedSlotRow, ResolvedSlot } from './types'

export async function getInstagramFeedData(
  siteId: string,
  locale: string,
  count?: number,
): Promise<{ account: InstagramAccountPublic | null; slots: ResolvedSlot[] }> {
  const supabase = getSupabaseServiceClient()
  const dbLocale = locale.startsWith('pt') ? 'pt' : locale.startsWith('en') ? 'en' : locale

  const { data: account, error: accountError } = await supabase
    .from('instagram_accounts_public')
    .select('*')
    .eq('site_id', siteId)
    .in('locale', [dbLocale, 'all'])
    .order('locale', { ascending: true })
    .limit(1)
    .maybeSingle()

  // Erro lança: o unstable_cache não guarda rejeição (H5, revisão I1).
  if (accountError) throw new Error(`instagram_accounts_public: ${accountError.message}`)
  if (!account) return { account: null, slots: [] }

  const effectiveCount = count ?? (account as InstagramAccountPublic).display_slots

  const [postsRes, slotsRes] = await Promise.all([
    supabase
      .from('instagram_posts')
      .select('*')
      .eq('account_id', account.id)
      .order('ig_timestamp', { ascending: false })
      .limit(50),
    supabase
      .from('instagram_feed_slots')
      .select('*')
      .eq('account_id', account.id)
      .order('position'),
  ])

  if (postsRes.error) throw new Error(`instagram_posts: ${postsRes.error.message}`)
  if (slotsRes.error) throw new Error(`instagram_feed_slots: ${slotsRes.error.message}`)
  const posts = (postsRes.data ?? []) as InstagramPostRow[]
  const feedSlots = (slotsRes.data ?? []) as InstagramFeedSlotRow[]
  const resolved = resolveSlots(feedSlots, posts, effectiveCount)

  return {
    account: account as InstagramAccountPublic,
    slots: resolved,
  }
}

/**
 * Versão da home (H5): mesma forma de `getInstagramFeedData`, mas no data
 * cache. Tag `instagram-feed` já é purgada pelo cron instagram-sync, OAuth,
 * exclusão e CMS; 1 h é só rede de segurança. Os dados são JSON puro.
 */
const getInstagramFeedDataCore = unstable_cache(
  async (siteId: string, locale: string, count?: number) =>
    getInstagramFeedData(siteId, locale, count),
  ['home-instagram-feed-data'],
  { revalidate: 3600, tags: ['instagram-feed'] },
)

/** Erro de consulta não é cacheado (lança dentro do cache): aqui vira Sentry + vazio só nesta chamada. */
export async function getInstagramFeedDataCached(
  siteId: string,
  locale: string,
  count?: number,
): Promise<{ account: InstagramAccountPublic | null; slots: ResolvedSlot[] }> {
  try {
    return await getInstagramFeedDataCore(siteId, locale, count)
  } catch (err) {
    Sentry.captureException(err, { tags: { component: 'home-instagram-feed' } })
    return { account: null, slots: [] }
  }
}
