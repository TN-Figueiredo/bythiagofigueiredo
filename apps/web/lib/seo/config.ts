import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { guardReader, ReaderError } from '@/lib/home/reader-guard'
import { getIdentityProfile, type PersonProfile, type OrgProfile } from './identity-profiles'

/**
 * Per-site SEO configuration assembled from `sites` row + identity profile.
 * Consumed by builders, page-metadata factories, and OG renderers.
 */
export interface SiteSeoConfig {
  siteId: string
  siteName: string
  siteUrl: string
  defaultLocale: string
  supportedLocales: string[]
  identityType: 'person' | 'organization'
  primaryColor: string
  logoUrl: string | null
  twitterHandle: string | null
  defaultOgImageUrl: string | null
  contentPaths: { blog: string; campaigns: string }
  personIdentity: PersonProfile | null
  orgIdentity: OrgProfile | null
}

async function assembleBaseConfig(siteId: string, host: string): Promise<SiteSeoConfig> {
  const supabase = getSupabaseServiceClient()
  const { data, error } = await supabase
    .from('sites')
    .select(
      'id, name, slug, primary_domain, default_locale, supported_locales, identity_type, primary_color, logo_url, twitter_handle, seo_default_og_image',
    )
    .eq('id', siteId)
    .single()
  if (error || !data) {
    throw new Error(`getSiteSeoConfig: site ${siteId} not found: ${error?.message}`)
  }

  const row = data as Record<string, unknown>
  const bareDomain =
    typeof row.primary_domain === 'string'
      ? row.primary_domain.replace(/^https?:\/\//, '')
      : host
  const identityType = ((row.identity_type as string | null | undefined) ?? 'person') as
    | 'person'
    | 'organization'
  const profile = getIdentityProfile((row.slug as string) ?? '')

  return {
    siteId: row.id as string,
    siteName: row.name as string,
    siteUrl: `https://${bareDomain}`,
    defaultLocale: (row.default_locale as string | null) ?? 'en',
    supportedLocales: (row.supported_locales as string[] | null) ?? ['en'],
    identityType,
    primaryColor: (row.primary_color as string | null) ?? '#0F172A',
    logoUrl: (row.logo_url as string | null) ?? null,
    twitterHandle: (row.twitter_handle as string | null) ?? null,
    defaultOgImageUrl:
      (row.seo_default_og_image as string | null) ??
      `https://${bareDomain}/og-default.png?v=2`,
    contentPaths: { blog: '/blog', campaigns: '/campaigns' },
    personIdentity: profile?.type === 'person' ? profile : null,
    orgIdentity: profile?.type === 'organization' ? profile : null,
  }
}

const getBaseSeoConfig = unstable_cache(
  assembleBaseConfig,
  ['seo-config-v1'],
  { revalidate: 3600, tags: ['seo-config'] },
)

// Handles dos canais vitrine. Lança em erro (o unstable_cache não guarda o vazio);
// a tag `youtube` faz trocar a vitrine no CMS trocar o JSON-LD na hora.
const getShowcaseHandlesCore = unstable_cache(
  async (siteId: string): Promise<string[]> => {
    const supabase = getSupabaseServiceClient()
    const { data, error } = await supabase
      .from('youtube_channels')
      .select('handle')
      .eq('site_id', siteId)
      .eq('showcase', true)
      .order('created_at')
      .order('id')
    if (error) throw new ReaderError(error.message, error.code)
    return ((data ?? []) as Array<{ handle: string | null }>)
      .map((r) => (r.handle ?? '').replace(/^@/, ''))
      .filter((h) => h !== '')
  },
  ['seo-youtube-handles'],
  { revalidate: 3600, tags: ['seo-config', 'youtube'] },
)

function withYouTube<P extends PersonProfile | OrgProfile>(p: P | null, handles: string[]): P | null {
  if (!p || handles.length === 0) return p
  const urls = handles.map((h) => `https://www.youtube.com/@${h}`)
  return { ...p, sameAs: [...new Set([...p.sameAs, ...urls])] }
}

/** Config de SEO do site; o `sameAs` inclui os canais YouTube vitrine. Erro nos handles: sem YouTube, Sentry, nunca derruba a página. Deduplicada por request (cache do React): layout e página não repetem consulta nem Sentry. */
export const getSiteSeoConfig = cache(async (siteId: string, host: string): Promise<SiteSeoConfig> => {
  const [base, handles] = await Promise.all([
    getBaseSeoConfig(siteId, host),
    guardReader('seo: handles do YouTube', () => getShowcaseHandlesCore(siteId), [] as string[]),
  ])
  return {
    ...base,
    personIdentity: withYouTube(base.personIdentity, handles),
    orgIdentity: withYouTube(base.orgIdentity, handles),
  }
})
