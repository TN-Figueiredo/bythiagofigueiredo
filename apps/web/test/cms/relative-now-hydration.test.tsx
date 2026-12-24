import { describe, it, expect, vi } from 'vitest'
import { setupHydration, NOW_MS } from '../helpers/hydration'
import { DashboardConnected } from '@/app/cms/(authed)/youtube/dashboard-connected'
import { PinButton, AbStatusBadge } from '@/app/cms/(authed)/youtube/videos/video-row-actions'
import { SignalCard } from '@/app/cms/(authed)/youtube/ab-lab/_components/signal-card'
import { SaveFooter } from '@/app/cms/(authed)/pipeline/_components/detail/save-footer'
import { IdeaRenderer } from '@/app/cms/(authed)/pipeline/_components/detail/renderers/idea-renderer'
import { ResearchCard } from '@/app/cms/(authed)/pipeline/research/_components/tab-pesquisas'
import { DecisionCard } from '@/app/cms/(authed)/pipeline/research/_components/tab-decisoes'
import { ReferenceEditor } from '@/app/cms/(authed)/pipeline/_components/reference-editor'
import { InstagramSection } from '@/app/cms/(authed)/settings/_sections/instagram'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/cms',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/app/cms/(authed)/youtube/videos/actions', () => ({}))
vi.mock('@/app/cms/(authed)/settings/actions', () => ({}))
vi.mock('@/components/instagram/slot-manager', () => ({ SlotManager: () => null }))
vi.mock('@/app/cms/(authed)/pipeline/_components/detail/editors/pipeline-editor', () => ({ PipelineEditor: () => null }))

const serverThenBrowser = setupHydration()
const before = (ms: number) => new Date(NOW_MS - ms).toISOString()
const DAY = 86_400_000
const LATE = '2026-12-30T16:00:00Z' // 31/12 01:00 on the site clock

describe('youtube, pipeline and instagram: hydrate with the server "now" and the site timezone', () => {
  it('youtube dashboard: sync age and weekly pick', async () => {
    const channel = {
      id: 'c1', locale: 'pt', handle: '@h', name: 'N', slug: 'n', niche: null, createdAt: before(30 * DAY), showcase: true,
      subscriberCount: 1, videoCount: 1, thumbnailUrl: null, lastSyncedAt: before(59.5 * 60_000), lastSyncStatus: 'completed',
      pinnedVideo: { id: 'v', title: 'T', thumbnailUrl: null, pinnedUntil: LATE }, totalViews: 1, totalLikes: 1, featuredCount: 0,
      hiddenCount: 0, latestVideoAt: null, lastSync: null, scheduleLabel: null, syncEnabled: true, syncSchedules: [], rawScheduleLabel: null,
    }
    const r = await serverThenBrowser(
      <DashboardConnected
        nowMs={NOW_MS}
        channels={[channel] as never}
        uncategorizedCount={0}
        niches={[]}
        nichesAvailable
        {...({} as Record<'onLookup' | 'onAdd' | 'onUpdateIdentity' | 'onCreateNiche' | 'onRemovalImpact' | 'onRemove', never>)}
      />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('59m atrás')
    expect(r.serverText).toContain('until 31 de dez. (7d left)')
  })

  it('video row: pinned until', async () => {
    const r = await serverThenBrowser(<PinButton videoId="v" channelId="c" pinnedUntil={LATE} hasExistingPin={false} />)
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('31 de dez.')
  })

  it('video row: A/B day count', async () => {
    const r = await serverThenBrowser(
      <AbStatusBadge nowMs={NOW_MS} videoId="v" isShort={false} test={{ id: 't', status: 'active', started_at: before(DAY - 60_000) }} />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toBe('D0')
  })

  it('signal card: age of the poll', async () => {
    const r = await serverThenBrowser(<SignalCard nowMs={NOW_MS} live={{ viewsDelta: 1, likesDelta: 1, polledAt: before(30_000) }} />)
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('ao vivo · agora')
    expect(r.browserText).toContain('ao vivo · há 3 min')
  })

  it('save footer: relative age', async () => {
    const r = await serverThenBrowser(<SaveFooter nowMs={NOW_MS} isDirty={false} updatedAt={before(30_000)} />)
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('agora')
  })

  it('save footer: date older than a day', async () => {
    const r = await serverThenBrowser(<SaveFooter nowMs={NOW_MS} isDirty={false} updatedAt="2026-12-21T16:00:00Z" />)
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('22 de dez.')
  })

  it('idea: validation date', async () => {
    const r = await serverThenBrowser(
      <IdeaRenderer {...({ content: { premise: 'P', body: null, validated_at: '2026-12-23T16:00:00Z' }, isEditing: false, onContentChange: vi.fn() } as never)} />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('Validado: 24/12/2026')
  })

  it('research card: age', async () => {
    const item = { id: 'r', title: 'T', summary: 'S', theme_id: 'ia', status: 'novo', source: 'manual', takeaways: [], updated_at: before(30_000), pinned: false }
    const r = await serverThenBrowser(<ResearchCard nowMs={NOW_MS} item={item as never} onOpen={vi.fn()} />)
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('agora')
  })

  it('decision card: age', async () => {
    const decision = { id: 'd', title: 'T', status: 'ativo', horizon: 'agora', drives: [], created_at: before(30_000), date_label: null }
    const r = await serverThenBrowser(
      <DecisionCard nowMs={NOW_MS} decision={decision as never} backlinks={[]} onEdit={vi.fn()} onOpenItem={vi.fn()} />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('agora')
  })

  it('reference editor: age and recent mark', async () => {
    const doc = (key: string, updated_at: string) => ({ key, title: key, content_md: '', content_compact: null, ref_group: 'g', sort_order: 0, updated_at })
    const r = await serverThenBrowser(
      <ReferenceEditor
        nowMs={NOW_MS}
        docs={[doc('a', before(30_000)), doc('b', before(DAY - 60_000))]}
        groups={[{ id: 'g', label: 'G', color: '#000000' }]}
        onUpsert={vi.fn()}
      />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('Updated just now')
  })

  it('instagram: last sync age and history dates', async () => {
    const account = {
      id: 'a', locale: 'pt', handle: 'h', sync_enabled: true, display_slots: 6, layout_type: 'grid',
      section_title_pt: null, section_title_en: null, section_subtitle_pt: null, section_subtitle_en: null,
      last_synced_at: before(30_000), token_expires_at: new Date(NOW_MS + 40 * DAY).toISOString(),
      token_error: null, token_error_at: null, token_error_mode: null, token_refreshed_at: before(2 * DAY), token_alert_sent_at: null,
      ig_user_id: '1', ig_user_id_source: 'oauth', connected: true, posts: [], slots: [],
      sync_logs: [{ mode: 'manual', status: 'completed', posts_found: 0, posts_inserted: 0, posts_updated: 0, created_at: '2026-12-23T16:00:00Z', error_message: null }],
    }
    const r = await serverThenBrowser(<InstagramSection nowMs={NOW_MS} accounts={[account] as never} readOnly={false} oauthConfigured siteTimezone="Asia/Tokyo" />)
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('24/12/2026')
  })
})
