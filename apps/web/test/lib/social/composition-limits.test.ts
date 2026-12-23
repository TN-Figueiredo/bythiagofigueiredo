// GHSA-mrhx-c7xc-m3w5: ações que recebem slides ou composição de card autorizam antes de validar
// e recusam a lista acima do teto pelo tamanho.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const SITE_ID = '00000000-0000-4000-a000-000000000001'
const UUID = '00000000-0000-4000-a000-000000000002'
const WHEN = new Date(Date.now() + 30 * 864e5).toISOString()

const db = vi.hoisted(() => ({ client: vi.fn() }))

vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: db.client }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn() }))
vi.mock('next/server', () => ({ after: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({
  getSiteContext: vi.fn().mockResolvedValue({
    siteId: '00000000-0000-4000-a000-000000000001',
    orgId: 'org-1',
    defaultLocale: 'pt-BR',
  }),
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  createServerClient: vi.fn(),
  requireSiteScope: vi.fn(),
}))
vi.mock('@/lib/social/workflows', () => ({ publishSocialPost: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn(), setTag: vi.fn() }))

import { requireSiteScope } from '@tn-figueiredo/auth-nextjs/server'
import { saveStoryDraft, publishStoryNow, scheduleStory } from '@/lib/social/actions/story-publish'
import { createTemplate, updateTemplate } from '@/lib/social/actions/templates'
import { saveQrCard, saveQrTemplate } from '@/app/cms/(authed)/links/[id]/qr/actions'

const slide = {
  version: 1 as const,
  canvas: { width: 1080, height: 1920, aspectRatio: '9:16' },
  background: { type: 'solid' as const, color: '#000000' },
  elements: [],
}
const many = (n: number) => Array.from({ length: n }, () => 0)
const oversized = { ...slide, elements: many(21) } as unknown as typeof slide

type Result = { ok: boolean; error?: string }

const slideActions: Array<[string, (slides: unknown[]) => Promise<Result>]> = [
  ['saveStoryDraft', (s) => saveStoryDraft(SITE_ID, UUID, s)],
  ['publishStoryNow', (s) => publishStoryNow(SITE_ID, UUID, s)],
  ['scheduleStory', (s) => scheduleStory(SITE_ID, UUID, s, WHEN)],
]

const templateActions: Array<[string, () => Promise<Result>]> = [
  ['createTemplate', () => createTemplate({ name: 'n', aspectRatio: '9:16', composition: oversized })],
  ['updateTemplate', () => updateTemplate(UUID, { composition: oversized })],
]

const qrActions: Array<[string, () => Promise<Result>]> = [
  ['saveQrCard', () => saveQrCard(UUID, oversized)],
  ['saveQrTemplate', () => saveQrTemplate('n', oversized, new FormData())],
]

const deny = () =>
  vi.mocked(requireSiteScope).mockResolvedValue({ ok: false, reason: 'insufficient_access' } as never)

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(requireSiteScope).mockResolvedValue({ ok: true, user: { id: 'user-1' } } as never)
})

describe.each(slideActions)('%s', (_name, run) => {
  it('sem permissão recusa pela autorização, não pela validação', async () => {
    deny()
    await expect(run(many(11))).rejects.toThrow('forbidden')
  })

  it('recusa 11 slides pelo tamanho, sem tocar no banco', async () => {
    const result = await run(many(11))
    expect(result).toEqual({ ok: false, error: 'Invalid slides: Expected an array with at most 10 items' })
    expect(db.client).not.toHaveBeenCalled()
  })

  it('recusa lista vazia', async () => {
    const result = await run([])
    expect(result.ok).toBe(false)
    expect(db.client).not.toHaveBeenCalled()
  })
})

describe.each(templateActions)('%s', (_name, run) => {
  it('sem permissão recusa pela autorização, não pela validação', async () => {
    deny()
    await expect(run()).rejects.toThrow('forbidden')
  })

  it('recusa 21 elementos pelo tamanho, sem tocar no banco', async () => {
    const result = await run()
    expect(result).toEqual({ ok: false, error: 'Expected an array with at most 20 items' })
    expect(db.client).not.toHaveBeenCalled()
  })
})

describe.each(qrActions)('%s', (_name, run) => {
  it('sem permissão recusa pela autorização, não pela validação', async () => {
    deny()
    expect(await run()).toEqual({ ok: false, error: 'forbidden' })
  })

  it('recusa 21 elementos sem tocar no banco', async () => {
    expect(await run()).toEqual({ ok: false, error: 'invalid_composition' })
    expect(db.client).not.toHaveBeenCalled()
  })
})
