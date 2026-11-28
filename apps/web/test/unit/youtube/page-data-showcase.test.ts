// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

const state = vi.hoisted(() => ({
  tables: {} as Record<string, { data: unknown; error?: { message: string; code?: string } }>,
  calls: [] as Array<{ table: string; ops: Array<[string, unknown[]]> }>,
  capture: undefined as unknown,
}))
vi.mock('next/cache', () => ({ unstable_cache: <T,>(fn: T) => fn }))
vi.mock('@sentry/nextjs', () => ({ captureMessage: (...a: unknown[]) => (state.capture as (...x: unknown[]) => void)(...a), captureException: vi.fn() }))
const pick = (row: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((acc, k) => (acc == null ? acc : (acc as Record<string, unknown>)[k]), row)
vi.mock('@/lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({
    from: (table: string) => {
      const call = { table, ops: [] as Array<[string, unknown[]]> }
      state.calls.push(call)
      const q: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'in', 'order']) q[m] = (...a: unknown[]) => { call.ops.push([m, a]); return q }
      q.then = (res: (v: unknown) => unknown) => {
        const t = state.tables[table] ?? { data: [] }
        if (t.error) return Promise.resolve({ data: null, error: t.error }).then(res)
        let rows = (t.data as unknown[]) ?? []
        for (const [m, a] of call.ops) {
          if (m === 'eq' && a[0] !== 'site_id') rows = rows.filter((r) => pick(r, a[0] as string) === a[1])
          if (m === 'in') rows = rows.filter((r) => (a[1] as unknown[]).includes(pick(r, a[0] as string)))
        }
        return Promise.resolve({ data: rows, error: null }).then(res)
      }
      return q
    },
  }),
}))

import { getYouTubePageData } from '@/lib/youtube/queries'

const channel = (id: string, locale: string, created_at: string, showcase = true) => ({
  id, locale, created_at, showcase, handle: `@${id}`, name: id, description: null,
  subscriber_count: 1, video_count: 1, thumbnail_url: null,
})
const video = (id: string, channel_id: string, locale: string, privacy_status: string | null = 'public') => ({
  id, channel_id, youtube_video_id: `yt-${id}`, title: id, title_translation: null, description: '',
  description_translation: null, duration: '1:00', duration_seconds: 60, published_at: '2026-01-01',
  thumbnail_url: null, thumbnail_hq_url: null, tags: [], view_count: 1, like_count: 0, comment_count: 0,
  privacy_status, is_hidden: false, category_id: 'cat1', is_featured: false, pinned_until: null,
  youtube_channels: { locale, handle: `@${channel_id}` },
})
const comment = (id: string, channel_id: string, locale: string, privacy_status: string | null = 'public') => ({
  id, video_id: `v-${channel_id}`, author_handle: 'a', author_avatar_url: null, text_pt: 'p', text_en: 'e',
  like_count: 1, published_at: '2026-01-01',
  youtube_videos: { title: 't', youtube_video_id: 'y', channel_id, privacy_status, youtube_channels: { locale } },
})

const two = [channel('pt-1', 'pt', '2024-01-01T00:00:00Z'), channel('en-1', 'en', '2025-01-01T00:00:00Z')]
const three = [...two, channel('pt-2', 'pt', '2026-01-01T00:00:00Z', false)]
const cat = { id: 'cat1', slug: 'c', name_pt: 'C', name_en: 'C', color: '#fff', sort_order: 1 }

function seed(channels: unknown[], extra: { videos?: unknown[]; comments?: unknown[] } = {}) {
  state.calls.length = 0
  state.tables = {
    youtube_channels: { data: channels },
    youtube_categories: { data: [cat] },
    youtube_videos: { data: [video('v1', 'pt-1', 'pt'), video('v2', 'en-1', 'en'), video('v3', 'pt-2', 'pt'), ...(extra.videos ?? [])].filter((v) => (channels as { id: string }[]).some((c) => c.id === v.channel_id) || (extra.videos ?? []).includes(v)) },
    youtube_curated_comments: { data: [comment('c1', 'pt-1', 'pt'), comment('c3', 'pt-2', 'pt'), ...(extra.comments ?? [])].filter((c) => (channels as { id: string }[]).some((ch) => ch.id === c.youtube_videos.channel_id) || (extra.comments ?? []).includes(c)) },
  }
}

describe('getYouTubePageData com a vitrine do CMS', () => {
  beforeEach(() => seed(two))

  it('com dois canais, entrega tudo (em ordem de cadastro)', async () => {
    const d = await getYouTubePageData('s1')
    expect(d.channels.map((c) => c.id)).toEqual(['pt-1', 'en-1'])
    expect(d.videos.map((v) => v.id).sort()).toEqual(['v1', 'v2'])
    expect(d.comments.map((c) => c.id)).toEqual(['c1'])
    expect(d.totalVideoCount).toBe(2)
  })

  it('com três canais, o não marcado some: canal, vídeos, comentários e contagens', async () => {
    seed(three)
    const d = await getYouTubePageData('s1')
    expect(d.channels).toHaveLength(2)
    expect(d.channels.map((c) => c.id)).not.toContain('pt-2')
    expect(d.videos.map((v) => v.id)).not.toContain('v3')
    expect(d.comments.map((c) => c.id)).toEqual(['c1'])
    expect(d.totalVideoCount).toBe(2)
    expect(d.categories[0].count).toBe(2)
  })

  it('sem canais: tudo vazio', async () => {
    seed([])
    const d = await getYouTubePageData('s1')
    expect(d.channels).toEqual([])
    expect(d.videos).toEqual([])
    expect(d.comments).toEqual([])
  })

  it('ordem de cadastro: pt criado antes de en devolve [pt, en]', async () => {
    seed([channel('pt-1', 'pt', '2024-01-01T00:00:00Z'), channel('en-1', 'en', '2025-01-01T00:00:00Z')])
    expect((await getYouTubePageData('s1')).channels.map((c) => c.id)).toEqual(['pt-1', 'en-1'])
  })

  it('ordem de cadastro: en criado antes de pt devolve [en, pt]', async () => {
    seed([channel('pt-1', 'pt', '2025-01-01T00:00:00Z'), channel('en-1', 'en', '2024-01-01T00:00:00Z')])
    expect((await getYouTubePageData('s1')).channels.map((c) => c.id)).toEqual(['en-1', 'pt-1'])
  })

  it('três canais (dois pt + um en): a vitrine marcada sai em ordem de cadastro', async () => {
    seed([
      channel('pt-2', 'pt', '2026-01-01T00:00:00Z', false),
      channel('pt-1', 'pt', '2024-06-01T00:00:00Z'),
      channel('en-1', 'en', '2024-01-01T00:00:00Z'),
    ])
    expect((await getYouTubePageData('s1')).channels.map((c) => c.id)).toEqual(['en-1', 'pt-1'])
  })

  it('vídeos consultados com in(channel_id) e eq(privacy_status, public)', async () => {
    await getYouTubePageData('s1')
    const v = state.calls.find((c) => c.table === 'youtube_videos')!
    expect(v.ops).toContainEqual(['in', ['channel_id', ['pt-1', 'en-1']]])
    expect(v.ops).toContainEqual(['eq', ['privacy_status', 'public']])
    const cm = state.calls.find((c) => c.table === 'youtube_curated_comments')!
    expect(cm.ops.find(([m]) => m === 'select')![1][0]).toContain('youtube_videos!inner(')
    expect(cm.ops).toContainEqual(['eq', ['youtube_videos.privacy_status', 'public']])
    expect(cm.ops).toContainEqual(['in', ['youtube_videos.channel_id', ['pt-1', 'en-1']]])
  })

  it('comentário de vídeo unlisted não volta (nem o vídeo)', async () => {
    seed(two, { videos: [video('v9', 'pt-1', 'pt', 'unlisted'), video('v8', 'pt-1', 'pt', null)], comments: [comment('c9', 'pt-1', 'pt', 'unlisted')] })
    const d = await getYouTubePageData('s1')
    expect(d.comments.map((c) => c.id)).toEqual(['c1'])
    expect(d.videos.map((v) => v.id).sort()).toEqual(['v1', 'v2'])
  })

  it('trocar a vitrine PT de A para B → nenhum vídeo de A, inclusive fixado', async () => {
    const a = channel('pt-1', 'pt', '2024-01-01T00:00:00Z', false)
    const b = channel('pt-2', 'pt', '2026-01-01T00:00:00Z', true)
    const pinnedA = { ...video('v1', 'pt-1', 'pt'), pinned_until: new Date(Date.now() + 86_400_000).toISOString() }
    seed([a, b])
    state.tables.youtube_videos = { data: [pinnedA, video('v3', 'pt-2', 'pt')] }
    const d = await getYouTubePageData('s1')
    expect(d.channels.map((c) => c.id)).toEqual(['pt-2'])
    expect(d.videos.map((v) => v.id)).toEqual(['v3'])
  })

  it('sem vitrine: vídeos e comentários vazios sem consulta', async () => {
    seed([channel('pt-1', 'pt', '2024-01-01T00:00:00Z', false)])
    const d = await getYouTubePageData('s1')
    expect(d.videos).toEqual([])
    expect(d.comments).toEqual([])
    expect(state.calls.some((c) => c.table === 'youtube_videos' || c.table === 'youtube_curated_comments')).toBe(false)
  })

  it.each(['youtube_categories', 'youtube_curated_comments'])('erro em %s → captureMessage e vazio', async (table) => {
    const capture = vi.fn()
    state.capture = capture
    seed(two)
    state.tables[table] = { data: null, error: { message: 'boom', code: 'PGRST301' } }
    const d = await getYouTubePageData('s1')
    expect(d.videos).toEqual([])
    expect(capture).toHaveBeenCalledWith('youtube: page falhou', expect.objectContaining({ level: 'error' }))
  })

  it('erro → captureMessage e vazio', async () => {
    const capture = vi.fn()
    state.capture = capture
    seed(two)
    state.tables.youtube_videos = { data: null, error: { message: 'boom', code: 'PGRST301' } }
    const d = await getYouTubePageData('s1')
    expect(d).toEqual({ videos: [], channels: [], categories: [], comments: [], totalVideoCount: 0, totalDurationSeconds: 0 })
    expect(capture).toHaveBeenCalledWith('youtube: page falhou', expect.objectContaining({ level: 'error', extra: { code: 'PGRST301' } }))
  })
})
