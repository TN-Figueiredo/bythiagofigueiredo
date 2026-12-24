// "Publicar agora" com a publishSocialPost real: banco em memória, provedores falsos, sem rede.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fakeSiteDb, type Row } from '../../helpers/fake-site-db'

const SITE = '00000000-0000-4000-a000-00000000000a'
const POST = '00000000-0000-4000-a000-0000000000a2'

const h = vi.hoisted(() => ({
  client: vi.fn(),
  publish: vi.fn(),
  multi: vi.fn(),
  refresh: vi.fn(),
  link: vi.fn(),
  tasks: [] as unknown[],
}))

vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: h.client }))
vi.mock('next/server', async (original) => ({
  ...(await original<typeof import('next/server')>()),
  after: (p: unknown) => h.tasks.push(p),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({
  getSiteContext: vi.fn(async () => ({ siteId: SITE, orgId: 'org-1', defaultLocale: 'pt-BR' })),
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: vi.fn().mockResolvedValue({ ok: true, user: { id: 'user-a' } }),
}))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))

// Provedor, renderização e upload falsos: nada sai da máquina.
vi.mock('@tn-figueiredo/social/providers/meta', () => ({
  InstagramProvider: class {
    publish = h.publish
    refreshToken = h.refresh
  },
  FacebookProvider: class {
    publish = h.publish
  },
  publishMultiSlideStory: h.multi,
}))
vi.mock('@tn-figueiredo/social/vault', () => ({
  decrypt: () => 'token',
  encrypt: () => 'enc',
  getMasterKey: () => 'key',
}))
vi.mock('@/lib/links/auto-link', () => ({ ensureTrackedLink: h.link }))
vi.mock('@/lib/links/short-url', () => ({ buildShortUrl: (code: string) => `https://go.test/${code}` }))
vi.mock('@/lib/social/config', () => ({ getSocialConfig: () => ({ meta: { appId: 'a', appSecret: 's' } }) }))
vi.mock('@/lib/social/template-renderer', () => ({
  renderMultiSlide: vi.fn(async (slides: unknown[]) => slides.map((_, index) => ({ index, buffer: Buffer.from('x') }))),
  renderTemplate: vi.fn(async () => Buffer.from('x')),
}))
vi.mock('@vercel/blob', () => ({ put: vi.fn(async (path: string) => ({ url: `https://blob.test/${path}` })), del: vi.fn() }))
vi.mock('@/lib/social/notifications/notify-story-ready', () => ({ notifyStoryReady: vi.fn(async () => {}) }))
vi.mock('@/lib/social/og-scraper', () => ({ scrapeOg: vi.fn() }))
vi.mock('@/lib/social/pipeline', () => ({ updatePipelineStep: vi.fn(), createInitialPipelineSteps: vi.fn() }))
vi.mock('@/lib/logger', () => ({
  newRunId: () => 'run',
  withCronLock: async (_sb: unknown, _k: string, _r: string, _j: string, fn: () => Promise<unknown>) =>
    Response.json(await fn()),
}))

import { NextRequest } from 'next/server'
import { publishStoryNow } from '@/lib/social/actions/story-publish'
import { createSocialPost, publishDraftPost, retrySocialDelivery } from '@/lib/social/actions/posts'
import { publishSocialPost } from '@/lib/social/workflows'
import { POST as cronPost } from '@/app/api/cron/social-publish/route'

const SLIDE = {
  version: 1 as const,
  canvas: { width: 1080, height: 1920, aspectRatio: '9:16' },
  background: { type: 'solid' as const, color: '#000000' },
  elements: [] as [],
}

let tables: Record<string, Row[]>

beforeEach(() => {
  h.tasks.length = 0
  h.publish.mockReset().mockResolvedValue({ id: 'ig-1', url: 'https://ig.test/1' })
  h.multi.mockReset().mockResolvedValue([{ id: 'ig-m1', url: 'https://ig.test/m1' }])
  h.refresh.mockReset().mockResolvedValue(null)
  h.link.mockReset().mockResolvedValue(null)
  vi.stubGlobal('fetch', vi.fn(() => {
    throw new Error('rede proibida no teste')
  }))
  tables = {
    social_posts: [{ id: POST, site_id: SITE, status: 'draft', type: 'text', content: {}, created_by: 'user-a' }],
    social_deliveries: [
      { id: 'd1', post_id: POST, connection_id: 'conn-a', provider: 'instagram', format: 'story', status: 'pending', attempt: 0, max_attempts: 3 },
    ],
    social_connections: [
      { id: 'conn-a', site_id: SITE, provider: 'instagram', revoked_at: null, page_token_enc: 'p', metadata: { ig_user_id: 'ig' } },
    ],
  }
  const db = fakeSiteDb(tables)
  h.client.mockImplementation(() => ({
    from: (table: string) => db.from(table),
    rpc: async () => ({ data: null, error: { code: '42883', message: 'function not found' } }),
  }))
})

afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.CRON_SECRET
})

const post = (id = POST) => tables.social_posts!.find((p) => p.id === id)!
const deliveries = (id = POST) => tables.social_deliveries!.filter((d) => d.post_id === id)
const WARN = '. Confira na rede antes de tentar de novo: parte pode ter saído'
const runCron = () => {
  process.env.CRON_SECRET = 's'
  return cronPost(new NextRequest('https://x.test/api/cron/social-publish', { method: 'POST', headers: { authorization: 'Bearer s' } }))
}
const textPost = () =>
  createSocialPost({ type: 'text', content: { title: 't' }, platforms: ['instagram'], publishNow: true })

describe('"publicar agora" publica uma vez', () => {
  it('publishStoryNow chama o provedor 1 vez e o post termina completed', async () => {
    expect(await publishStoryNow(SITE, POST, [SLIDE])).toEqual({ ok: true, data: { id: POST } })

    expect(h.publish).toHaveBeenCalledTimes(1)
    expect(post()).toMatchObject({ status: 'completed' })
    expect(deliveries()).toMatchObject([{ status: 'published', platform_post_id: 'ig-1' }])
    expect(h.tasks).toHaveLength(0) // o resultado sai na própria ação, não no after()
  })

  it('story com várias telas chama publishMultiSlideStory 1 vez', async () => {
    expect(await publishStoryNow(SITE, POST, [SLIDE, SLIDE])).toMatchObject({ ok: true })

    expect(h.multi).toHaveBeenCalledTimes(1)
    expect(h.publish).not.toHaveBeenCalled()
    expect(post()).toMatchObject({ status: 'completed' })
  })

  it('publishDraftPost chama o provedor 1 vez e o post termina completed', async () => {
    deliveries()[0]!.format = 'image_post'

    expect(await publishDraftPost(POST)).toEqual({ ok: true, data: undefined })

    expect(h.publish).toHaveBeenCalledTimes(1)
    expect(post()).toMatchObject({ status: 'completed' })
  })

  it('createSocialPost com publishNow chama o provedor 1 vez e o post termina completed', async () => {
    const result = await textPost()

    expect(result.ok).toBe(true)
    expect(h.publish).toHaveBeenCalledTimes(1)
    expect(post((result as { data: { id: string } }).data.id)).toMatchObject({ status: 'completed' })
  })

  it.each([
    ['publishStoryNow', () => publishStoryNow(SITE, POST, [SLIDE])],
    ['publishDraftPost', () => publishDraftPost(POST)],
  ])('duas chamadas ao mesmo tempo de %s publicam uma vez só', async (_name, call) => {
    await Promise.all([call(), call()])

    expect(h.publish).toHaveBeenCalledTimes(1)
    expect(post()).toMatchObject({ status: 'completed' })
  })
})

describe('falha chega à ação como erro', () => {
  beforeEach(() => {
    h.publish.mockRejectedValue(new Error('Bad request (400)'))
  })

  const expectFailed = (id = POST) => {
    expect(h.publish).toHaveBeenCalledTimes(1)
    expect(post(id)).toMatchObject({ status: 'failed' })
    expect(deliveries(id)).toMatchObject([{ status: 'failed', last_error: 'Bad request (400)' }])
  }

  it('publishStoryNow', async () => {
    expect(await publishStoryNow(SITE, POST, [SLIDE])).toEqual({ ok: false, error: `Falha ao publicar: Bad request (400)${WARN}` })
    expectFailed()
  })

  it('publishDraftPost', async () => {
    expect(await publishDraftPost(POST)).toEqual({ ok: false, error: `Falha ao publicar: Bad request (400)${WARN}` })
    expectFailed()
  })

  it('createSocialPost devolve o erro e o id do post já criado', async () => {
    const result = await textPost()

    expect(result).toMatchObject({ ok: false, error: `Falha ao publicar: Bad request (400)${WARN}` })
    expectFailed((result as { id: string }).id)
  })

  it('publicação parcial também é erro', async () => {
    tables.social_deliveries!.push({ id: 'd2', post_id: POST, connection_id: 'sumiu', provider: 'facebook', format: 'link_share', status: 'pending' })
    h.publish.mockResolvedValue({ id: 'ig-1' })

    expect(await publishDraftPost(POST)).toEqual({ ok: false, error: `Publicado só em parte: Connection not found${WARN}` })
    expect(post()).toMatchObject({ status: 'partial_failure' })
  })

  it('story sem conta Instagram não fica em publishing', async () => {
    tables.social_deliveries = []
    tables.social_connections = []

    expect(await publishStoryNow(SITE, POST, [SLIDE])).toMatchObject({ ok: false, error: expect.stringContaining('Instagram') })
    expect(post()).toMatchObject({ status: 'failed' })
    expect(h.publish).not.toHaveBeenCalled()
  })

  it.each([
    ['social_connections', 'select'],
    ['social_deliveries', 'insert'],
  ])('createSocialPost: erro em %s não deixa o post em publishing', async (table, op) => {
    const db = fakeSiteDb(tables)
    h.client.mockImplementation(() => ({
      from: (t: string) => {
        const query = db.from(t)
        if (t !== table) return query
        const broken = { then: (r: (v: unknown) => unknown) => r({ data: null, error: { message: 'db caiu' } }) }
        const failing: Record<string, unknown> = { ...broken }
        for (const m of ['select', 'eq', 'is', 'in']) failing[m] = () => failing
        return op === 'insert' ? { ...query, insert: () => broken } : failing
      },
    }))

    const result = await textPost()

    expect(result).toMatchObject({ ok: false, error: 'db caiu' })
    expect(post((result as { id: string }).id)).toMatchObject({ status: 'failed' })
    expect(h.publish).not.toHaveBeenCalled()
  })
})

describe('cron e recuperação continuam na guarda', () => {
  it('o agendado vencido é publicado 1 vez e termina completed', async () => {
    Object.assign(post(), { status: 'scheduled', scheduled_at: new Date(Date.now() - 60_000).toISOString(), story_slides: [SLIDE] })

    await runCron()
    await runCron()

    expect(h.publish).toHaveBeenCalledTimes(1)
    expect(post()).toMatchObject({ status: 'completed' })
  })

  it('post antigo parado em publishing não é republicado pela recuperação', async () => {
    Object.assign(post(), { status: 'publishing', updated_at: new Date(Date.now() - 3_600_000).toISOString() })

    await runCron()

    expect(h.publish).not.toHaveBeenCalled()
    expect(post()).toMatchObject({ status: 'publishing' })
  })

  it('sem a opção, publishSocialPost não assume um post já reservado', async () => {
    post().status = 'publishing'

    expect(await publishSocialPost(post() as never)).toBeNull()
    expect(h.publish).not.toHaveBeenCalled()
  })
})

describe('no "publicar agora", erro ambíguo não republica', () => {
  it.each(['network timeout', 'Request failed (503)', 'fetch failed'])(
    'resposta perdida (%s): a rede publicou, o provedor é chamado 1 vez e o usuário é avisado',
    async (message) => {
      let onNetwork = 0
      h.publish.mockImplementation(async () => {
        onNetwork++
        throw new Error(message)
      })

      expect(await publishDraftPost(POST)).toEqual({ ok: false, error: `Falha ao publicar: ${message}${WARN}` })
      await runCron()

      expect(onNetwork).toBe(1)
      expect(post()).toMatchObject({ status: 'failed' })
      expect(deliveries()).toMatchObject([{ status: 'failed', last_error: message }])
    },
  )

  it('story de várias telas com falha no meio não recomeça da primeira', async () => {
    const sent: number[] = []
    h.multi.mockImplementation(async () => {
      sent.push(1, 2, 3)
      throw new Error('IG publish failed (503)')
    })

    const result = await publishStoryNow(SITE, POST, [SLIDE, SLIDE, SLIDE, SLIDE])

    expect(result).toEqual({ ok: false, error: `Falha ao publicar: IG publish failed (503)${WARN}` })
    expect(h.multi).toHaveBeenCalledTimes(1)
    expect(sent).toEqual([1, 2, 3])
    expect(post()).toMatchObject({ status: 'failed' })
  })

  it('erro de autenticação renova o token e não chama o provedor de novo', async () => {
    h.publish.mockRejectedValue(new Error('token expired'))
    h.refresh.mockResolvedValue({ access_token: 'novo' })

    expect(await publishDraftPost(POST)).toEqual({ ok: false, error: `Falha ao publicar: Auth failed: token expired${WARN}` })
    expect(h.publish).toHaveBeenCalledTimes(1)
    expect(tables.social_connections![0]).toMatchObject({ access_token_enc: 'enc' })
    // 'failed' (e não 'skipped'): é o que mostra o botão de reenvio no detalhe.
    expect(deliveries()).toMatchObject([{ status: 'failed', error_type: 'auth' }])
  })
})

describe('agendado de várias telas: uma tentativa só', () => {
  const schedule = () => {
    Object.assign(post(), { status: 'scheduled', scheduled_at: new Date(Date.now() - 60_000).toISOString(), story_slides: [SLIDE, SLIDE] })
    h.multi.mockRejectedValue(new Error('network timeout'))
  }

  it('o cron não recomeça da primeira tela e o post termina failed', async () => {
    schedule()

    await runCron()
    await runCron()

    expect(h.multi).toHaveBeenCalledTimes(1)
    expect(post()).toMatchObject({ status: 'failed' })
    expect(deliveries()).toMatchObject([{ status: 'failed', last_error: 'network timeout' }])
  })

  it('com outra entrega publicada, termina partial_failure', async () => {
    schedule()
    tables.social_deliveries!.push({ id: 'd2', post_id: POST, connection_id: 'conn-a', provider: 'facebook', format: 'link_share', status: 'pending', attempt: 0, max_attempts: 3 })

    await runCron()

    expect(h.multi).toHaveBeenCalledTimes(1)
    expect(post()).toMatchObject({ status: 'partial_failure' })
  })
})

describe('reenvio de publicação imediata', () => {
  const DELIVERY = '00000000-0000-4000-a000-0000000000d1'

  // Filtro de social_publish_fair_batch (20260519000005): status scheduled e scheduled_at <= window_end.
  const sqlBatch = () => {
    const db = fakeSiteDb(tables)
    h.client.mockImplementation(() => ({
      from: (table: string) => db.from(table),
      rpc: async (_fn: string, args: { window_end: string }) => ({
        data: tables.social_posts!.filter(
          (p) => p.status === 'scheduled' && p.scheduled_at != null && String(p.scheduled_at) <= args.window_end,
        ),
        error: null,
      }),
    }))
  }

  it.each([
    ['o filtro da função SQL', sqlBatch],
    ['a consulta de reserva da rota', () => {}],
  ])('o cron pega o post com %s e publica', async (_name, setup) => {
    setup()
    deliveries()[0]!.id = DELIVERY
    h.publish.mockRejectedValueOnce(new Error('network timeout'))
    expect(await publishDraftPost(POST)).toMatchObject({ ok: false })
    expect(post().scheduled_at ?? null).toBeNull()

    expect(await retrySocialDelivery(DELIVERY)).toEqual({ ok: true, data: undefined })
    await runCron()

    expect(h.publish).toHaveBeenCalledTimes(2)
    expect(post()).toMatchObject({ status: 'completed' })
  })
})

describe('link curto em URL digitada à mão', () => {
  it('o provedor recebe o link curto e o banco não volta à URL original', async () => {
    h.link.mockResolvedValue({ linkId: 'l1', code: 'abc' })
    tables.social_connections![0]!.provider = 'facebook'

    const result = await createSocialPost({
      type: 'link',
      content: { title: 't', url: 'https://exemplo.test/artigo' },
      platforms: ['facebook'],
      publishNow: true,
    })

    expect(result).toMatchObject({ ok: true })
    expect(h.publish.mock.calls[0]![0].content.url).toBe('https://go.test/abc')
    expect(post((result as { data: { id: string } }).data.id).content).toMatchObject({ url: 'https://go.test/abc' })
  })
})
