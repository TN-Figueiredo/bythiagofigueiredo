// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({
  track: vi.fn(),
  upload: vi.fn(),
}))

vi.mock('@/lib/media/track-usage', () => ({ trackMediaUsage: h.track }))
vi.mock('@/lib/media/upload', () => ({ uploadMediaAsset: h.upload }))
vi.mock('@/lib/cms/auth-guards', () => ({ requireSiteAdminForRow: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({
  getSiteContext: async () => ({ siteId: 'site-1', orgId: 'o', defaultLocale: 'pt-BR' }),
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: async () => ({ ok: true, user: { id: 'u1' } }),
  requireSiteAdmin: vi.fn(),
  requireArea: vi.fn(),
}))
vi.mock('@tn-figueiredo/links/qr', () => ({ CardCompositionSchema: { safeParse: vi.fn() } }))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/service', () => {
  const chain: Record<string, unknown> = {}
  const self = () => chain
  chain.from = self
  chain.insert = self
  chain.select = self
  chain.single = async () => ({ data: { id: 'tpl-1' }, error: null })
  return { getSupabaseServiceClient: () => chain }
})

beforeEach(() => {
  vi.clearAllMocks()
  h.upload.mockResolvedValue({ ok: true, asset: { id: 'asset-1', blobUrl: 'https://b/x.webp', blobPathname: 'x.webp' } })
})

describe('blog uploadAsset registra uso', () => {
  it('capa grava field cover_image', async () => {
    const { uploadAsset } = await import('../../src/app/cms/(authed)/blog/[id]/edit/actions')
    const r = await uploadAsset(new File(['a'], 'a.png'), 'post-1', 'cover_image')
    expect(r.url).toBe('https://b/x.webp')
    expect(h.track).toHaveBeenCalledWith('asset-1', 'blog_post', 'post-1', 'cover_image')
  })
  it('padrão segue inline_image', async () => {
    const { uploadAsset } = await import('../../src/app/cms/(authed)/blog/[id]/edit/actions')
    await uploadAsset(new File(['a'], 'a.png'), 'post-1')
    expect(h.track).toHaveBeenCalledWith('asset-1', 'blog_post', 'post-1', 'inline_image')
  })
})

describe('links QR registra uso', () => {
  it('exportQrCard grava tracked_link/qr_card', async () => {
    const { exportQrCard } = await import('../../src/app/cms/(authed)/links/[id]/qr/actions')
    const fd = new FormData()
    fd.set('file', new File(['a'], 'a.png'))
    const r = await exportQrCard('link-1', fd)
    expect(r.ok).toBe(true)
    expect(h.track).toHaveBeenCalledWith('asset-1', 'tracked_link', 'link-1', 'qr_card')
  })
})
