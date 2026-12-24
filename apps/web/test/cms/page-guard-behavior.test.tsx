import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({
  scope: { ok: false, reason: 'insufficient_access' } as { ok: boolean; reason?: string; user?: { id: string } },
  guard: vi.fn(),
  service: vi.fn(),
  waitlist: vi.fn(),
  signups: vi.fn(),
  createPost: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  },
  useRouter: () => ({}),
  usePathname: () => '',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: (o: unknown) => {
    h.guard(o)
    return Promise.resolve(h.scope)
  },
}))
vi.mock('@/lib/cms/site-context', () => ({
  getSiteContext: async () => ({ siteId: 'site-1', orgId: 'org-1', defaultLocale: 'en', timezone: 'America/Sao_Paulo' }),
}))
vi.mock('@/lib/supabase/service', () => ({
  getSupabaseServiceClient: () => {
    h.service()
    throw new Error('LEITURA')
  },
}))
vi.mock('@/app/cms/(authed)/waitlists/queries', () => ({
  loadWaitlistDetail: h.waitlist,
  listSignups: h.signups,
  listWaitlistsForSite: h.waitlist,
  parseSignupsCursor: () => null,
  WAITLIST_SOURCE_LABELS: {},
}))
vi.mock('@/app/cms/(authed)/waitlists/actions', () => ({
  exportWaitlistSignups: vi.fn(),
  transitionWaitlistStatus: vi.fn(),
  createWaitlist: vi.fn(),
  updateWaitlist: vi.fn(),
}))
vi.mock('@/app/cms/(authed)/blog/actions', () => ({ createPostFromPipeline: h.createPost }))

import WaitlistDetailPage from '@/app/cms/(authed)/waitlists/[id]/page'
import WaitlistsPage from '@/app/cms/(authed)/waitlists/page'
import EditionAnalyticsPage from '@/app/cms/(authed)/newsletters/[id]/analytics/page'
import BlogEditorPage from '@/app/cms/(authed)/blog/[id]/edit/page'
import PipelineListPage from '@/app/cms/(authed)/pipeline/list/page'
import YouTubeLayout from '@/app/cms/(authed)/youtube/layout'
import { GET } from '@/app/cms/(authed)/blog/from-pipeline/[pipelineId]/route'

const params = Promise.resolve({ id: 'x-1' })
/** Telas com dado de inscrito: pedem edição e a recusa vai para a home do CMS. */
const telasDeEdicao: Array<[string, () => Promise<unknown>]> = [
  ['waitlists/[id]', () => WaitlistDetailPage({ params, searchParams: Promise.resolve({ tab: 'signups' }) })],
  ['newsletters/[id]/analytics', () => EditionAnalyticsPage({ params })],
]
const telas: Array<[string, () => Promise<unknown>]> = [
  ['waitlists', () => WaitlistsPage()],
  ['blog/[id]/edit', () => BlogEditorPage({ params })],
  ['pipeline/list', () => PipelineListPage()],
  ['youtube (layout)', () => YouTubeLayout({ children: null })],
]

describe('sem papel no site, nada é lido', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    h.scope = { ok: false, reason: 'insufficient_access' }
  })

  it.each(telas)('%s', async (_nome, abrir) => {
    await expect(abrir()).rejects.toThrow('REDIRECT:/?error=insufficient_access')
    expect(h.service).not.toHaveBeenCalled()
    expect(h.waitlist).not.toHaveBeenCalled()
    expect(h.signups).not.toHaveBeenCalled()
    // a mesma regra do layout: quem vê o site entra (reporter incluído)
    expect(h.guard).toHaveBeenCalledWith({ area: 'cms', siteId: 'site-1', mode: 'view' })
  })

  it.each(telasDeEdicao)('%s pede edição', async (_nome, abrir) => {
    await expect(abrir()).rejects.toThrow(/^REDIRECT:\/cms$/)
    expect(h.service).not.toHaveBeenCalled()
    expect(h.waitlist).not.toHaveBeenCalled()
    expect(h.signups).not.toHaveBeenCalled()
    expect(h.guard).toHaveBeenCalledWith({ area: 'cms', siteId: 'site-1', mode: 'edit' })
  })

  it.each(telasDeEdicao)('%s sem sessão vai para o login', async (_nome, abrir) => {
    h.scope = { ok: false, reason: 'unauthenticated' }
    await expect(abrir()).rejects.toThrow('REDIRECT:/cms/login')
    expect(h.service).not.toHaveBeenCalled()
  })

  it('sem sessão vai para o login', async () => {
    h.scope = { ok: false, reason: 'unauthenticated' }
    await expect(PipelineListPage()).rejects.toThrow('REDIRECT:/cms/login')
    expect(h.service).not.toHaveBeenCalled()
  })

  it('blog/from-pipeline responde 403 sem ler nem criar', async () => {
    const res = await GET(new Request('http://x'), { params: Promise.resolve({ pipelineId: 'p-1' }) })
    expect(res.status).toBe(403)
    expect(h.service).not.toHaveBeenCalled()
    expect(h.createPost).not.toHaveBeenCalled()
  })
})
