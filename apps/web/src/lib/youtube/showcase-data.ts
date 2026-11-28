/**
 * Dados do bloco "Canal no site público" que NÃO podem ficar no unstable_cache do painel: vídeos públicos por canal e
 * conexões OAuth vivas. Lidos a cada request: um erro passageiro não fica gravado e "Tentar de novo" relê de verdade.
 */
import * as Sentry from '@sentry/nextjs'
import type { SupabaseClient } from '@supabase/supabase-js'
import { isChannelLocale } from '@/lib/youtube/channel-locales'
import type { ChannelDashboard } from '@/app/cms/(authed)/youtube/dashboard-connected'

export interface ShowcaseDataResult {
  publicCounts: Map<string, number>
  oauthAccounts: Set<string>
  /** true = não deu para ler (o bloco mostra o erro de carga) */
  error: boolean
}

export async function loadShowcaseData(
  supabase: SupabaseClient, siteId: string, channels: ReadonlyArray<{ id: string }>,
): Promise<ShowcaseDataResult> {
  const publicCounts = new Map<string, number>()
  const oauthAccounts = new Set<string>()
  try {
    const [counts, conns] = await Promise.all([
      // contagem no banco (head + count), sem o teto de 1000 linhas do PostgREST
      Promise.all(channels.map(async ch => {
        const r = await supabase.from('youtube_videos')
          .select('id', { count: 'exact', head: true })
          .eq('site_id', siteId).eq('channel_id', ch.id).eq('privacy_status', 'public')
        if (r.error) throw new Error(r.error.message)
        return [ch.id, r.count ?? 0] as const
      })),
      supabase.from('social_connections').select('account_id').eq('site_id', siteId).eq('provider', 'youtube').is('revoked_at', null),
    ])
    if (conns.error) throw new Error(conns.error.message)
    for (const [id, n] of counts) publicCounts.set(id, n)
    for (const c of conns.data ?? []) if (c.account_id) oauthAccounts.add(c.account_id as string)
    return { publicCounts, oauthAccounts, error: false }
  } catch (err) {
    Sentry.captureException(err, { tags: { component: 'youtube', step: 'showcase-load' }, extra: { siteId } })
    return { publicCounts: new Map(), oauthAccounts: new Set(), error: true }
  }
}

/** Monta os canais da página: dado do cache (já reidratado por JSON) + dado fresco. */
export function assembleDashboardChannels(
  cached: ReadonlyArray<ChannelDashboard>,
  youtubeIds: Readonly<Record<string, string>>,
  showcase: ShowcaseDataResult,
  registry: { identity: Map<string, { slug: string | null; niche: string | null; locale: string }> },
): ChannelDashboard[] {
  return cached.map((c): ChannelDashboard => {
    const ch: ChannelDashboard = {
      ...c,
      publicVideoCount: showcase.publicCounts.get(c.id) ?? 0,
      oauthConnected: showcase.oauthAccounts.has(youtubeIds[c.id] ?? ''),
    }
    const fresh = registry.identity.get(ch.id)
    if (!fresh) return ch
    return { ...ch, slug: fresh.slug, niche: fresh.niche, locale: isChannelLocale(fresh.locale) ? fresh.locale : ch.locale }
  })
}
