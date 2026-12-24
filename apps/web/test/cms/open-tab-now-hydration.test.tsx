/**
 * A tab left open: the server's "now" is older than the browser's clock. After
 * hydrating, the age on screen has to follow the browser.
 */
import { describe, it, expect, vi } from 'vitest'
import { setupHydration, NOW_MS } from '../helpers/hydration'
import { QueueList } from '@/app/cms/(authed)/social/_components/queue-list'
import { FeedGrid } from '@/app/cms/(authed)/social/_components/feed-grid'
import { PlatformCard, MetaPlatformCard } from '@/app/cms/(authed)/social/accounts/_components/platform-card'
import { InboxClient } from '@/app/cms/(authed)/notifications/_components/inbox-client'
import { getSocialStrings } from '@/app/cms/(authed)/social/_i18n'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/cms',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/app/cms/(authed)/notifications/actions', () => ({ markRead: vi.fn() }))

const serverThenBrowser = setupHydration()
const t = getSocialStrings('pt-BR')
const DAY = 86_400_000
const at = (offsetMs: number) => new Date(NOW_MS + offsetMs).toISOString()

/** Expires between the stale server "now" and the browser's clock. */
const connection = (provider: string) => ({
  id: provider, provider, account_name: 'N', connected_at: at(-30 * DAY),
  token_expires_at: at(-DAY), renews_automatically: false, metadata: {},
})

describe('open tab: ages follow the browser clock after hydrating', () => {
  it('queue: "Amanha" becomes "Hoje"', async () => {
    const r = await serverThenBrowser(
      <QueueList
        nowMs={NOW_MS - DAY}
        initialItems={[{ id: 'a', title: 'a', scheduledAt: at(0), queuePosition: 0, status: 'scheduled' }] as never}
      />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('Amanha · 09:33')
    expect(r.browserText).toContain('Hoje · 09:33')
  })

  it('feed grid: the age grows', async () => {
    const r = await serverThenBrowser(
      <FeedGrid
        nowMs={NOW_MS}
        items={[{ id: 'f', title: 'T', publishedAt: at(-119 * 60_000), scheduledAt: null, status: 'completed' }] as never}
      />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('ha 1h')
    expect(r.browserText).toContain('ha 2h')
  })

  it('platform card: the token expires', async () => {
    const r = await serverThenBrowser(
      <PlatformCard nowMs={NOW_MS - 2 * DAY} provider="facebook" strings={t} onDisconnect={vi.fn() as never} connections={[connection('facebook')] as never} />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).not.toContain(t.accounts.connections.tokenExpired)
    expect(r.browserText).toContain(t.accounts.connections.tokenExpired)
  })

  it('meta card: the shared token and the sub-cards expire', async () => {
    const r = await serverThenBrowser(
      <MetaPlatformCard
        nowMs={NOW_MS - 2 * DAY}
        strings={t}
        onDisconnect={vi.fn() as never}
        facebookConnections={[connection('facebook')] as never}
        instagramConnections={[connection('instagram')] as never}
      />,
    )
    const expired = (text: string) => text.split(t.accounts.connections.tokenExpired).length - 1
    expect(r.errors).toEqual([])
    expect(expired(r.serverText)).toBe(0)
    // Two sub-cards and the shared bar, at least.
    expect(expired(r.browserText)).toBeGreaterThanOrEqual(3)
  })

  it('inbox: row age and day group', async () => {
    const r = await serverThenBrowser(
      <InboxClient
        nowMs={NOW_MS - DAY}
        siteId="s"
        totalCount={1}
        unreadCount={1}
        domainCounts={{} as never}
        initialNotifications={[{ id: 'n', title: 'n', created_at: at(-DAY - 59 * 60_000), read_at: null, domain: 'system', type: 'x', priority: 0 }] as never}
      />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('Hoje')
    expect(r.serverText).toContain('59min')
    expect(r.browserText).toContain('Ontem')
    expect(r.browserText).toContain('1d')
  })
})
