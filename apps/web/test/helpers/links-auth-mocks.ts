import { vi } from 'vitest'

/** Sessão, permissão e banco falsos para as rotas sob `api/links`. */
export class FakeUnauthenticatedError extends Error {}

export const linksAuth = {
  signedIn: false,
  allowedSites: new Set<string>(),
  link: { id: 'link-1', site_id: 'site-1' } as { id: string; site_id: string } | null,
  clicks: [] as Array<Record<string, unknown>>,
  linkError: null as { code: string; message: string } | null,
  from: vi.fn(),
  requireSiteScope: vi.fn(),
}

export function resetLinksAuth(): void {
  linksAuth.signedIn = false
  linksAuth.allowedSites = new Set()
  linksAuth.link = { id: 'link-1', site_id: 'site-1' }
  linksAuth.clicks = []
  linksAuth.linkError = null
  linksAuth.from.mockReset().mockImplementation((table: string) => {
    const rows = linksAuth.clicks
    const chain = {
      select: () => chain,
      eq: () => chain,
      gt: () => chain,
      order: () => chain,
      limit: async () => ({ data: table === 'link_clicks' ? rows.splice(0) : [], error: null }),
      maybeSingle: async () =>
        linksAuth.linkError
          ? { data: null, error: linksAuth.linkError }
          : { data: table === 'tracked_links' ? linksAuth.link : null, error: null },
      single: async () => ({ data: table === 'tracked_links' ? linksAuth.link : null, error: null }),
    }
    return chain
  })
  linksAuth.requireSiteScope.mockReset().mockImplementation(async ({ siteId }: { siteId: string }) =>
    linksAuth.allowedSites.has(siteId) ? { ok: true } : { ok: false, reason: 'insufficient_access' },
  )
}

export const authModuleMock = {
  createServerClient: () => ({}),
  UnauthenticatedError: FakeUnauthenticatedError,
  requireUser: async () => {
    if (!linksAuth.signedIn) throw new FakeUnauthenticatedError()
    return { id: 'user-1', email: 'u@example.test' }
  },
  requireSiteScope: (args: { siteId: string }) => linksAuth.requireSiteScope(args),
}
