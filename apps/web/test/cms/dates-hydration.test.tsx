/**
 * Server runs in UTC, browser in the owner's timezone, clock just after UTC
 * midnight: the two are on different calendar days. Every date must follow the
 * site timezone, and "now" must come from the server.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from '@testing-library/react'
import type { ReactElement } from 'react'
import { hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { SiteTimezoneProvider } from '@/lib/cms/site-timezone-context'
import { dayProgressInTz } from '@/lib/cms/format-site-datetime'
import { PipelineCard } from '@/app/cms/(authed)/blog/_tabs/editorial/pipeline-card'
import { CadenceCard } from '@/app/cms/(authed)/blog/_tabs/schedule/cadence-card'
import { ContextualBanner } from '@/app/cms/(authed)/newsletters/_components/contextual-banner'
import { SubscriberTable } from '@/app/cms/(authed)/subscribers/_components/subscriber-table'
import { SubscribersConnected } from '@/app/cms/(authed)/subscribers/subscribers-connected'
import { CalendarGrid } from '@/app/cms/(authed)/schedule/_components/calendar-grid'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/cms/subscribers',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/app/cms/(authed)/blog/actions', () => ({ updateBlogCadence: vi.fn() }))
vi.mock('@/app/cms/(authed)/subscribers/actions', () => ({
  exportSubscribers: vi.fn(),
  batchUnsubscribe: vi.fn(),
  toggleTrackingConsent: vi.fn(),
}))

const originalTz = process.env.TZ
let root: Root | undefined
let container: HTMLDivElement

function setRuntimeTimezone(tz: string) {
  process.env.TZ = tz
  // Guards the test itself: if the switch is ignored it would pass for nothing.
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(tz)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-24T00:33:00Z'))
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  container.remove()
  vi.useRealTimers()
  if (originalTz === undefined) delete process.env.TZ
  else process.env.TZ = originalTz
})

/** Renders as the UTC server, then hydrates as a browser in `browserTz`. */
async function serverThenBrowser(node: ReactElement, browserTz = 'America/Sao_Paulo', siteTz = 'America/Sao_Paulo') {
  const tree = <SiteTimezoneProvider value={siteTz}>{node}</SiteTimezoneProvider>
  setRuntimeTimezone('UTC')
  container.innerHTML = renderToString(tree)
  const serverHtml = container.innerHTML
  const serverText = container.textContent ?? ''

  setRuntimeTimezone(browserTz)
  const errors: unknown[] = []
  await act(async () => {
    root = hydrateRoot(container, tree, { onRecoverableError: (e) => errors.push(e) })
  })
  return { serverHtml, serverText, browserText: container.textContent ?? '', errors }
}

const pipelineItem = {
  id: 'p1', code: 'BL-1', title_pt: 'Post', title_en: null, format: 'post', stage: 'draft' as const,
  language: 'pt-BR', priority: 0, hook: null, body_content: null, tags: [], production_checklist: [],
  updated_at: '2026-12-24T00:10:00Z', created_at: '2026-12-20T00:00:00Z', blog_post_id: null,
  cover_image_url: null, validation_score: 0, dependencies: [], sort_order: 0, version: 1,
  is_archived: false, playlists: [],
}

const subscriberRow = {
  id: 's1', email: 'a@example.com', newsletter_type_name: 'Weekly', newsletter_type_color: null,
  engagement_dots: [], tracking_consent: true, subscribed_at: '2026-12-24T00:10:00Z',
  confirmed_at: null, is_anonymized: false,
}

const noop = () => {}

describe('CMS dates across server and browser timezones', () => {
  it('pipeline card title uses the site timezone and a fixed locale', async () => {
    const { serverHtml, errors } = await serverThenBrowser(<PipelineCard item={pipelineItem} laneId="draft" />)
    expect(errors).toEqual([])
    expect(serverHtml).toContain('title="12/23/2026, 9:10:00 PM"')
  })

  it('cadence card: last published day', async () => {
    const config = {
      locale: 'pt-BR', cadenceDays: 7, preferredSendTime: '09:00', cadenceStartDate: null,
      cadencePaused: false, lastPublishedAt: '2026-12-24T00:10:00Z',
    }
    const { serverText, browserText, errors } = await serverThenBrowser(
      <CadenceCard config={config} siteTimezone="America/Sao_Paulo" />,
    )
    expect(errors).toEqual([])
    expect(serverText).toContain('Dec 23')
    expect(browserText).toBe(serverText)
  })

  it('banner: countdown from the server clock, local time only after hydration', async () => {
    const nowMs = Date.parse('2026-12-23T00:00:00Z')
    const { serverText, browserText, errors } = await serverThenBrowser(
      <ContextualBanner
        status="scheduled"
        scheduledAt="2026-12-26T00:10:00Z"
        sendProgress={null}
        errorMessage={null}
        siteTimezone="America/Sao_Paulo"
        nowMs={nowMs}
      />,
      'Asia/Tokyo',
    )
    expect(errors).toEqual([])
    expect(serverText).toContain('Dec 25, 2026 at 21:10')
    expect(serverText).toContain('Sends in 4 days')
    expect(serverText).not.toContain('Dec 26')
    expect(browserText).toContain('Dec 26, 2026 at 09:10')
    expect(browserText).toContain('Sends in 4 days')
  })

  it('subscriber table and mobile card', async () => {
    const { serverText, browserText, errors } = await serverThenBrowser(
      <SubscriberTable
        initialRows={[{ ...subscriberRow, status: 'confirmed' }]}
        totalCount={1} page={1} perPage={20} newsletterTypes={[]}
        onPageChange={noop} onSearch={noop} onStatusFilter={noop} onTypeFilter={noop}
        currentSearch="" currentStatus="" currentType=""
      />,
    )
    expect(errors).toEqual([])
    expect(serverText.match(/23\/12\/2026/g)).toHaveLength(2)
    expect(browserText).toBe(serverText)
  })

  it('subscribers page: table and mobile card', async () => {
    const { serverText, browserText, errors } = await serverThenBrowser(
      <SubscribersConnected
        initialRows={[{ ...subscriberRow, status: 'confirmed' }]}
        totalCount={1} page={1} perPage={20} newsletterTypes={[]}
        stats={{ total: 1, confirmed: 1, pending: 0, unsubscribed: 0, bounced: 0, complained: 0 } as never}
        currentSearch="" currentStatus="" currentType=""
      />,
    )
    expect(errors).toEqual([])
    expect(serverText.match(/Dec 23, 2026/g)).toHaveLength(2)
    expect(browserText).toBe(serverText)
  })

  it('day progress follows the site clock, not the runtime one', () => {
    setRuntimeTimezone('UTC')
    expect(dayProgressInTz('America/Sao_Paulo')).toBe(90) // 21:33
    expect(dayProgressInTz('Asia/Tokyo')).toBe(40) // 09:33
  })

  it('calendar grid draws the progress received from the server', async () => {
    const { serverHtml, errors } = await serverThenBrowser(
      <CalendarGrid month="2026-12" today="2026-12-23" todayProgress={90} items={[]} cadenceSlots={[]} />,
    )
    expect(errors).toEqual([])
    expect(serverHtml).toContain('width:90%')
  })
})
