import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { NextRequest } from 'next/server'

const CRON_SECRET = 'test-cron-secret'
process.env.CRON_SECRET = CRON_SECRET
process.env.YOUTUBE_API_KEY = 'test-yt-key'

// ── Mocks ────────────────────────────────────────────────────────────────────
const mockFrom = vi.fn()
const mockRpc = vi.fn()

vi.mock('../../../lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({ from: mockFrom, rpc: mockRpc }),
}))

vi.mock('../../../lib/logger', () => ({
  withCronLock: vi.fn(
    (_sb: unknown, _key: string, _runId: string, _tag: string, fn: () => Promise<unknown>) =>
      fn().then((r: unknown) => Response.json(r)),
  ),
  newRunId: vi.fn(() => 'test-run-id'),
}))

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  setTag: vi.fn(),
}))

vi.mock('next/cache', () => ({
  updateTag: vi.fn(),
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))

const mockSyncChannel = vi.fn()

vi.mock('@/lib/youtube/sync', () => {
  class YouTubeQuotaError extends Error {
    constructor(msg: string) {
      super(msg)
      this.name = 'YouTubeQuotaError'
    }
  }
  return {
    syncChannel: (...args: unknown[]) => mockSyncChannel(...args),
    YouTubeQuotaError,
  }
})

vi.mock('@/lib/youtube/schedule-window', () => ({
  isInPostingWindow: vi.fn(() => true),
}))

vi.mock('@/lib/youtube/privacy-alarm', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/youtube/privacy-alarm')>()
  return { ...actual, evaluatePrivacyAlarm: vi.fn(actual.evaluatePrivacyAlarm) }
})

vi.mock('@/lib/cron-health', () => ({
  recordCronSuccess: vi.fn(),
  recordCronFailure: vi.fn(),
}))

// ── Import after mocks ──────────────────────────────────────────────────────
import { GET } from '../../../src/app/api/cron/sync-youtube/route'
import { revalidateTag } from 'next/cache'
import * as Sentry from '@sentry/nextjs'
import { evaluatePrivacyAlarm } from '@/lib/youtube/privacy-alarm'
import { recordCronFailure, recordCronSuccess } from '@/lib/cron-health'
import { YouTubeQuotaError } from '@/lib/youtube/sync'

// ── Helpers ─────────────────────────────────────────────────────────────────
function makeRequest(opts: { auth?: string; mode?: string; channelId?: string } = {}): NextRequest {
  const url = new URL('http://localhost/api/cron/sync-youtube')
  if (opts.mode) url.searchParams.set('mode', opts.mode)
  if (opts.channelId) url.searchParams.set('channelId', opts.channelId)
  const headers = new Headers()
  if (opts.auth !== undefined) {
    headers.set('authorization', opts.auth)
  } else {
    headers.set('authorization', `Bearer ${CRON_SECRET}`)
  }
  return { headers, nextUrl: url } as unknown as NextRequest
}

function noAuthRequest(): NextRequest {
  return {
    headers: new Headers(),
    nextUrl: new URL('http://localhost/api/cron/sync-youtube'),
  } as unknown as NextRequest
}

/** Chainable query that resolves with { data, error } when awaited */
function channelsQuery(data: unknown[] | null, error: null | object = null) {
  const result = Promise.resolve({ data, error })
  const chain: Record<string, unknown> = {}
  const handler: ProxyHandler<Record<string, unknown>> = {
    get(_t, prop) {
      if (prop === 'then') return result.then.bind(result)
      if (prop === 'catch') return result.catch.bind(result)
      if (prop === 'finally') return result.finally.bind(result)
      return vi.fn(() => new Proxy({}, handler))
    },
  }
  return new Proxy(chain, handler)
}

function syncLogMock(logId = 'log-1') {
  return {
    insert: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({ data: { id: logId }, error: null }),
      }),
    }),
    update: vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({ error: null }),
    }),
  }
}

// ── Tests ───────────────────────────────────────────────────────────────────
describe('GET /api/cron/sync-youtube', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.YOUTUBE_API_KEY = 'test-yt-key'
  })

  it('returns 401 without Authorization header', async () => {
    const res = await GET(noAuthRequest())
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toBe('unauthorized')
  })

  it('returns 401 with wrong CRON_SECRET', async () => {
    const res = await GET(makeRequest({ auth: 'Bearer wrong' }))
    expect(res.status).toBe(401)
  })

  it('returns 400 for invalid mode', async () => {
    const res = await GET(makeRequest({ mode: 'bogus' }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('invalid mode')
  })

  it('returns 500 when YOUTUBE_API_KEY is missing', async () => {
    delete process.env.YOUTUBE_API_KEY
    const res = await GET(makeRequest())
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('external service not configured')
  })

  it('returns ok when no channels are configured', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'youtube_channels') return channelsQuery([])
      return {}
    })

    const res = await GET(makeRequest())
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.status).toBe('ok')
    expect(body.message).toBe('no channels configured')
  })

  it('reports error and records a critical failure when the channels query itself errors (Importante 3, 2026-09-02-falhas-silenciosas)', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'youtube_channels') return channelsQuery(null, { message: 'connection reset' })
      return {}
    })
    const { recordCronFailure, recordCronSuccess } = await import('@/lib/cron-health')

    const res = await GET(makeRequest())
    const body = await res.json()

    // Um erro de query dropado aqui caia em `channels === null` ->
    // "no channels configured" -> sucesso implicito. Precisa surgir como
    // falha explicita, sem que recordCronSuccess seja chamado.
    expect(body.status).toBe('error')
    expect(body.error).toBe('connection reset')
    expect(recordCronFailure).toHaveBeenCalledWith('sync-youtube', 'connection reset', 'critical')
    expect(recordCronSuccess).not.toHaveBeenCalled()
  })

  it('reports error and records a failure when the ab-poll active tests query itself errors', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'ab_tests') return channelsQuery(null, { message: 'connection reset' })
      return {}
    })
    const { recordCronFailure, recordCronSuccess } = await import('@/lib/cron-health')

    const res = await GET(makeRequest({ mode: 'ab-poll' }))
    const body = await res.json()

    // Mesmo buraco do branch channelsError: um erro de query dropado aqui
    // caia em `activeTests === null` -> "sem testes ativos" -> sucesso
    // implicito. Precisa surgir como falha explicita.
    expect(body.status).toBe('error')
    expect(body.error).toBe('connection reset')
    expect(recordCronFailure).toHaveBeenCalledWith('sync-youtube-ab-poll', 'connection reset', 'info')
    expect(recordCronSuccess).not.toHaveBeenCalled()
  })

  it('happy path: syncs channels and revalidates tag', async () => {
    const fakeChannel = {
      id: 'ch-1',
      site_id: 'site-1',
      sync_enabled: true,
      sync_schedules: [],
    }

    mockSyncChannel.mockResolvedValue({
      videosFound: 5,
      videosInserted: 2,
      videosUpdated: 1,
      quotaUsed: 10,
    })

    mockFrom.mockImplementation((table: string) => {
      if (table === 'youtube_channels') return channelsQuery([fakeChannel])
      if (table === 'youtube_sync_log') return syncLogMock()
      return {}
    })

    const res = await GET(makeRequest())
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.status).toBe('ok')
    expect(body.inserted).toBe(2)
    expect(body.updated).toBe(1)
    expect(body.quota_used).toBe(10)
    expect(revalidateTag).toHaveBeenCalledWith('youtube', { expire: 0 })
  })

  // G-1 (portão do L10, Yannis I-1): o aviso do canal fica em youtube_sync_log.error_message, não só no corpo HTTP
  function rodarComAviso(avisos: string[] | undefined, mode?: string, snapshots: unknown = { data: [{ youtube_channel_id: 'ch-1' }], error: null }) {
    const log = syncLogMock()
    mockSyncChannel.mockResolvedValue({ videosFound: 1, videosInserted: 0, videosUpdated: 0, quotaUsed: 1, avisos })
    mockFrom.mockImplementation((table: string) => {
      if (table === 'youtube_channels') return channelsQuery([{ id: 'ch-1', name: 'Canal', site_id: 'site-1', sync_enabled: true, sync_schedules: [] }])
      if (table === 'youtube_sync_log') return log
      if (table === 'yt_own_channel_snapshots') return snapshotsQuery(snapshots)
      return {}
    })
    return { log, run: () => GET(makeRequest({ mode })) }
  }
  function snapshotsQuery(res: unknown) {
    const result = Promise.resolve(res)
    const handler: ProxyHandler<Record<string, unknown>> = {
      get(_t, prop) {
        if (prop === 'then') return result.then.bind(result)
        return vi.fn(() => new Proxy({}, handler))
      },
    }
    return new Proxy({}, handler)
  }

  it('canal com avisos: youtube_sync_log.update grava error_message com eles', async () => {
    const { log, run } = rodarComAviso(['retrato do canal não gravado: x'])
    await run()
    expect(log.update).toHaveBeenCalledWith(expect.objectContaining({ status: 'completed', error_message: 'retrato do canal não gravado: x' }))
  })

  it('canal sem avisos: error_message nulo', async () => {
    const { log, run } = rodarComAviso(undefined)
    await run()
    expect(log.update).toHaveBeenCalledWith(expect.objectContaining({ status: 'completed', error_message: null }))
  })

  // I-4: critério vermelho de 2 dias sem retrato (só no catchall)
  it('catchall: canal ativo sem retrato de ontem nem de hoje deixa o cron vermelho', async () => {
    const { run } = rodarComAviso(undefined, 'catchall', { data: [], error: null })
    const { recordCronFailure, recordCronSuccess } = await import('@/lib/cron-health')
    const body = await (await run()).json()
    expect(recordCronFailure).toHaveBeenCalledWith('sync-youtube', 'canal Canal: 2 dias sem retrato público', 'critical')
    expect(recordCronSuccess).not.toHaveBeenCalled()
    expect(body.retrato_sem).toEqual(['canal Canal: 2 dias sem retrato público'])
  })

  it('catchall: canal com retrato de ontem fica verde', async () => {
    const { run } = rodarComAviso(undefined, 'catchall')
    const { recordCronFailure, recordCronSuccess } = await import('@/lib/cron-health')
    await run()
    expect(recordCronSuccess).toHaveBeenCalledWith('sync-youtube', 'critical')
    expect(recordCronFailure).not.toHaveBeenCalledWith('sync-youtube', expect.anything(), expect.anything())
  })

  it('catchall: a leitura dos retratos falha = desconhecido, vermelho (não ok calado)', async () => {
    const { run } = rodarComAviso(undefined, 'catchall', { data: null, error: { message: 'boom', code: 'XX' } })
    const { recordCronFailure } = await import('@/lib/cron-health')
    await run()
    expect(recordCronFailure).toHaveBeenCalledWith('sync-youtube', expect.stringContaining('não foi possível conferir'), 'critical')
  })

  it('fora do catchall o critério não roda (schedule sem retrato continua verde)', async () => {
    const { run } = rodarComAviso(undefined, 'schedule', { data: [], error: null })
    const { recordCronSuccess } = await import('@/lib/cron-health')
    await run()
    expect(recordCronSuccess).toHaveBeenCalled()
  })
  // T7: canal vitrine sincroniza em todo schedule, fora da janela de postagem
  describe('janela de postagem x vitrine (mode schedule)', () => {
    // clearAllMocks mantém a implementação no Vitest 3: devolve o default do vi.mock
    afterEach(async () => {
      const { isInPostingWindow } = await import('@/lib/youtube/schedule-window')
      vi.mocked(isInPostingWindow).mockReturnValue(true)
    })

    async function rodar(canal: Record<string, unknown>, mode: string, dentroDaJanela: boolean) {
      const { isInPostingWindow } = await import('@/lib/youtube/schedule-window')
      vi.mocked(isInPostingWindow).mockReturnValue(dentroDaJanela)
      mockSyncChannel.mockResolvedValue({ videosFound: 1, videosInserted: 0, videosUpdated: 0, quotaUsed: 1 })
      mockFrom.mockImplementation((table: string) => {
        if (table === 'youtube_channels') return channelsQuery([{ id: 'ch-1', name: 'Canal', site_id: 'site-1', sync_enabled: true, sync_schedules: [], ...canal }])
        if (table === 'youtube_sync_log') return syncLogMock()
        if (table === 'yt_own_channel_snapshots') return snapshotsQuery({ data: [{ youtube_channel_id: 'ch-1' }], error: null })
        return {}
      })
      const body = await (await GET(makeRequest({ mode }))).json()
      return { body, isInPostingWindow }
    }

    it('showcase=true, sync_schedules=[], fora da janela: chama syncChannel', async () => {
      await rodar({ showcase: true }, 'schedule', false)
      expect(mockSyncChannel).toHaveBeenCalledTimes(1)
      expect(mockSyncChannel.mock.calls[0]![1]).toMatchObject({ id: 'ch-1', showcase: true })
    })

    it('não vitrine, sync_schedules=[], fora da janela: skipped e não sincroniza', async () => {
      const { body, isInPostingWindow } = await rodar({ showcase: false }, 'schedule', false)
      expect(mockSyncChannel).not.toHaveBeenCalled()
      expect(isInPostingWindow).toHaveBeenCalledWith([])
      expect(body.channels).toEqual([{ id: 'ch-1', name: 'Canal', status: 'skipped', detail: 'outside posting window' }])
    })

    it('a janela é lida do sync_schedules do próprio canal', async () => {
      const agenda = [{ day: 'friday', hour: 18, tz: 'America/Sao_Paulo', label: 'sex' }]
      const { isInPostingWindow } = await rodar({ showcase: false, sync_schedules: agenda }, 'schedule', true)
      expect(isInPostingWindow).toHaveBeenCalledWith(agenda)
    })

    it('vitrine fora da janela fica completed no resultado do canal', async () => {
      const { body } = await rodar({ showcase: true }, 'schedule', false)
      expect(body.channels).toEqual([expect.objectContaining({ id: 'ch-1', status: 'completed' })])
    })

    it('showcase ausente no dado (undefined) conta como não vitrine: skipped', async () => {
      await rodar({ showcase: undefined }, 'schedule', false)
      expect(mockSyncChannel).not.toHaveBeenCalled()
    })

    it('não vitrine dentro da janela: sincroniza', async () => {
      await rodar({ showcase: false }, 'schedule', true)
      expect(mockSyncChannel).toHaveBeenCalledTimes(1)
    })

    it('vitrine dentro da janela: sincroniza', async () => {
      await rodar({ showcase: true }, 'schedule', true)
      expect(mockSyncChannel).toHaveBeenCalledTimes(1)
    })

    it.each(['catchall', 'metrics', 'manual'])('a janela só vale em schedule: não vitrine fora da janela sincroniza em %s', async (mode) => {
      await rodar({ showcase: false }, mode, false)
      expect(mockSyncChannel).toHaveBeenCalledTimes(1)
      expect(mockSyncChannel.mock.calls[0]![3]).toBe(mode)
    })

    it('dois canais, o não vitrine primeiro: pula o primeiro e ainda sincroniza a vitrine', async () => {
      const { isInPostingWindow } = await import('@/lib/youtube/schedule-window')
      vi.mocked(isInPostingWindow).mockReturnValue(false)
      mockSyncChannel.mockResolvedValue({ videosFound: 1, videosInserted: 0, videosUpdated: 0, quotaUsed: 1 })
      mockFrom.mockImplementation((table: string) => {
        if (table === 'youtube_channels') return channelsQuery([
          { id: 'ch-0', name: 'Outro', site_id: 'site-1', sync_enabled: true, sync_schedules: [], showcase: false },
          { id: 'ch-1', name: 'Canal', site_id: 'site-1', sync_enabled: true, sync_schedules: [], showcase: true },
        ])
        if (table === 'youtube_sync_log') return syncLogMock()
        if (table === 'yt_own_channel_snapshots') return snapshotsQuery({ data: [{ youtube_channel_id: 'ch-0' }, { youtube_channel_id: 'ch-1' }], error: null })
        return {}
      })
      const body = await (await GET(makeRequest({ mode: 'schedule' }))).json()
      expect(mockSyncChannel).toHaveBeenCalledTimes(1)
      expect(mockSyncChannel.mock.calls[0]![1]).toMatchObject({ id: 'ch-1' })
      expect(body.channels).toEqual([
        { id: 'ch-0', name: 'Outro', status: 'skipped', detail: 'outside posting window' },
        expect.objectContaining({ id: 'ch-1', status: 'completed' }),
      ])
    })
  })

  // T9: alarme de privacidade no finally (metrics e catchall)
  describe('alarme de privacidade (T9)', () => {
    const HORAS = 3_600_000
    const ch = (o: Record<string, unknown> = {}) => ({ id: 'ch-1', handle: '@a', name: 'Canal', site_id: 'site-1', sync_enabled: true, sync_schedules: [], showcase: true, privacy_anomaly_since: null, ...o })
    const OK = { videosFound: 1, videosInserted: 0, videosUpdated: 0, quotaUsed: 1 }
    function montar(opts: { canais?: unknown[]; vitrines?: unknown[]; videos?: unknown[]; channelsError?: object } = {}) {
      const canais = opts.canais ?? [ch()]
      const vitrines = opts.vitrines ?? canais
      let n = 0
      mockFrom.mockImplementation((table: string) => {
        if (table === 'youtube_channels') {
          n++
          if (n === 1) return opts.channelsError ? channelsQuery(null, opts.channelsError) : channelsQuery(canais)
          return channelsQuery(vitrines)
        }
        if (table === 'youtube_videos') return channelsQuery(opts.videos ?? [{ channel_id: 'ch-1', is_hidden: false, privacy_status: 'public', privacy_checked_at: new Date().toISOString(), created_at: new Date(Date.now() - 100 * HORAS).toISOString() }])
        if (table === 'youtube_sync_log') return syncLogMock()
        if (table === 'yt_own_channel_snapshots') return snapshotsQuery({ data: [{ youtube_channel_id: 'ch-1' }], error: null })
        return {}
      })
    }
    const velho = [{ channel_id: 'ch-1', is_hidden: false, privacy_status: 'public', privacy_checked_at: new Date(Date.now() - 40 * HORAS).toISOString(), created_at: new Date(Date.now() - 100 * HORAS).toISOString() }]
    beforeEach(() => {
      mockSyncChannel.mockReset()
      mockSyncChannel.mockResolvedValue(OK)
      mockRpc.mockReset()
    })

    it.each(['metrics', 'catchall'])('%s: avalia o alarme uma vez com o supabase e o sink que o syncChannel recebeu', async (mode) => {
      montar()
      let sink: unknown
      mockSyncChannel.mockImplementation(async (...a: unknown[]) => { sink = a[4]; (a[4] as string[]).push('anomalia-x'); return OK })
      await GET(makeRequest({ mode }))
      expect(Array.isArray(sink)).toBe(true)
      expect(evaluatePrivacyAlarm).toHaveBeenCalledTimes(1)
      const args = vi.mocked(evaluatePrivacyAlarm).mock.calls[0]!
      expect(args[0]).toMatchObject({ from: mockFrom, rpc: mockRpc })
      expect(args[1]).toBe(sink)
      expect(args[1]).toEqual(['anomalia-x'])
      expect(mockSyncChannel.mock.calls[0]![3]).toBe(mode)
    })

    it('consome só o sink: privacyAnomalias e avisos do resultado não entram (senão contaria em dobro)', async () => {
      montar()
      mockSyncChannel.mockImplementation(async (...a: unknown[]) => { (a[4] as string[]).push('so-no-sink'); return { ...OK, privacyAnomalias: ['so-no-sink'], avisos: ['aviso'] } })
      await GET(makeRequest({ mode: 'metrics' }))
      expect(vi.mocked(evaluatePrivacyAlarm).mock.calls[0]![1]).toEqual(['so-no-sink'])
      expect(recordCronFailure).toHaveBeenCalledWith('youtube-privacy', 'so-no-sink', 'critical')
    })

    it('o sink é um só para todos os canais da rodada (acumula)', async () => {
      montar({ canais: [ch({ id: 'ch-1' }), ch({ id: 'ch-2', handle: '@b' })], videos: [] })
      mockSyncChannel.mockImplementation(async (_s: unknown, c: { id: string }, _k: unknown, _m: unknown, sink: string[]) => { sink.push(`a-${c.id}`); return OK })
      await GET(makeRequest({ mode: 'catchall' }))
      expect(vi.mocked(evaluatePrivacyAlarm).mock.calls[0]![1]).toEqual(['a-ch-1', 'a-ch-2'])
    })

    it.each(['schedule', 'manual', 'ab-poll'])('%s não avalia o alarme', async (mode) => {
      montar()
      if (mode === 'ab-poll') mockFrom.mockImplementation(() => channelsQuery([]))
      await GET(makeRequest({ mode }))
      expect(evaluatePrivacyAlarm).not.toHaveBeenCalled()
      expect(recordCronSuccess).not.toHaveBeenCalledWith('youtube-privacy', expect.anything())
      expect(recordCronFailure).not.toHaveBeenCalledWith('youtube-privacy', expect.anything(), expect.anything())
    })

    it('com channelId não avalia nem grava sucesso de youtube-privacy', async () => {
      montar()
      await GET(makeRequest({ mode: 'metrics', channelId: '11111111-1111-4111-8111-111111111111' }))
      expect(evaluatePrivacyAlarm).not.toHaveBeenCalled()
      expect(recordCronSuccess).not.toHaveBeenCalledWith('youtube-privacy', expect.anything())
    })

    it('tudo em ordem: grava sucesso de youtube-privacy', async () => {
      montar()
      await GET(makeRequest({ mode: 'metrics' }))
      expect(recordCronSuccess).toHaveBeenCalledWith('youtube-privacy', 'critical')
      expect(recordCronFailure).not.toHaveBeenCalledWith('youtube-privacy', expect.anything(), expect.anything())
    })

    it('YouTubeQuotaError com verificação parada há mais de 36 h: youtube-privacy falha e a resposta é de cota', async () => {
      montar({ videos: velho })
      mockSyncChannel.mockRejectedValue(new YouTubeQuotaError('q'))
      const body = await (await GET(makeRequest({ mode: 'metrics' }))).json()
      expect(body.error).toBe('quotaExceeded')
      expect(recordCronFailure).toHaveBeenCalledWith('sync-youtube', 'quotaExceeded', 'critical')
      expect(recordCronFailure).toHaveBeenCalledWith('youtube-privacy', expect.stringContaining('parada há mais de 36 h'), 'critical')
    })

    it('alarme lança + YouTubeQuotaError: a resposta continua quotaExceeded, Sentry recebe a exceção e youtube-privacy não fecha verde', async () => {
      montar()
      mockSyncChannel.mockRejectedValue(new YouTubeQuotaError('q'))
      const erro = new Error('alarme quebrou')
      vi.mocked(evaluatePrivacyAlarm).mockRejectedValueOnce(erro)
      const body = await (await GET(makeRequest({ mode: 'catchall' }))).json()
      expect(body.error).toBe('quotaExceeded')
      expect(Sentry.captureException).toHaveBeenCalledWith(erro, { tags: { component: 'sync-youtube', stage: 'privacy-alarm' } })
      expect(recordCronSuccess).not.toHaveBeenCalledWith('youtube-privacy', expect.anything())
      expect(recordCronFailure).toHaveBeenCalledWith('youtube-privacy', expect.stringContaining('alarme quebrou'), 'critical')
    })

    it('alarme lança numa rodada normal: o resultado do cron não muda e youtube-privacy falha', async () => {
      montar()
      vi.mocked(evaluatePrivacyAlarm).mockRejectedValueOnce(new Error('rpc caiu'))
      const body = await (await GET(makeRequest({ mode: 'metrics' }))).json()
      expect(body.status).toBe('ok')
      expect(recordCronSuccess).toHaveBeenCalledWith('sync-youtube', 'critical')
      expect(recordCronFailure).toHaveBeenCalledWith('youtube-privacy', expect.stringContaining('rpc caiu'), 'critical')
    })

    it('se nem gravar a falha do alarme funciona, nada vaza e o erro original continua', async () => {
      montar()
      mockSyncChannel.mockRejectedValue(new YouTubeQuotaError('q'))
      vi.mocked(evaluatePrivacyAlarm).mockRejectedValueOnce(new Error('a'))
      vi.mocked(recordCronFailure).mockImplementation(async (name: string) => { if (name === 'youtube-privacy') throw new Error('gravar falhou') })
      const body = await (await GET(makeRequest({ mode: 'metrics' }))).json()
      vi.mocked(recordCronFailure).mockReset()
      expect(body.error).toBe('quotaExceeded')
    })

    it('exceção inesperada no fecho: o alarme roda e a exceção original é a que sobe, mesmo com o alarme quebrado', async () => {
      montar()
      const original = new Error('revalidate quebrou')
      vi.mocked(revalidateTag).mockImplementationOnce(() => { throw original })
      vi.mocked(evaluatePrivacyAlarm).mockRejectedValueOnce(new Error('alarme também'))
      await expect(GET(makeRequest({ mode: 'catchall' }))).rejects.toBe(original)
      expect(evaluatePrivacyAlarm).toHaveBeenCalledTimes(1)
    })

    it('canal que falha (erro não-cota): o alarme roda e leva o que o canal já empurrou no sink', async () => {
      montar()
      mockSyncChannel.mockImplementation(async (...a: unknown[]) => { (a[4] as string[]).push('antes-de-falhar'); throw new Error('boom') })
      await GET(makeRequest({ mode: 'metrics' }))
      expect(vi.mocked(evaluatePrivacyAlarm).mock.calls[0]![1]).toEqual(['antes-de-falhar'])
      expect(recordCronFailure).toHaveBeenCalledWith('youtube-privacy', 'antes-de-falhar', 'critical')
    })

    it('refreshPrivacy com erro não-cota (anomalia no sink): youtube-privacy falha e o syncChannel foi chamado no modo metrics', async () => {
      montar()
      mockSyncChannel.mockImplementation(async (...a: unknown[]) => { (a[4] as string[]).push('privacidade não verificada em @a: x'); return { ...OK, avisos: ['privacidade não verificada em @a: x'] } })
      await GET(makeRequest({ mode: 'metrics' }))
      expect(recordCronFailure).toHaveBeenCalledWith('youtube-privacy', 'privacidade não verificada em @a: x', 'critical')
    })

    it('metrics sem canal sync_enabled e vitrine desligada: youtube-privacy falha (retorno antecipado)', async () => {
      montar({ canais: [], vitrines: [ch({ sync_enabled: false })] })
      const body = await (await GET(makeRequest({ mode: 'metrics' }))).json()
      expect(body.message).toBe('no channels configured')
      expect(mockSyncChannel).not.toHaveBeenCalled()
      expect(recordCronFailure).toHaveBeenCalledWith('youtube-privacy', expect.stringContaining('sincronização desligada'), 'critical')
    })

    it('erro na consulta de canais (retorno antecipado): o alarme ainda é avaliado', async () => {
      montar({ channelsError: { message: 'db fora' }, vitrines: [ch({ sync_enabled: false })] })
      const body = await (await GET(makeRequest({ mode: 'catchall' }))).json()
      expect(body.error).toBe('db fora')
      expect(evaluatePrivacyAlarm).toHaveBeenCalledTimes(1)
      expect(vi.mocked(evaluatePrivacyAlarm).mock.calls[0]![1]).toEqual([])
    })

    it('catchall com anomalias=[] e privacy_anomaly_since não nulo: a falha permanece', async () => {
      montar({ vitrines: [ch({ privacy_anomaly_since: new Date().toISOString() })] })
      await GET(makeRequest({ mode: 'catchall' }))
      expect(recordCronFailure).toHaveBeenCalledWith('youtube-privacy', expect.stringContaining('aguardando confirmação'), 'critical')
      expect(recordCronSuccess).not.toHaveBeenCalledWith('youtube-privacy', expect.anything())
    })

    it('lote vazio (nenhum canal para sincronizar) em catchall: a falha permanece depois do passo final', async () => {
      montar({ canais: [], vitrines: [ch({ privacy_anomaly_since: new Date().toISOString() })] })
      await GET(makeRequest({ mode: 'catchall' }))
      expect(mockSyncChannel).not.toHaveBeenCalled()
      expect(recordCronFailure).toHaveBeenCalledWith('youtube-privacy', expect.stringContaining('aguardando confirmação'), 'critical')
    })
  })
})
