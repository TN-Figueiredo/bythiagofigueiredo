import { describe, it, expect, vi } from 'vitest'
import { setupHydration, NOW_MS } from '../helpers/hydration'
import { CampaignsConnected } from '@/app/cms/(authed)/campaigns/campaigns-connected'
import { LinkDetail } from '@/app/cms/(authed)/links/[id]/_detail'
import { RangeTabs } from '@/app/cms/(authed)/links/_components/range-tabs'
import { InboxClient } from '@/app/cms/(authed)/notifications/_components/inbox-client'
import { FanLeaderboard } from '@/app/cms/(authed)/analytics/fans/_components/fan-leaderboard'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/cms',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/app/cms/(authed)/campaigns/actions', () => ({}))
vi.mock('@/app/cms/(authed)/links/actions', () => ({}))
vi.mock('@/app/cms/(authed)/notifications/actions', () => ({ markRead: vi.fn() }))

const serverThenBrowser = setupHydration()
const AT = '2026-12-23T16:00:00Z' // 24/12 01:00 on the site clock

describe('campaigns, links, inbox and fans: dates hydrate in the site timezone', () => {
  it('campaigns: card and table', async () => {
    const r = await serverThenBrowser(
      <CampaignsConnected
        campaigns={[{ id: 'c', status: 'draft', interest: 'x', created_at: AT, translations: [], submissions_count: 0, conversion_rate: 0 }] as never}
        totalCount={1}
        page={1}
        pageSize={20}
      />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText.match(/24\/12\/2026/g)).toHaveLength(2)
  })

  it('link detail: creation date', async () => {
    const r = await serverThenBrowser(
      <LinkDetail
        link={{ id: 'l', code: 'abc', title: 'T', destination_url: 'https://example.com', created_at: AT, total_clicks: 0, unique_visitors: 0, active: true, redirect_type: 302, tags: [], health_status: 'healthy' } as never}
        dailyClicks={[]}
        topCountry={null}
        linkId="l"
        shortUrl="https://go.example.com/abc"
        qrCards={[]}
      />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('24 de dez. de 2026')
  })

  it('range label', async () => {
    const r = await serverThenBrowser(<RangeTabs value="7d" onChange={vi.fn()} />)
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('17 de dez → 24 de dez')
  })

  it('inbox: day groups and age by the site day and the server clock', async () => {
    const note = (id: string, created_at: string) => ({ id, title: id, created_at, read_at: null, domain: 'system', type: 'x', priority: 0 })
    const r = await serverThenBrowser(
      <InboxClient
        nowMs={NOW_MS}
        siteId="s"
        totalCount={2}
        unreadCount={2}
        domainCounts={{} as never}
        initialNotifications={[note('hoje-item', '2026-12-23T23:34:00Z'), note('ontem-item', '2026-12-23T14:00:00Z')] as never}
      />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('Hoje')
    expect(r.serverText).toContain('Ontem')
    expect(r.serverText).toContain('59min')
  })

  it('fans: last seen', async () => {
    const r = await serverThenBrowser(
      <FanLeaderboard fans={[{ site_id: 's', visitor_hash: 'abcdef0123456789', total_interactions: 1, platform_count: 1, active_days: 1, last_seen: AT, first_seen: AT, score: 1 }]} />,
    )
    expect(r.errors).toEqual([])
    expect(r.serverText).toContain('24/12/26')
  })
})
