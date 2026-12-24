// @vitest-environment node
import { createHash } from 'node:crypto'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const link = {
  id: 'link-1',
  site_id: 'site-1',
  code: 'abc',
  destination_url: 'https://example.com/secret',
  active: true,
  deleted_at: null,
  password_hash: createHash('sha256').update('right').digest('hex'),
  click_limit: null,
  total_clicks: 0,
  expires_at: null,
  activates_at: null,
  utm_source: 'news',
  utm_medium: null,
  utm_campaign: null,
  utm_term: null,
  utm_content: null,
  utm_id: null,
}

const mockResolve = vi.fn()
const mockRecordClick = vi.fn()
const reqHeaders = new Map<string, string>()

vi.mock('@/lib/links/resolver', () => ({ resolveLink: (...a: unknown[]) => mockResolve(...a) }))
vi.mock('@/lib/links/click-recorder', () => ({ recordClick: (...a: unknown[]) => mockRecordClick(...a) }))
vi.mock('next/headers', () => ({ headers: async () => new Headers([...reqHeaders]) }))
vi.mock('next/navigation', () => ({
  redirect: (url: string) => { throw new Error(`REDIRECT:${url}`) },
}))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

const afterTasks: Array<() => unknown> = []
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (task: () => unknown) => { afterTasks.push(task) },
}))

type Node = { type?: unknown; props?: { action?: unknown; children?: unknown } }

function findAction(node: unknown): ((f: FormData) => Promise<void>) | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findAction(child)
      if (found) return found
    }
    return null
  }
  const el = node as Node | null
  if (!el?.props) return null
  if (el.type === 'form') return el.props.action as (f: FormData) => Promise<void>
  return findAction(el.props.children)
}

async function submit(password: string): Promise<string> {
  const { default: UnlockPage } = await import('@/app/go/[code]/unlock/page')
  const tree = await UnlockPage({
    params: Promise.resolve({ code: 'abc' }),
    searchParams: Promise.resolve({}),
  })
  const form = new FormData()
  form.set('password', password)
  try {
    await findAction(tree)!(form)
  } catch (err) {
    return (err as Error).message.replace('REDIRECT:', '')
  }
  throw new Error('action did not redirect')
}

describe('unlock page action', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    afterTasks.length = 0
    reqHeaders.clear()
    reqHeaders.set('host', 'go.example.com')
    reqHeaders.set('x-site-id', 'site-1')
    reqHeaders.set('x-forwarded-for', '1.2.3.4, 10.0.0.1')
    reqHeaders.set('user-agent', 'Mozilla/5.0')
    mockResolve.mockResolvedValue(link)
    mockRecordClick.mockResolvedValue({ deduplicated: false, isBot: false })
  })

  it('delivers the destination for an available link', async () => {
    expect(await submit('right')).toBe('https://example.com/secret')
    expect(mockResolve).toHaveBeenCalledWith('site-1', 'abc')
  })

  it.each([
    ['deleted', { deleted_at: '2020-01-01T00:00:00Z' }],
    ['inactive', { active: false }],
    ['expired', { expires_at: new Date(Date.now() - 60_000).toISOString() }],
    ['over the click limit', { click_limit: 3, total_clicks: 3 }],
    ['not yet started', { activates_at: new Date(Date.now() + 60_000).toISOString() }],
  ])('sends a %s link back to the short link route, without the destination', async (_name, patch) => {
    mockResolve.mockResolvedValue({ ...link, ...patch })
    expect(await submit('right')).toBe('/abc')
    expect(afterTasks).toHaveLength(0)
  })

  it('does not look up any link without a resolved site', async () => {
    reqHeaders.delete('x-site-id')
    expect(await submit('right')).toBe('/abc')
    expect(mockResolve).not.toHaveBeenCalled()
  })

  it.each([
    ['go.example.com', '/abc'],
    ['example.com', '/go/abc'],
  ])('on %s sends a link with no password to %s', async (host, target) => {
    reqHeaders.set('host', host)
    mockResolve.mockResolvedValue({ ...link, password_hash: null })
    expect(await submit('right')).toBe(target)
  })

  it('records one click in after() once the password is right', async () => {
    await submit('right')
    expect(mockRecordClick).not.toHaveBeenCalled()
    expect(afterTasks).toHaveLength(1)
    const pending = afterTasks[0]!()
    expect(pending).toBeInstanceOf(Promise)
    await pending
    expect(mockRecordClick).toHaveBeenCalledTimes(1)
    expect(mockRecordClick).toHaveBeenCalledWith(expect.objectContaining({
      linkId: 'link-1',
      siteId: 'site-1',
      ip: '1.2.3.4',
      userAgent: 'Mozilla/5.0',
      referrer: null,
      utmSource: 'news',
    }))
  })

  it('records nothing for a wrong password', async () => {
    expect(await submit('nope')).toBe('/go/abc/unlock?error=wrong')
    expect(afterTasks).toHaveLength(0)
  })
})
