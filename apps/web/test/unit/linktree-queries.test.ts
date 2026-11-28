import { describe, it, expect, vi, beforeEach } from 'vitest'

const capture = vi.fn()
vi.mock('@sentry/nextjs', () => ({ captureMessage: (...a: unknown[]) => capture(...a) }))

interface Call { table: string; eq: Array<[string, unknown]>; select: string }

function makeDb(opts: {
  channels?: Array<Record<string, unknown>>
  videosByChannel?: Record<string, Record<string, unknown> | null>
  channelsError?: { message: string; code?: string } | null
  videosError?: { message: string; code?: string } | null
  videosErrorFor?: string
}) {
  const calls: Call[] = []
  const db = {
    from: (table: string) => {
      const call: Call = { table, eq: [], select: '' }
      calls.push(call)
      const b: Record<string, unknown> = {}
      b.select = (s: string) => { call.select = s; return b }
      b.eq = (c: string, v: unknown) => { call.eq.push([c, v]); return b }
      for (const m of ['order', 'limit', 'maybeSingle', 'single']) b[m] = () => b
      b.then = (r: (v: unknown) => unknown, j: (e: unknown) => unknown) => {
        let result: unknown
        if (table === 'youtube_channels') {
          const showcaseOnly = call.eq.some(([c, v]) => c === 'showcase' && v === true)
          const rows = (opts.channels ?? []).filter((c) => !showcaseOnly || c.showcase === true)
          result = opts.channelsError ? { data: null, error: opts.channelsError } : { data: rows, error: null }
        } else if (table === 'youtube_videos') {
          const chId = call.eq.find(([c]) => c === 'channel_id')?.[1] as string
          const pub = call.eq.some(([c, v]) => c === 'privacy_status' && v === 'public')
          const row = pub ? opts.videosByChannel?.[chId] ?? null : { title: 'PRIVADO', youtube_video_id: 'x', published_at: 'z' }
          result = opts.videosError || opts.videosErrorFor === chId ? { data: null, error: opts.videosError ?? { message: 'x', code: 'XX' } } : { data: row, error: null }
        } else {
          result = { data: [], error: null }
        }
        return Promise.resolve(result).then(r, j)
      }
      return b
    },
  }
  return { db, calls }
}

const vid = (id: string) => ({ title: `t-${id}`, duration: '1:00', published_at: '2026-01-01T00:00:00Z', view_count: 5, youtube_video_id: id })
const CHS = [
  { id: 'ch-pt', locale: 'pt', created_at: '2025-01-01T00:00:00Z', showcase: true, handle: '@pt' },
  { id: 'ch-en', locale: 'en', created_at: '2025-01-02T00:00:00Z', showcase: true, handle: 'en' },
  { id: 'ch-old', locale: 'pt', created_at: '2024-01-01T00:00:00Z', showcase: false, handle: 'velho' },
]

async function load(db: unknown) {
  vi.resetModules()
  capture.mockClear()
  vi.doMock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: () => db }))
  return import('../../src/app/go/linktree/_lib/queries')
}

describe('linktree queries (canal vitrine)', () => {
  beforeEach(() => vi.resetModules())

  it('getLatestVideos devolve pt e en de cada canal vitrine, só public', async () => {
    const { db, calls } = makeDb({ channels: CHS, videosByChannel: { 'ch-pt': vid('p1'), 'ch-en': vid('e1') } })
    const { getLatestVideos } = await load(db)
    const r = await getLatestVideos('s1')
    expect(r.pt?.youtubeVideoId).toBe('p1')
    expect(r.pt?.channelHandle).toBe('@pt')
    expect(r.en?.youtubeVideoId).toBe('e1')
    const vcalls = calls.filter((c) => c.table === 'youtube_videos')
    expect(vcalls).toHaveLength(2)
    for (const c of vcalls) {
      expect(c.eq).toContainEqual(['site_id', 's1'])
      expect(c.eq).toContainEqual(['is_hidden', false])
      expect(c.eq).toContainEqual(['privacy_status', 'public'])
    }
    expect(vcalls.map((c) => c.eq.find(([k]) => k === 'channel_id')?.[1]).sort()).toEqual(['ch-en', 'ch-pt'])
    const chCall = calls.find((c) => c.table === 'youtube_channels')!
    expect(chCall.eq).toContainEqual(['showcase', true])
    expect(chCall.eq).toContainEqual(['site_id', 's1'])
  })

  it('idioma sem vitrine → null, sem consulta de vídeo para ele', async () => {
    const { db, calls } = makeDb({ channels: [CHS[0], { ...CHS[1], showcase: false }], videosByChannel: { 'ch-pt': vid('p1'), 'ch-en': vid('e1') } })
    const { getLatestVideos } = await load(db)
    const r = await getLatestVideos('s1')
    expect(r.en).toBeNull()
    expect(r.pt?.youtubeVideoId).toBe('p1')
    expect(calls.filter((c) => c.table === 'youtube_videos')).toHaveLength(1)
  })

  it('canal vitrine sem vídeo público → null daquele idioma, o outro segue', async () => {
    const { db } = makeDb({ channels: CHS, videosByChannel: { 'ch-pt': null, 'ch-en': vid('e1') } })
    const { getLatestVideos } = await load(db)
    const r = await getLatestVideos('s1')
    expect(r.pt).toBeNull()
    expect(r.en?.youtubeVideoId).toBe('e1')
  })

  it('erro de leitura → tudo null, Sentry com error, e não é guardado (2ª chamada consulta de novo)', async () => {
    const { db, calls } = makeDb({ channelsError: { message: 'boom', code: '42P01' } })
    const { getLatestVideos } = await load(db)
    expect(await getLatestVideos('s1')).toEqual({ pt: null, en: null })
    expect(await getLatestVideos('s1')).toEqual({ pt: null, en: null })
    expect(calls.filter((c) => c.table === 'youtube_channels')).toHaveLength(2)
    expect(capture).toHaveBeenCalledTimes(2)
    expect(capture.mock.calls[0][1]).toMatchObject({ level: 'error', extra: { code: '42P01' } })
  })

  it('erro só no vídeo de um idioma não zera o outro (1 Sentry)', async () => {
    const { db } = makeDb({ channels: CHS, videosByChannel: { 'ch-pt': vid('p1'), 'ch-en': vid('e1') }, videosErrorFor: 'ch-en' })
    const { getLatestVideos } = await load(db)
    const r = await getLatestVideos('s1')
    expect(r.pt?.youtubeVideoId).toBe('p1')
    expect(r.en).toBeNull()
    expect(capture).toHaveBeenCalledTimes(1)
  })

  it('handle nulo no canal → channelHandle vazio, nunca "null"', async () => {
    const { db } = makeDb({ channels: [{ ...CHS[0], handle: null }], videosByChannel: { 'ch-pt': vid('p1') } })
    const { getLatestVideos } = await load(db)
    expect((await getLatestVideos('s1')).pt?.channelHandle).toBe('')
  })

  it('pickLatestVideo escolhe pelo publishedAt, não pelo idioma', async () => {
    const { db } = makeDb({})
    const { pickLatestVideo } = await load(db)
    const v = (id: string, publishedAt: string) => ({ title: id, duration: '1:00', publishedAt, viewCount: 1, channelHandle: 'h', youtubeVideoId: id })
    expect(pickLatestVideo({ pt: v('p', '2026-11-01T00:00:00Z'), en: v('e', '2026-11-20T00:00:00Z') })?.youtubeVideoId).toBe('e')
    expect(pickLatestVideo({ pt: v('p', '2026-11-20T00:00:00Z'), en: v('e', '2026-11-01T00:00:00Z') })?.youtubeVideoId).toBe('p')
    expect(pickLatestVideo({ pt: null, en: v('e', '2026-11-01T00:00:00Z') })?.youtubeVideoId).toBe('e')
    expect(pickLatestVideo({ pt: null, en: null })).toBeNull()
  })

  it('erro na consulta de vídeo também vai ao Sentry e devolve vazio', async () => {
    const { db } = makeDb({ channels: CHS, videosError: { message: 'x', code: 'XX' } })
    const { getLatestVideos } = await load(db)
    expect(await getLatestVideos('s1')).toEqual({ pt: null, en: null })
    expect(capture).toHaveBeenCalledTimes(1)
  })

  it('getSocialProfiles: perfis do YouTube só dos canais showcase', async () => {
    const { db, calls } = makeDb({ channels: CHS })
    const { getSocialProfiles } = await load(db)
    const r = await getSocialProfiles('s1')
    const yt = r.filter((p) => p.platform === 'youtube').map((p) => p.handle).sort()
    expect(yt).toEqual(['en', 'pt'])
    expect(calls.find((c) => c.table === 'youtube_channels')!.eq).toContainEqual(['showcase', true])
  })

  it("handle '@x' e 'x' → https://youtube.com/@x, sem duplicar", async () => {
    const chs = [
      { id: 'a', locale: 'pt', showcase: true, handle: '@x' },
      { id: 'b', locale: 'en', showcase: true, handle: 'x' },
      { id: 'c', locale: 'en', showcase: true, handle: 'y' },
    ]
    const { db } = makeDb({ channels: chs })
    const { getSocialProfiles } = await load(db)
    const yt = (await getSocialProfiles('s1')).filter((p) => p.platform === 'youtube')
    expect(yt.map((p) => p.url)).toEqual(['https://youtube.com/@x', 'https://youtube.com/@y'])
  })

  it('getYouTubeChannels filtra showcase', async () => {
    const { db, calls } = makeDb({ channels: CHS })
    const { getYouTubeChannels } = await load(db)
    const r = await getYouTubeChannels('s1')
    expect(r.map((c) => c.handle).sort()).toEqual(['@pt', 'en'])
    expect(calls.find((c) => c.table === 'youtube_channels')!.eq).toContainEqual(['showcase', true])
  })
})
