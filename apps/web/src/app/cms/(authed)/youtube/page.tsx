import { redirect } from 'next/navigation'
import { unstable_cache } from 'next/cache'
import { getSiteContext } from '@/lib/cms/site-context'
import { requireSiteScope } from '@tn-figueiredo/auth-nextjs/server'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { loadDashboardCore } from '@/lib/youtube/dashboard-core'
import { loadChannelRegistry } from '@/lib/youtube/channel-registry-db'
import { loadShowcaseData, assembleDashboardChannels } from '@/lib/youtube/showcase-data'
import { DashboardConnected } from './dashboard-connected'
import {
  setYouTubeShowcase, lookupYouTubeChannel, addYouTubeChannel, updateYouTubeChannelIdentity, createYouTubeNiche, getYouTubeChannelRemovalImpact, removeYouTubeChannel,
} from './_actions/channels'

export const dynamic = 'force-dynamic'
/* title uses layout.tsx default: "YouTube — CMS" */

const fetchYouTubeDashboardCached = unstable_cache(
  (siteId: string) => loadDashboardCore(getSupabaseServiceClient(), siteId),
  ['youtube-dashboard'],
  { tags: ['youtube'], revalidate: 120 },
)

export default async function YouTubeDashboardPage() {
  const { siteId } = await getSiteContext()

  const authRes = await requireSiteScope({ area: 'cms', siteId, mode: 'view' })
  if (!authRes.ok) redirect('/cms')

  // A identidade (idioma, slug, nicho) e os nichos são lidos a cada request, fora do cache do painel: o nicho de um
  // canal também muda pelo Observatório, que não invalida a tag 'youtube'. Tolerante a tabela/coluna ausentes.
  const sb = getSupabaseServiceClient()
  const { channels: cached, youtubeIds, uncategorizedCount } = await fetchYouTubeDashboardCached(siteId)
  // Contagem pública e OAuth também fora do cache: um erro passageiro não fica 2 min na tela, e o OAuth recém-conectado aparece.
  const [showcase, registry] = await Promise.all([
    loadShowcaseData(sb, siteId, cached),
    loadChannelRegistry(sb, siteId),
  ])
  const channels = assembleDashboardChannels(cached, youtubeIds, showcase, registry)
  const showcaseError = showcase.error

  return (
    <DashboardConnected
      nowMs={Date.now()}
      channels={channels}
      uncategorizedCount={uncategorizedCount}
      niches={registry.niches}
      nichesAvailable={registry.nichesAvailable}
      onLookup={lookupYouTubeChannel}
      onAdd={addYouTubeChannel}
      onUpdateIdentity={updateYouTubeChannelIdentity}
      onCreateNiche={createYouTubeNiche}
      onRemovalImpact={getYouTubeChannelRemovalImpact}
      onRemove={removeYouTubeChannel}
      onSetShowcase={setYouTubeShowcase}
      showcaseLoadError={showcaseError}
    />
  )
}
