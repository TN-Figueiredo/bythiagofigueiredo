import { describe, it, expect, vi, beforeEach } from 'vitest'

const Sentry = vi.hoisted(() => ({ captureMessage: vi.fn(), captureException: vi.fn() }))
vi.mock('@sentry/nextjs', () => Sentry)

beforeEach(() => Sentry.captureMessage.mockClear())

describe('getFeaturedPost', () => {
  beforeEach(() => vi.resetModules())

  it('returns null when no data comes back', async () => {
    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({
        from: () => makeListBuilder({ data: null, error: null }),
      }),
    }))

    const { getFeaturedPost } = await import('../../../lib/home/queries')
    expect(await getFeaturedPost('s1', 'pt-BR')).toBeNull()
  })

  it('returns null when featured query returns no match and fallback is empty', async () => {
    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({
        from: () => makeListBuilder({ data: null, error: { code: 'PGRST116', message: 'no rows' } }),
      }),
    }))

    const { getFeaturedPost } = await import('../../../lib/home/queries')
    expect(await getFeaturedPost('s1', 'pt-BR')).toBeNull()
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1)
  })

  it('maps a full row correctly to HomePost shape', async () => {
    const row = makeTranslationRow({
      slug: 'hello-world',
      locale: 'pt-BR',
      title: 'Olá Mundo',
      excerpt: 'Um post incrível',
      reading_time_min: 5,
      cover_image_url: 'https://cdn.test/img.jpg',
      blog_posts: {
        id: 'post-1',
        published_at: '2026-01-01T00:00:00Z',
        category: 'tech',
        is_featured: true,
        status: 'published',
      },
    })

    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({
        from: () => makeListBuilder({ data: row, error: null }),
      }),
    }))

    const { getFeaturedPost } = await import('../../../lib/home/queries')
    const post = await getFeaturedPost('s1', 'pt-BR')

    expect(post).not.toBeNull()
    expect(post?.id).toBe('post-1')
    expect(post?.slug).toBe('hello-world')
    expect(post?.locale).toBe('pt-BR')
    expect(post?.title).toBe('Olá Mundo')
    expect(post?.excerpt).toBe('Um post incrível')
    expect(post?.publishedAt).toBe('2026-01-01T00:00:00Z')
    expect(post?.category).toBe('tech')
    expect(post?.readingTimeMin).toBe(5)
    expect(post?.coverImageUrl).toBe('https://cdn.test/img.jpg')
    expect(post?.isFeatured).toBe(true)
  })
})

describe('getLatestPosts', () => {
  beforeEach(() => vi.resetModules())

  it('returns an array of mapped HomePosts', async () => {
    const rows = [
      makeTranslationRow({
        slug: 'post-a',
        locale: 'en',
        title: 'Post A',
        excerpt: 'Excerpt A',
        reading_time_min: 3,
        cover_image_url: null,
        blog_posts: {
          id: 'id-a',
          published_at: '2026-03-01T00:00:00Z',
          category: 'life',
          is_featured: false,
          status: 'published',
        },
      }),
      makeTranslationRow({
        slug: 'post-b',
        locale: 'en',
        title: 'Post B',
        excerpt: null,
        reading_time_min: 7,
        cover_image_url: 'https://cdn.test/b.jpg',
        blog_posts: {
          id: 'id-b',
          published_at: '2026-02-01T00:00:00Z',
          category: null,
          is_featured: false,
          status: 'published',
        },
      }),
    ]

    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({
        from: () => makeListBuilder({ data: rows, error: null }),
      }),
    }))

    const { getLatestPosts } = await import('../../../lib/home/queries')
    const posts = await getLatestPosts('s1', 'en')

    expect(posts).toHaveLength(2)
    expect(posts[0].id).toBe('id-a')
    expect(posts[1].id).toBe('id-b')
    expect(posts[1].coverImageUrl).toBe('https://cdn.test/b.jpg')
    expect(posts[1].category).toBeNull()
  })

  it('returns empty array when data is null', async () => {
    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({
        from: () => makeListBuilder({ data: null, error: null }),
      }),
    }))

    const { getLatestPosts } = await import('../../../lib/home/queries')
    expect(await getLatestPosts('s1', 'pt-BR')).toEqual([])
  })

  it('returns [] and reports to Sentry when supabase returns an error', async () => {
    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({
        from: () =>
          makeListBuilder({
            data: null,
            error: { message: 'connection refused', code: '08000', details: '', hint: '' },
          }),
      }),
    }))

    const { getLatestPosts } = await import('../../../lib/home/queries')
    expect(await getLatestPosts('s1', 'en')).toEqual([])
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1)
  })
})

describe('getNewslettersForLocale', () => {
  beforeEach(() => vi.resetModules())

  it('returns empty array when supabase returns an error', async () => {
    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({
        from: () =>
          makeListBuilder({
            data: null,
            error: { message: 'table not found', code: '42P01', details: '', hint: '' },
          }),
      }),
    }))

    const { getNewslettersForLocale } = await import('../../../lib/home/queries')
    expect(await getNewslettersForLocale('pt-BR')).toEqual([])
  })

  it('returns empty array when data is null without error', async () => {
    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({
        from: () => makeListBuilder({ data: null, error: null }),
      }),
    }))

    const { getNewslettersForLocale } = await import('../../../lib/home/queries')
    expect(await getNewslettersForLocale('pt-BR')).toEqual([])
  })

  it('returns newsletters mapped from data rows', async () => {
    const newsletters = [
      {
        id: 'nl-1',
        locale: 'pt-BR',
        name: 'Tech Semanal',
        tagline: 'As melhores novidades',
        cadence_label: 'weekly',
        color: '#4F46E5',
      },
      {
        id: 'nl-2',
        locale: 'pt-BR',
        name: 'Vida & Código',
        tagline: null,
        cadence_label: 'monthly',
        color: '#10B981',
      },
    ]

    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({
        from: () => makeListBuilder({ data: newsletters, error: null }),
      }),
    }))

    const { getNewslettersForLocale } = await import('../../../lib/home/queries')
    const result = await getNewslettersForLocale('pt-BR')

    expect(result).toHaveLength(2)
    expect(result[0].id).toBe('nl-1')
    expect(result[0].name).toBe('Tech Semanal')
    expect(result[0].tagline).toBe('As melhores novidades')
    expect(result[0].cadence).toBe('weekly')
    expect(result[0].color).toBe('#4F46E5')
    expect(result[1].tagline).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface BlogPostRow {
  id: string
  published_at: string
  category: string | null
  is_featured: boolean
  status: string
}

interface TranslationRowInput {
  slug: string
  locale: string
  title: string
  excerpt: string | null
  reading_time_min: number
  cover_image_url: string | null
  blog_posts: BlogPostRow | null
}

function makeTranslationRow(input: TranslationRowInput): TranslationRowInput {
  return input
}

function makeListBuilder(result: { data: unknown; error: unknown }) {
  const builder: Record<string, unknown> = {}
  const passthrough = () => builder
  for (const m of [
    'select', 'eq', 'in', 'lte', 'gte', 'not', 'is', 'order', 'limit', 'range', 'single', 'maybeSingle',
  ]) {
    builder[m] = passthrough
  }
  builder.then = (
    resolve: (v: { data: unknown; error: unknown }) => unknown,
    reject: (e: unknown) => unknown,
  ) => Promise.resolve(result).then(resolve, reject)
  return builder
}

describe('getSubscriberCount (cacheado, recebe siteId)', () => {
  beforeEach(() => vi.resetModules())

  it('filtra pelo siteId recebido e devolve a contagem', async () => {
    const eq = vi.fn()
    const builder: Record<string, unknown> = {}
    builder.select = vi.fn(() => builder)
    builder.eq = eq.mockImplementation(() => builder)
    Object.assign(builder, { then: (r: (v: unknown) => unknown) => r({ count: 42, error: null }) })
    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({ from: () => builder }),
    }))
    const { getSubscriberCount } = await import('../../../lib/home/queries')
    expect(await getSubscriberCount('site-9')).toBe(42)
    expect(eq).toHaveBeenCalledWith('site_id', 'site-9')
    expect(eq).toHaveBeenCalledWith('status', 'confirmed')
  })

  it('devolve 0 em erro', async () => {
    const builder: Record<string, unknown> = {}
    builder.select = vi.fn(() => builder)
    builder.eq = vi.fn(() => builder)
    Object.assign(builder, { then: (r: (v: unknown) => unknown) => r({ count: null, error: { message: 'x' } }) })
    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({ from: () => builder }),
    }))
    const { getSubscriberCount } = await import('../../../lib/home/queries')
    expect(await getSubscriberCount('site-9')).toBe(0)
  })
})

describe('getTagGroups', () => {
  beforeEach(() => vi.resetModules())

  it('junta tags do topo e posts de cada tag, descartando tags sem post', async () => {
    const tagRows = [
      { id: 't1', name: 'A', slug: 'a', color: '#111', color_dark: null, sort_order: 1 },
      { id: 't2', name: 'B', slug: 'b', color: '#222', color_dark: null, sort_order: 2 },
    ]
    const postRow = makeTranslationRow({
      slug: 'p', locale: 'pt-BR', title: 'P', excerpt: 'e', reading_time_min: 1, cover_image_url: null,
      blog_posts: { id: 'post-1', published_at: '2026-01-01T00:00:00Z', category: 'c', is_featured: false, status: 'published' },
    })
    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({
        from: (table: string) => {
          if (table === 'blog_tags') return makeListBuilder({ data: tagRows, error: null })
          if (table === 'blog_posts') return makeListBuilder({ data: [{ tag_id: 't1' }, { tag_id: 't2' }], error: null })
          return makeListBuilder({ data: [postRow], error: null })
        },
      }),
    }))
    const { getTagGroups } = await import('../../../lib/home/queries')
    const groups = await getTagGroups('site-1', 'pt-BR', 4, 2)
    expect(groups.map((g) => g.tag.id)).toEqual(['t1', 't2'])
    expect(groups.every((g) => g.posts.length === 1)).toBe(true)
  })

  it('descarta grupos sem post', async () => {
    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({
        from: (table: string) =>
          table === 'blog_tags'
            ? makeListBuilder({ data: [{ id: 't1', name: 'A', slug: 'a', color: '#111', color_dark: null, sort_order: 1 }], error: null })
            : table === 'blog_posts'
              ? makeListBuilder({ data: [{ tag_id: 't1' }], error: null })
              : makeListBuilder({ data: [], error: null }),
      }),
    }))
    const { getTagGroups } = await import('../../../lib/home/queries')
    expect(await getTagGroups('site-1', 'pt-BR', 4, 2)).toEqual([])
  })
})

// unstable_cache real guarda só resolução (rejeição não vira entrada). O stub do
// vitest não guarda nada, então aqui o mock imita a regra para provar que o
// erro de consulta não é cacheado: 2ª chamada consulta de novo.
function mockMemoizingCache() {
  vi.doMock('next/cache', () => ({
    unstable_cache: <A extends unknown[], R>(fn: (...a: A) => Promise<R>) => {
      const memo = new Map<string, R>()
      return async (...args: A): Promise<R> => {
        const k = JSON.stringify(args)
        if (memo.has(k)) return memo.get(k) as R
        const v = await fn(...args)
        memo.set(k, v)
        return v
      }
    },
    revalidateTag: vi.fn(),
  }))
}

describe('erro de consulta não é cacheado (H5)', () => {
  beforeEach(() => vi.resetModules())

  it('getNewslettersForLocale: pede cadence_label (coluna real), nunca cadence', async () => {
    let selected = ''
    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({
        from: () => {
          const b: Record<string, unknown> = {}
          b.select = (cols: string) => { selected = cols; return b }
          b.eq = () => b
          b.order = () => b
          b.then = (r: (v: unknown) => unknown) =>
            r(/\bcadence\b/.test(selected)
              ? { data: null, error: { code: '42703', message: 'column cadence does not exist' } }
              : { data: [{ id: 'n1', cadence_label: 'semanal', name: 'N', tagline: null, color: '#fff', slug: 's', locale: 'pt-BR' }], error: null })
          return b
        },
      }),
    }))
    const { getNewslettersForLocale } = await import('../../../lib/home/queries')
    const r = await getNewslettersForLocale('pt-BR')
    expect(selected.split(',').map((c) => c.trim())).toContain('cadence_label')
    expect(r[0].cadence).toBe('semanal')
  })

  it('getNewslettersForLocale: erro vai ao Sentry, devolve [] e a 2ª chamada consulta de novo', async () => {
    mockMemoizingCache()
    const capture = vi.fn()
    vi.doMock('@sentry/nextjs', () => ({ captureException: capture }))
    let calls = 0
    let result: { data: unknown; error: unknown } = { data: null, error: { message: 'boom' } }
    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({
        from: () => {
          calls++
          return makeListBuilder(result)
        },
      }),
    }))
    const { getNewslettersForLocale } = await import('../../../lib/home/queries')
    expect(await getNewslettersForLocale('pt-BR')).toEqual([])
    expect(capture).toHaveBeenCalledTimes(1)
    result = { data: [{ id: 'n1', cadence_label: 'x', name: 'N', tagline: null, color: '#fff', slug: 's', locale: 'pt-BR' }], error: null }
    expect(await getNewslettersForLocale('pt-BR')).toHaveLength(1)
    expect(calls).toBe(2)
  })

  it('getSubscriberCount: erro devolve 0, vai ao Sentry e a 2ª chamada consulta de novo', async () => {
    mockMemoizingCache()
    const capture = vi.fn()
    vi.doMock('@sentry/nextjs', () => ({ captureException: capture }))
    let calls = 0
    let result: { count: number | null; error: unknown } = { count: null, error: { message: 'boom' } }
    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({
        from: () => {
          calls++
          const b: Record<string, unknown> = {}
          b.select = () => b
          b.eq = () => b
          b.then = (r: (v: unknown) => unknown) => r(result)
          return b
        },
      }),
    }))
    const { getSubscriberCount } = await import('../../../lib/home/queries')
    expect(await getSubscriberCount('site-1')).toBe(0)
    expect(capture).toHaveBeenCalledTimes(1)
    result = { count: 7, error: null }
    expect(await getSubscriberCount('site-1')).toBe(7)
    expect(calls).toBe(2)
    expect(await getSubscriberCount('site-1')).toBe(7)
    expect(calls).toBe(2)
  })

  it('getTagGroups: erro em blog_tags devolve [] e a 2ª chamada consulta de novo', async () => {
    mockMemoizingCache()
    const capture = vi.fn()
    vi.doMock('@sentry/nextjs', () => ({ captureException: capture }))
    let calls = 0
    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({
        from: () => {
          calls++
          return makeListBuilder({ data: null, error: { message: 'boom' } })
        },
      }),
    }))
    const { getTagGroups } = await import('../../../lib/home/queries')
    expect(await getTagGroups('site-1', 'pt-BR')).toEqual([])
    expect(await getTagGroups('site-1', 'pt-BR')).toEqual([])
    expect(calls).toBe(2)
    expect(capture).toHaveBeenCalledTimes(2)
  })
})

// ── T12: leitores do YouTube da home (vitrine, só público, erro vai ao Sentry) ──

interface Call { table: string; eq: Array<[string, unknown]>; gt: Array<[string, unknown]> }

function makeYoutubeDb(opts: {
  channels?: unknown[]
  videos?: unknown[]
  count?: number
  error?: { message: string; code?: string } | null
  videosError?: { message: string; code?: string } | null
}) {
  const calls: Call[] = []
  const db = {
    from: (table: string) => {
      const call: Call = { table, eq: [], gt: [] }
      calls.push(call)
      const b: Record<string, unknown> = {}
      b.select = () => b
      b.eq = (c: string, v: unknown) => { call.eq.push([c, v]); return b }
      b.gt = (c: string, v: unknown) => { call.gt.push([c, v]); return b }
      for (const m of ['order', 'limit', 'in']) b[m] = () => b
      b.then = (r: (v: unknown) => unknown, j: (e: unknown) => unknown) => {
        const isCount = table === 'youtube_videos' && opts.count !== undefined
        const result = opts.error || (opts.videosError && table === 'youtube_videos')
          ? { data: null, count: null, error: opts.error ?? opts.videosError }
          : table === 'youtube_channels'
            ? { data: opts.channels ?? [], error: null }
            : { data: opts.videos ?? [], count: isCount ? opts.count : null, error: null }
        return Promise.resolve(result).then(r, j)
      }
      return b
    },
  }
  return { db, calls }
}

const SHOWN = [
  { id: 'ch-pt', locale: 'pt', created_at: '2025-01-01T00:00:00Z', showcase: true },
  { id: 'ch-en', locale: 'en', created_at: '2025-01-02T00:00:00Z', showcase: false },
]

const videoRow = (pinnedUntil: string | null = null) => ({
  id: 'v1', youtube_video_id: 'yt1', title: 'T', description: 'd', thumbnail_url: null, duration: 'PT1M',
  view_count: 1, published_at: '2026-01-01T00:00:00Z', pinned_until: pinnedUntil,
  youtube_channels: { locale: 'pt', handle: '@x' }, youtube_categories: null,
})

describe('leitores YouTube da home: vitrine e só vídeo público (H3 + H1)', () => {
  beforeEach(() => vi.resetModules())

  async function load(db: unknown, capture = vi.fn()) {
    mockMemoizingCache()
    vi.doMock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: capture }))
    vi.doMock('../../../lib/supabase/service', () => ({ getSupabaseServiceClient: () => db }))
    return { mod: await import('../../../lib/home/queries'), capture }
  }

  it('getHomeVideos filtra privacy_status=public', async () => {
    const { db, calls } = makeYoutubeDb({ channels: SHOWN, videos: [videoRow()] })
    const { mod } = await load(db)
    expect(await mod.getHomeVideos('s1', 'pt-BR')).toHaveLength(1)
    const v = calls.find(c => c.table === 'youtube_videos')!
    expect(v.eq).toContainEqual(['privacy_status', 'public'])
    expect(v.eq).toContainEqual(['channel_id', 'ch-pt'])
  })

  it('getWeeklyPick: ramo pinned e fallback filtram public (vídeo fixado unlisted não volta)', async () => {
    const { db, calls } = makeYoutubeDb({ channels: SHOWN, videos: [] })
    const { mod } = await load(db)
    expect(await mod.getWeeklyPick('s1', 'pt-BR')).toBeNull()
    const vids = calls.filter(c => c.table === 'youtube_videos')
    expect(vids).toHaveLength(2)
    for (const c of vids) expect(c.eq).toContainEqual(['privacy_status', 'public'])
  })

  it('getVideoCount filtra public', async () => {
    const { db, calls } = makeYoutubeDb({ channels: SHOWN, count: 4 })
    const { mod } = await load(db)
    expect(await mod.getVideoCount('s1', 'pt-BR')).toBe(4)
    const v = calls.find(c => c.table === 'youtube_videos')!
    expect(v.eq).toContainEqual(['privacy_status', 'public'])
  })

  it('vitrine PT sem vídeos → [], null, 0', async () => {
    const { db, calls } = makeYoutubeDb({ channels: [{ ...SHOWN[0], showcase: false }, SHOWN[1]] })
    const { mod } = await load(db)
    expect(await mod.getHomeVideos('s1', 'pt-BR')).toEqual([])
    expect(await mod.getWeeklyPick('s1', 'pt-BR')).toBeNull()
    expect(await mod.getVideoCount('s1', 'pt-BR')).toBe(0)
    expect(calls.some(c => c.table === 'youtube_videos')).toBe(false)
  })

  it('erro do cliente em duas chamadas seguidas → 2 consultas e 2 captureMessage', async () => {
    const { db, calls } = makeYoutubeDb({ error: { message: 'boom', code: 'PGRST301' } })
    const { mod, capture } = await load(db)
    expect(await mod.getHomeVideos('s1', 'pt-BR')).toEqual([])
    expect(await mod.getHomeVideos('s1', 'pt-BR')).toEqual([])
    expect(calls.filter(c => c.table === 'youtube_channels')).toHaveLength(2)
    expect(capture).toHaveBeenCalledTimes(2)
  })

  it('getHomeChannels só devolve canais showcase', async () => {
    const rows = SHOWN.map(c => ({ ...c, handle: `@${c.id}`, name: c.id, subscriber_count: 1, thumbnail_url: null, schedule_label: null, sync_schedules: null }))
    const { db } = makeYoutubeDb({ channels: rows })
    const { mod } = await load(db)
    const out = await mod.getHomeChannels('s1')
    expect(out.map(c => c.id)).toEqual(['ch-pt'])
  })

  it('captureMessage recebe extra.code = PGRST301', async () => {
    const { db } = makeYoutubeDb({ error: { message: 'boom', code: 'PGRST301' } })
    const { mod, capture } = await load(db)
    await mod.getVideoCount('s1', 'pt-BR')
    expect(capture).toHaveBeenCalledWith('home: getVideoCount falhou', expect.objectContaining({
      level: 'error', tags: { component: 'reader-guard', leitor: 'home: getVideoCount' }, extra: { code: 'PGRST301' },
    }))
  })

  it('getWeeklyPick: erro no ramo pinned → null, captureMessage e sem consulta de fallback', async () => {
    const { db, calls } = makeYoutubeDb({ channels: SHOWN, videosError: { message: 'boom', code: 'PGRST301' } })
    const { mod, capture } = await load(db)
    expect(await mod.getWeeklyPick('s1', 'pt-BR')).toBeNull()
    expect(calls.filter(c => c.table === 'youtube_videos')).toHaveLength(1)
    expect(capture).toHaveBeenCalledWith('home: getWeeklyPick falhou', expect.objectContaining({ level: 'error', extra: { code: 'PGRST301' } }))
  })
})

// ── H4 T2: contrato de erro do destaque e dos últimos posts ──

describe('getFeaturedPost / getLatestPosts: contrato de erro (H4 T2)', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.doMock('@sentry/nextjs', () => Sentry)
  })

  const row = {
    slug: 's', locale: 'pt-BR', title: 'T', excerpt: null, reading_time_min: 3, cover_image_url: null,
    blog_posts: { id: 'p1', published_at: '2026-01-01T00:00:00Z', category: null, is_featured: false, status: 'published', cover_image_url: null, blog_tags: null },
  }

  /** Builder: `maybeSingle` (destaque) e `await` (lista) leem filas separadas. */
  function dbWith(single: { data: unknown; error: unknown }, list: { data: unknown; error: unknown }, counter: { n: number }) {
    return {
      getSupabaseServiceClient: () => ({
        from: () => {
          counter.n++
          const b: Record<string, unknown> = {}
          for (const m of ['select', 'eq', 'lte', 'order', 'limit']) b[m] = () => b
          b.maybeSingle = () => Promise.resolve(single)
          b.then = (r: (v: unknown) => unknown, j: (e: unknown) => unknown) => Promise.resolve(list).then(r, j)
          return b
        },
      }),
    }
  }

  it('(a) zero destaque + 1 publicado → devolve o publicado, sem Sentry', async () => {
    mockMemoizingCache()
    const c = { n: 0 }
    vi.doMock('../../../lib/supabase/service', () => dbWith({ data: null, error: null }, { data: [row], error: null }, c))
    const { getFeaturedPost } = await import('../../../lib/home/queries')
    expect((await getFeaturedPost('s1', 'pt-BR'))?.slug).toBe('s')
    expect(Sentry.captureMessage).not.toHaveBeenCalled()
  })

  it('(b) erro na 1ª consulta do destaque → null e Sentry 1 vez', async () => {
    mockMemoizingCache()
    const c = { n: 0 }
    vi.doMock('../../../lib/supabase/service', () => dbWith({ data: null, error: { message: 'boom', code: 'PGRST301' } }, { data: [row], error: null }, c))
    const { getFeaturedPost } = await import('../../../lib/home/queries')
    expect(await getFeaturedPost('s1', 'pt-BR')).toBeNull()
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1)
    expect(Sentry.captureMessage).toHaveBeenCalledWith('home: getFeaturedPost falhou', expect.objectContaining({
      tags: { component: 'reader-guard', leitor: 'home: getFeaturedPost' }, extra: { code: 'PGRST301' },
    }))
  })

  it('(b2) 0 linhas + fallback com erro → null, Sentry 1 vez, 2ª chamada consulta de novo', async () => {
    mockMemoizingCache()
    const c = { n: 0 }
    vi.doMock('../../../lib/supabase/service', () => dbWith({ data: null, error: null }, { data: null, error: { message: 'boom', code: '08000' } }, c))
    const { getFeaturedPost } = await import('../../../lib/home/queries')
    expect(await getFeaturedPost('s1', 'pt-BR')).toBeNull()
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1)
    expect(await getFeaturedPost('s1', 'pt-BR')).toBeNull()
    expect(c.n).toBe(4)
  })

  it('(c) getLatestPosts com erro → [] e Sentry', async () => {
    mockMemoizingCache()
    const c = { n: 0 }
    vi.doMock('../../../lib/supabase/service', () => dbWith({ data: null, error: null }, { data: null, error: { message: 'boom', code: '08000' } }, c))
    const { getLatestPosts } = await import('../../../lib/home/queries')
    expect(await getLatestPosts('s1', 'pt-BR')).toEqual([])
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1)
    expect(Sentry.captureMessage).toHaveBeenCalledWith('home: getLatestPosts falhou', expect.objectContaining({
      tags: { component: 'reader-guard', leitor: 'home: getLatestPosts' }, extra: { code: '08000' },
    }))
  })

  it('(d) cache que grava só no resolve: 2 chamadas com erro → 2 consultas', async () => {
    mockMemoizingCache()
    const c = { n: 0 }
    vi.doMock('../../../lib/supabase/service', () => dbWith({ data: null, error: null }, { data: null, error: { message: 'boom', code: '08000' } }, c))
    const { getLatestPosts } = await import('../../../lib/home/queries')
    await getLatestPosts('s1', 'pt-BR')
    await getLatestPosts('s1', 'pt-BR')
    expect(c.n).toBe(2)
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(2)
  })
})

describe('getFeaturedPost / getLatestPosts: filtro por site (H4 T13, Phil I1)', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.doMock('@sentry/nextjs', () => Sentry)
  })

  function spyDb(eqs: Array<[string, unknown]>, counter: { n: number }) {
    return {
      getSupabaseServiceClient: () => ({
        from: () => {
          counter.n++
          const b: Record<string, unknown> = {}
          for (const m of ['select', 'lte', 'order', 'limit']) b[m] = () => b
          b.eq = (col: string, v: unknown) => { eqs.push([col, v]); return b }
          b.maybeSingle = () => Promise.resolve({ data: null, error: null })
          b.single = () => Promise.resolve({ data: { view_count: 99 }, error: null })
          b.then = (r: (v: unknown) => unknown, j: (e: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(r, j)
          return b
        },
      }),
    }
  }

  it('destaque (2 consultas) e recentes filtram blog_posts.site_id', async () => {
    mockMemoizingCache()
    const eqs: Array<[string, unknown]> = []
    vi.doMock('../../../lib/supabase/service', () => spyDb(eqs, { n: 0 }))
    const { getFeaturedPost, getLatestPosts } = await import('../../../lib/home/queries')
    await getFeaturedPost('s1', 'pt-BR')
    expect(eqs.filter(([c, v]) => c === 'blog_posts.site_id' && v === 's1')).toHaveLength(2)
    eqs.length = 0
    await getLatestPosts('s1', 'pt-BR', 7)
    expect(eqs.filter(([c, v]) => c === 'blog_posts.site_id' && v === 's1')).toHaveLength(1)
  })

  it('getMostReadPosts filtra site na consulta do máximo e na do ranking', async () => {
    mockMemoizingCache()
    const eqs: Array<[string, unknown]> = []
    vi.doMock('../../../lib/supabase/service', () => spyDb(eqs, { n: 0 }))
    const { getMostReadPosts } = await import('../../../lib/home/queries')
    await getMostReadPosts('s1', 'pt-BR', 5)
    expect(eqs).toContainEqual(['site_id', 's1'])
    expect(eqs).toContainEqual(['blog_posts.site_id', 's1'])
  })

  it('siteId diferente não compartilha entrada de cache', async () => {
    mockMemoizingCache()
    const c = { n: 0 }
    vi.doMock('../../../lib/supabase/service', () => spyDb([], c))
    const { getFeaturedPost, getLatestPosts } = await import('../../../lib/home/queries')
    await getLatestPosts('s1', 'pt-BR', 7)
    await getLatestPosts('s2', 'pt-BR', 7)
    expect(c.n).toBe(2)
    c.n = 0
    await getFeaturedPost('s1', 'pt-BR')
    await getFeaturedPost('s2', 'pt-BR')
    expect(c.n).toBe(4)
  })
})

describe('getFeaturedPost / getLatestPosts: ordenam a lista, não a tabela embutida (H4 I1)', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.doMock('@sentry/nextjs', () => Sentry)
  })

  it('as três consultas pedem published_at decrescente, com post_id de desempate', async () => {
    mockMemoizingCache()
    const orders: unknown[][] = []
    vi.doMock('../../../lib/supabase/service', () => ({
      getSupabaseServiceClient: () => ({
        from: () => {
          const b: Record<string, unknown> = {}
          for (const m of ['select', 'eq', 'lte', 'limit']) b[m] = () => b
          b.order = (...args: unknown[]) => { orders.push(args); return b }
          b.maybeSingle = () => Promise.resolve({ data: null, error: null })
          b.then = (r: (v: unknown) => unknown, j: (e: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(r, j)
          return b
        },
      }),
    }))
    const { getFeaturedPost, getLatestPosts } = await import('../../../lib/home/queries')
    await getFeaturedPost('s1', 'pt-BR')
    await getLatestPosts('s1', 'pt-BR', 7)
    const byPostDate = ['blog_posts(published_at)', { ascending: false }]
    const tieBreak = ['post_id', { ascending: false }]
    expect(orders).toEqual([byPostDate, tieBreak, byPostDate, tieBreak, byPostDate, tieBreak])
  })
})
