// @vitest-environment node
/** setYouTubeShowcase: autorização no topo, Zod, RPC youtube_showcase_set, revalidação e disparo de metrics. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('server-only', () => ({}))

const CH = '11111111-1111-4111-8111-111111111111'
const auth = vi.fn()
const rpc = vi.fn()
const revalidateTag = vi.fn()
const revalidatePath = vi.fn()
const fetchMock = vi.fn()
const captureMessage = vi.fn()
const captureException = vi.fn()
const readChannel = vi.fn()

vi.mock('@/lib/cms/auth-guards', () => ({
  requireSiteAdminScope: (...a: unknown[]) => auth(...a),
  denyUnlessSiteAdmin: async () => null,
  siteAdminOnlyMessage: (acao: string) => `Só quem administra o site pode ${acao}.`,
}))
vi.mock('@/lib/cms/site-context', () => ({ getSiteContext: async () => ({ siteId: 'site-ctx' }) }))
vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: () => ({
  rpc: (...a: unknown[]) => rpc(...a),
  from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.maybeSingle = () => readChannel(); return q },
}) }))
vi.mock('next/server', () => ({ after: (fn: () => unknown) => fn() }))
vi.mock('@sentry/nextjs', () => ({ captureMessage: (...a: unknown[]) => captureMessage(...a), captureException: (...a: unknown[]) => captureException(...a) }))
vi.mock('next/cache', () => ({ revalidateTag: (...a: unknown[]) => revalidateTag(...a), revalidatePath: (...a: unknown[]) => revalidatePath(...a) }))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({ requireSiteScope: async () => ({ ok: true, user: { id: 'u' } }) }))

async function load() {
  return (await import('@/app/cms/(authed)/youtube/_actions/channels')).setYouTubeShowcase
}

beforeEach(() => {
  vi.resetModules()
  auth.mockReset().mockResolvedValue({ ok: true, user: { id: 'user-1' } })
  rpc.mockReset().mockResolvedValue({ data: null, error: null })
  revalidateTag.mockReset(); revalidatePath.mockReset()
  captureMessage.mockReset(); captureException.mockReset()
  readChannel.mockReset().mockResolvedValue({ data: { sync_enabled: true }, error: null })
  fetchMock.mockReset().mockResolvedValue({ ok: true })
  vi.stubGlobal('fetch', fetchMock)
  process.env.CRON_SECRET = 'sec'
  process.env.NEXT_PUBLIC_APP_URL = 'https://x.test'
})
afterEach(() => { vi.unstubAllGlobals() })

describe('setYouTubeShowcase', () => {
  it('sem admin: negado e RPC não chamada', async () => {
    auth.mockResolvedValue({ ok: false, reason: 'insufficient_access' })
    const r = await (await load())({ locale: 'pt', channelId: CH })
    expect(r).toEqual({ ok: false, error: 'Só quem administra o site pode trocar o canal do site público.' })
    expect(rpc).not.toHaveBeenCalled(); expect(fetchMock).not.toHaveBeenCalled(); expect(revalidateTag).not.toHaveBeenCalled()
  })
  it('sem usuário (unauthenticated): negado, RPC não chamada', async () => {
    auth.mockResolvedValue({ ok: false, reason: 'unauthenticated' })
    const r = await (await load())({ locale: 'pt', channelId: CH })
    expect(r.ok).toBe(false); expect(rpc).not.toHaveBeenCalled()
  })
  it('autoriza pelo site do contexto', async () => {
    await (await load())({ locale: 'pt', channelId: CH })
    expect(auth).toHaveBeenCalledWith('site-ctx')
  })
  it.each([
    ['uuid inválido', { locale: 'pt', channelId: 'abc' }],
    ['idioma inválido', { locale: 'fr', channelId: CH }],
    ['undefined', { locale: 'pt', channelId: undefined }],
  ])('entrada inválida (%s): erro e RPC não chamada', async (_n, input) => {
    const r = await (await load())(input as never)
    expect(r.ok).toBe(false); expect(rpc).not.toHaveBeenCalled()
  })
  it('sucesso: RPC com site do contexto, p_actor da sessão, revalida e dispara metrics do canal', async () => {
    const r = await (await load())({ locale: 'en', channelId: CH })
    expect(r).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledWith('youtube_showcase_set', { p_site_id: 'site-ctx', p_locale: 'en', p_channel_id: CH, p_actor: 'user-1' })
    expect(revalidateTag).toHaveBeenCalledWith('youtube', { expire: 0 })
    expect(revalidatePath).toHaveBeenCalledWith('/')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]![0]).toBe(`https://x.test/api/cron/sync-youtube?mode=metrics&channelId=${CH}`)
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ headers: { Authorization: 'Bearer sec' } })
    expect(fetchMock.mock.calls[0]![1].signal).toBeInstanceOf(AbortSignal)
  })
  it('channelId null: limpa a vitrine, revalida e não dispara', async () => {
    const r = await (await load())({ locale: 'pt', channelId: null })
    expect(r).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledWith('youtube_showcase_set', expect.objectContaining({ p_channel_id: null }))
    expect(revalidateTag).toHaveBeenCalledWith('youtube', { expire: 0 })
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('23505 vira a frase de troca concorrente; nada revalida nem dispara', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '23505', message: 'dup' } })
    const r = await (await load())({ locale: 'pt', channelId: CH })
    expect(r).toEqual({ ok: false, error: 'Outra troca aconteceu agora; recarregue a página.' })
    expect(revalidateTag).not.toHaveBeenCalled(); expect(fetchMock).not.toHaveBeenCalled()
  })
  it('P0001 vira a frase de canal de outro site/idioma', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'showcase_channel_mismatch' } })
    const r = await (await load())({ locale: 'pt', channelId: CH })
    expect(r).toEqual({ ok: false, error: 'Esse canal não é deste site ou deste idioma.' })
    expect(revalidateTag).not.toHaveBeenCalled()
  })
  it('outro erro da RPC: devolve a mensagem, sem revalidar', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '57014', message: 'timeout' } })
    const r = await (await load())({ locale: 'pt', channelId: CH })
    expect(r).toEqual({ ok: false, error: 'Não deu para trocar o canal. Nada mudou. Tente de novo.' })
    expect(captureException).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ tags: expect.objectContaining({ step: 'showcase-set' }) }))
    expect(revalidateTag).not.toHaveBeenCalled()
  })
  it('sem CRON_SECRET: não dispara, avisa o Sentry, mas troca com sucesso', async () => {
    delete process.env.CRON_SECRET
    const r = await (await load())({ locale: 'pt', channelId: CH })
    expect(r).toEqual({ ok: true }); expect(fetchMock).not.toHaveBeenCalled()
    expect(captureMessage).toHaveBeenCalledTimes(1)
  })
  it('canal com sync_enabled=false: recusa antes da RPC', async () => {
    readChannel.mockResolvedValue({ data: { sync_enabled: false }, error: null })
    const r = await (await load())({ locale: 'pt', channelId: CH })
    expect(r).toEqual({ ok: false, error: 'Ligue a sincronização do canal antes de torná-lo vitrine.' })
    expect(rpc).not.toHaveBeenCalled(); expect(fetchMock).not.toHaveBeenCalled(); expect(revalidateTag).not.toHaveBeenCalled()
  })
  it('canal com sync_enabled=true: segue para a RPC', async () => {
    const r = await (await load())({ locale: 'pt', channelId: CH })
    expect(r).toEqual({ ok: true }); expect(rpc).toHaveBeenCalledTimes(1)
  })
  it('channelId null não lê o canal', async () => {
    await (await load())({ locale: 'pt', channelId: null })
    expect(readChannel).not.toHaveBeenCalled()
  })
  it('fetch rejeitado: troca ok e falha vai ao Sentry com tag', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'))
    const r = await (await load())({ locale: 'pt', channelId: CH })
    await new Promise((res) => setTimeout(res, 0))
    expect(r).toEqual({ ok: true })
    expect(captureException).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ tags: expect.objectContaining({ step: 'showcase-metrics' }) }))
  })
  it('fetch com resposta não ok (500): Sentry, troca ok', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500 })
    const r = await (await load())({ locale: 'pt', channelId: CH })
    await new Promise((res) => setTimeout(res, 0))
    expect(r).toEqual({ ok: true }); expect(captureMessage).toHaveBeenCalledTimes(1)
  })
  it('entrada inválida sem permissão: erro de permissão (autorização antes do Zod)', async () => {
    auth.mockResolvedValue({ ok: false, reason: 'insufficient_access' })
    const r = await (await load())({ locale: 'fr', channelId: 'abc' } as never)
    expect(r).toEqual({ ok: false, error: 'Só quem administra o site pode trocar o canal do site público.' })
    expect(auth).toHaveBeenCalledTimes(1)
  })
  it('P0001 com outra mensagem: não vira a frase de mismatch', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'outra_coisa' } })
    const r = await (await load())({ locale: 'pt', channelId: CH })
    expect(r).toEqual({ ok: false, error: 'Não deu para trocar o canal. Nada mudou. Tente de novo.' })
  })
  it('R-1: o aborto do fetch (timeout) é aviso, não exceção, e o prazo é de 30 s', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout')
    const abort = Object.assign(new Error('timed out'), { name: 'TimeoutError' })
    fetchMock.mockRejectedValue(abort)
    const r = await (await load())({ locale: 'pt', channelId: CH })
    await new Promise((res) => setTimeout(res, 0))
    expect(r).toEqual({ ok: true })
    expect(timeoutSpy).toHaveBeenCalledWith(30_000)
    expect(captureException).not.toHaveBeenCalled()
    expect(captureMessage).toHaveBeenCalledWith(expect.stringContaining('metrics do canal novo'), expect.objectContaining({ level: 'warning' }))
    timeoutSpy.mockRestore()
  })
  it('R-2: resposta 200 com "no channels configured" no corpo vai ao Sentry (não falha em verde)', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ status: 'ok', message: 'no channels configured' }) })
    const r = await (await load())({ locale: 'pt', channelId: CH })
    await new Promise((res) => setTimeout(res, 0))
    expect(r).toEqual({ ok: true })
    expect(captureMessage).toHaveBeenCalledTimes(1)
  })
  it('R-2: resposta 200 com corpo normal ou ilegível não avisa', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => { throw new Error('not json') } })
    await (await load())({ locale: 'pt', channelId: CH })
    await new Promise((res) => setTimeout(res, 0))
    expect(captureMessage).not.toHaveBeenCalled()
  })
  it('R-3: erro ao ler o sync_enabled recusa antes da RPC', async () => {
    readChannel.mockResolvedValue({ data: null, error: { message: 'boom' } })
    const r = await (await load())({ locale: 'pt', channelId: CH })
    expect(r).toEqual({ ok: false, error: 'Não deu para conferir a sincronização do canal. Tente de novo.' })
    expect(rpc).not.toHaveBeenCalled(); expect(fetchMock).not.toHaveBeenCalled()
  })
})
