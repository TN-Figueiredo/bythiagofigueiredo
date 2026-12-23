// Tetos de lista/record nas server actions (GHSA-mrhx-c7xc-m3w5): acima do teto a ação recusa
// sem tocar no banco; no teto exato a entrada passa e a ação chega ao banco.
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
  requireSiteScope: vi.fn().mockResolvedValue({ ok: true, user: { id: 'user-1' } }),
}))
vi.mock('@/lib/cms/auth-guards', () => ({ denyUnlessSiteAdmin: vi.fn().mockResolvedValue(null) }))
vi.mock('@tn-figueiredo/social/vault', () => ({
  encrypt: vi.fn(() => 'enc'),
  decrypt: vi.fn(() => 'dec'),
  getMasterKey: vi.fn(() => 'key'),
}))
vi.mock('@/lib/social/create-from-content', () => ({
  createSocialPostFromContent: vi.fn(async () => ({ postId: 'p', shortLinkId: null })),
}))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn(), setTag: vi.fn() }))

import { connectSocial } from '@/lib/social/actions/connections'
import { createFromContentAction } from '@/lib/social/actions/content'
import {
  createAutoDraft,
  createSocialPost,
  reorderQueuePosts,
  updateSocialPost,
} from '@/lib/social/actions/posts'
import { saveQueueSlotConfig, updateSocialDefaults } from '@/lib/social/actions/settings'
import { createSocialPostFromContent } from '@/lib/social/create-from-content'

/** Cliente que aceita qualquer cadeia e sempre devolve erro: basta saber se o banco foi tocado. */
function fakeClient(): unknown {
  const result = { data: null, error: { message: 'stop' }, count: 0 }
  const chain: unknown = new Proxy(function () {}, {
    get: (_t, prop) =>
      prop === 'then' ? (resolve: (v: unknown) => void) => resolve(result) : chain,
    apply: () => chain,
  })
  return chain
}

const list = <T,>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i))
const record = <T,>(n: number, make: (i: number) => T): Record<string, T> =>
  Object.fromEntries(list(n, (i) => [`k${i}`, make(i)]))

const connect = (over: { scopes?: string[]; metadata?: Record<string, unknown> }) =>
  connectSocial('youtube', {
    accessToken: 't',
    accountId: 'a',
    accountName: 'n',
    scopes: [],
    ...over,
  })

const fromContent = (over: Record<string, unknown>) =>
  createFromContentAction({
    contentType: 'blog',
    contentId: UUID,
    origin: 'manual',
    config: {
      enabled: true,
      platforms: ['facebook'],
      captions: {},
      hashtags: [],
      image_source: 'cover_image',
      ig_template: 'minimal',
      formats: {},
      ...over,
    },
  })

const post = (content: Record<string, unknown>, platforms = list(1, () => 'facebook' as const)) =>
  createSocialPost({ type: 'text', content, platforms })

const media = (n: number) => list(n, (i) => `https://example.com/${i}.jpg`)

type Case = [name: string, max: number, run: (n: number) => Promise<{ ok: boolean; error?: string }>]

// Só a guarda do `boundedArray`/`boundedRecord` usa esta frase; o `.max()` do zod diz
// "Array must contain at most", e ele percorre os elementos antes de recusar.
const sizeGuard = (max: number) => new RegExp(`Expected an (array|object) with at most ${max} `)

const dbCases: Case[] = [
  ['connectSocial scopes', 50, (n) => connect({ scopes: list(n, String) })],
  ['connectSocial metadata', 50, (n) => connect({ metadata: record(n, String) })],
  ['createSocialPost platforms', 4, (n) => post({}, list(n, () => 'facebook' as const))],
  ['createSocialPost hashtags', 100, (n) => post({ hashtags: list(n, String) })],
  ['createSocialPost media_urls', 50, (n) => post({ media_urls: media(n) })],
  ['createSocialPost captions', 10, (n) => post({ captions: record(n, String) })],
  ['updateSocialPost hashtags', 100, (n) => updateSocialPost(UUID, { content: { hashtags: list(n, String) } })],
  ['reorderQueuePosts', 1000, (n) => reorderQueuePosts(list(n, () => ({ postId: UUID, scheduledAt: WHEN })))],
  ['createAutoDraft platforms', 4, (n) => createAutoDraft(UUID, list(n, () => 'facebook' as const))],
  [
    'updateSocialDefaults entries',
    12,
    (n) =>
      updateSocialDefaults(SITE_ID, {
        entries: list(n, () => ({ contentType: 'blog' as const, platform: 'facebook' as const, templateId: null })),
      }),
  ],
  ['saveQueueSlotConfig horas', 24, (n) => saveQueueSlotConfig(SITE_ID, { monday: list(n, (i) => i % 24) })],
]

const contentCases: Case[] = [
  ['config.platforms', 4, (n) => fromContent({ platforms: list(n, () => 'facebook') })],
  ['config.hashtags', 100, (n) => fromContent({ hashtags: list(n, String) })],
  ['config.captions', 10, (n) => fromContent({ captions: record(n, () => ({ default: 'x' })) })],
  ['config.captions[rede]', 10, (n) => fromContent({ captions: { facebook: record(n, String) } })],
  ['config.formats', 10, (n) => fromContent({ formats: record(n, () => 'link_share') })],
]

beforeEach(() => {
  vi.clearAllMocks()
  db.client.mockImplementation(fakeClient)
})

describe.each(dbCases)('%s (teto %i)', (_name, max, run) => {
  it('recusa acima do teto sem tocar no banco', async () => {
    const result = await run(max + 1)
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(sizeGuard(max))
    expect(db.client).not.toHaveBeenCalled()
  })

  it('aceita o teto exato', async () => {
    await run(max).catch(() => undefined)
    expect(db.client).toHaveBeenCalled()
  })
})

describe.each(contentCases)('createFromContentAction %s (teto %i)', (_name, max, run) => {
  it('recusa acima do teto', async () => {
    const result = await run(max + 1)
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(sizeGuard(max))
    expect(createSocialPostFromContent).not.toHaveBeenCalled()
  })

  it('aceita o teto exato', async () => {
    await run(max)
    expect(createSocialPostFromContent).toHaveBeenCalled()
  })
})
