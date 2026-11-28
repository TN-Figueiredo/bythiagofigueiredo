import { unstable_cache } from 'next/cache'
import { getSupabaseServiceClient } from '../supabase/service'
import { guardReader, ReaderError } from './reader-guard'
import type { HomeNewsletter } from './types'

const HOME_NEWSLETTERS_TTL = 300

/** Núcleo próprio da home: LANÇA em erro (o `unstable_cache` não guarda o vazio). */
const getHomeNewslettersCore = unstable_cache(
  async (siteId: string, locale: string): Promise<HomeNewsletter[]> => {
    const db = getSupabaseServiceClient()
    const { data, error } = await db
      .from('newsletter_types')
      .select('id, slug, locale, name, tagline, cadence_label, color')
      .eq('site_id', siteId)
      .eq('locale', locale)
      .eq('active', true)
      .eq('is_internal', false)
      .order('sort_order')
      .order('id')

    if (error) throw new ReaderError(`newsletter_types: ${error.message}`, error.code)
    return (data ?? []).map((row) => {
      const { cadence_label, ...rest } = row as typeof row & { cadence_label: string | null }
      return { ...rest, cadence: cadence_label ?? null } as HomeNewsletter
    })
  },
  ['home-newsletters-v2'],
  { revalidate: HOME_NEWSLETTERS_TTL, tags: ['newsletter-hub'] },
)

/** `null` = a leitura falhou (Sentry feito); `[]` = nenhum tipo ativo. */
export function getHomeNewsletters(siteId: string, locale: string): Promise<HomeNewsletter[] | null> {
  return guardReader<HomeNewsletter[] | null>(
    'home: getHomeNewsletters',
    () => getHomeNewslettersCore(siteId, locale),
    null,
  )
}

export function pickPrimaryNewsletter(list: HomeNewsletter[]): HomeNewsletter | null {
  return list[0] ?? null
}

export type HomeLetter = { id: string; subject: string; sentAt: string }

/** Núcleo da última carta: LANÇA em erro (o `unstable_cache` não guarda o vazio). */
const getLatestPublicEditionCore = unstable_cache(
  async (siteId: string, newsletterTypeId: string): Promise<HomeLetter | null> => {
    const db = getSupabaseServiceClient()
    const { data, error } = await db
      .from('newsletter_editions')
      .select('id, subject, sent_at')
      .eq('newsletter_type_id', newsletterTypeId)
      .eq('site_id', siteId)
      .eq('status', 'sent')
      .not('sent_at', 'is', null)
      .gt('send_count', 0)
      .eq('web_archive_enabled', true)
      .is('ab_parent_id', null)
      .order('sent_at', { ascending: false })
      .limit(1)

    if (error) throw new ReaderError(`newsletter_editions: ${error.message}`, error.code)
    const row = (data ?? [])[0] as { id: string; subject: string; sent_at: string } | undefined
    return row ? { id: row.id, subject: row.subject, sentAt: row.sent_at } : null
  },
  ['home-latest-edition'],
  { revalidate: HOME_NEWSLETTERS_TTL, tags: ['home-latest-edition'] },
)

/** Última edição enviada, pública e sem variante A/B; `null` = não há, ou a leitura falhou (Sentry feito). */
export function getLatestPublicEdition(siteId: string, newsletterTypeId: string): Promise<HomeLetter | null> {
  return guardReader<HomeLetter | null>(
    'home: getLatestPublicEdition',
    () => getLatestPublicEditionCore(siteId, newsletterTypeId),
    null,
  )
}
