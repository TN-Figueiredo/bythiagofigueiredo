// @vitest-environment node
/** Lógica nova da página do YouTube (bloco "Canal no site público"): contagem pública, OAuth e erro de carga sem cache. */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const captureException = vi.fn()
vi.mock('@sentry/nextjs', () => ({ captureException: (...a: unknown[]) => captureException(...a) }))

import { loadShowcaseData } from '@/lib/youtube/showcase-data'

let countErr: boolean
let connRows: Array<{ account_id: string | null }>
let connErr: boolean
const fake = () => ({
  from: (table: string) => {
    const q: Record<string, unknown> = {}
    const chain = () => q
    q.select = chain; q.eq = chain; q.is = chain
    if (table === 'youtube_videos') {
      let ch = ''
      q.eq = (col: string, v: string) => { if (col === 'channel_id') ch = v; return q }
      ;(q as { then: unknown }).then = (res: (v: unknown) => void) =>
        res(countErr ? { error: { message: 'boom' }, count: null } : { error: null, count: ch === 'c1' ? 12 : 0 })
    } else {
      ;(q as { then: unknown }).then = (res: (v: unknown) => void) =>
        res(connErr ? { error: { message: 'conn' }, data: null } : { error: null, data: connRows })
    }
    return q
  },
}) as never

const CHANNELS = [{ id: 'c1' }, { id: 'c2' }]
beforeEach(() => { captureException.mockReset(); countErr = false; connErr = false; connRows = [{ account_id: 'UC1' }] })

describe('loadShowcaseData', () => {
  it('contagem falha: error true e o Sentry é chamado com a tag', async () => {
    countErr = true
    const r = await loadShowcaseData(fake(), 's', CHANNELS)
    expect(r.error).toBe(true)
    expect(captureException).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ tags: expect.objectContaining({ step: 'showcase-load' }) }))
  })
  it('segunda chamada com a contagem de volta: o erro some (nada fica em cache)', async () => {
    countErr = true
    expect((await loadShowcaseData(fake(), 's', CHANNELS)).error).toBe(true)
    countErr = false
    const r = await loadShowcaseData(fake(), 's', CHANNELS)
    expect(r.error).toBe(false)
    expect(r.publicCounts.get('c1')).toBe(12)
    expect(r.publicCounts.get('c2')).toBe(0)
  })
  it('erro ao ler as conexões também é erro de carga', async () => {
    connErr = true
    expect((await loadShowcaseData(fake(), 's', CHANNELS)).error).toBe(true)
  })
  it('conexão viva marca o canal; sem conexão fica fora; account_id nulo é ignorado', async () => {
    connRows = [{ account_id: 'UC1' }, { account_id: null }]
    const r = await loadShowcaseData(fake(), 's', CHANNELS)
    expect(r.oauthAccounts.has('UC1')).toBe(true)
    expect(r.oauthAccounts.has('UC2')).toBe(false)
    expect(r.oauthAccounts.size).toBe(1)
  })
})
