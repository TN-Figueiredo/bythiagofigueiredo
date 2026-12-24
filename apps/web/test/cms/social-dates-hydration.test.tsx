import { describe, it, expect, vi } from 'vitest'
import { setupHydration, NOW_MS } from '../helpers/hydration'
import { QueueList } from '@/app/cms/(authed)/social/_components/queue-list'
import { QueueList as ScheduledList } from '@/app/cms/(authed)/social/queue/_components/queue-list'
import { FeedCard } from '@/app/cms/(authed)/social/_components/feed-card'
import { PostDetail } from '@/app/cms/(authed)/social/_components/post-detail'
import { StoryCard } from '@/app/cms/(authed)/social/stories/_components/story-card'
import { PlatformCard } from '@/app/cms/(authed)/social/accounts/_components/platform-card'
import { getSocialStrings } from '@/app/cms/(authed)/social/_i18n'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/cms/social',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/app/cms/(authed)/social/_components/post-timeline', () => ({ PostTimeline: () => null }))
vi.mock('@/lib/social/realtime', () => ({
  useSocialDeliveries: () => [],
  useSocialPostStatus: () => null,
}))

const serverThenBrowser = setupHydration()
const t = getSocialStrings('pt-BR')

describe('social: dates hydrate in the site timezone', () => {
  it('queue: "Hoje"/"Amanha" and the hour follow the site day and the server clock', async () => {
    const item = (id: string, scheduledAt: string, queuePosition: number) => ({
      id, title: id, scheduledAt, queuePosition, platforms: [], status: 'scheduled',
    })
    const r = await serverThenBrowser(
      <QueueList
        nowMs={NOW_MS}
        initialItems={[item('a', '2026-12-24T01:10:00Z', 0), item('b', '2026-12-24T12:00:00Z', 1)] as never}
      />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('Hoje · 22:10')
    expect(r.serverText).toContain('Amanha · 09:00')
  })

  it('scheduled list', async () => {
    const r = await serverThenBrowser(
      <ScheduledList
        posts={[{ id: 'p', type: 'post', content: { title: 'T' }, scheduled_at: '2026-12-24T01:10:00Z', deliveries: [] }] as never}
        strings={t}
        onReorderPosts={vi.fn() as never}
      />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('Dec 23')
  })

  it('feed card: relative age counted from the server clock', async () => {
    const r = await serverThenBrowser(
      <FeedCard
        nowMs={NOW_MS}
        item={{ id: 'f', title: 'T', publishedAt: '2026-12-23T22:34:00Z', scheduledAt: null, status: 'completed' } as never}
      />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('ha 1h')
  })

  it('feed card: scheduled date', async () => {
    const r = await serverThenBrowser(
      <FeedCard
        nowMs={NOW_MS}
        item={{ id: 'f', title: 'T', publishedAt: null, scheduledAt: '2026-12-30T01:10:00Z', status: 'scheduled' } as never}
      />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('29 de dez., 22:10')
  })

  it('post detail: the three dates', async () => {
    const r = await serverThenBrowser(
      <PostDetail
        post={{
          id: 'p', type: 'post', status: 'completed', content: {}, deliveries: [],
          scheduled_at: '2026-12-24T00:10:00Z', published_at: '2026-12-24T00:11:00Z', created_at: '2026-12-24T00:12:00Z',
        } as never}
        strings={t}
        onCancel={vi.fn() as never}
        onDelete={vi.fn() as never}
        onUpdate={vi.fn() as never}
        onRetryDelivery={vi.fn() as never}
        onPublishDraft={vi.fn() as never}
      />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('23/12/2026, 21:10:00')
    expect(r.serverText).toContain('23/12/2026, 21:12:00')
  })

  it('story card', async () => {
    const r = await serverThenBrowser(
      <StoryCard story={{ id: 's', status: 'published', published_at: '2026-12-24T00:10:00Z', scheduled_at: null, created_at: '2026-12-24T00:10:00Z', content: {}, slides: [] } as never} />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('23 de dez., 21:10')
  })

  it('platform card: connection date and token bar', async () => {
    const r = await serverThenBrowser(
      <PlatformCard
        nowMs={NOW_MS}
        provider="facebook"
        strings={t}
        onDisconnect={vi.fn() as never}
        connections={[{
          id: 'c', provider: 'facebook', provider_account_name: 'N', connected_at: '2027-01-01T00:10:00Z',
          token_expires_at: '2027-03-01T00:10:00Z', renews_automatically: false, metadata: {},
        }] as never}
      />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('Dec 2026')
    expect(r.serverText).toContain('Feb 2027')
  })
})
