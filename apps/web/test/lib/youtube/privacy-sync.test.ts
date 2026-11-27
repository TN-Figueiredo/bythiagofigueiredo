import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { YouTubeChannelRow } from '@/lib/youtube/types'

vi.mock('@/lib/youtube/api-client', () => ({
  fetchVideoBatch: vi.fn(),
  YouTubeQuotaError: class YouTubeQuotaError extends Error {},
}))

import { refreshPrivacy } from '@/lib/youtube/privacy-sync'
import { fetchVideoBatch } from '@/lib/youtube/api-client'

const mockBatch = vi.mocked(fetchVideoBatch)

function canal(over: Partial<YouTubeChannelRow> = {}): YouTubeChannelRow {
  return { id: 'ch-1', site_id: 'site-1', handle: '@c', showcase: false, privacy_anomaly_since: null, ...over } as YouTubeChannelRow
}
const item = (id: string, privacyStatus = 'public') =>
  ({ youtubeVideoId: id, privacyStatus, embeddable: true, uploadStatus: 'processed', liveBroadcastContent: 'none' }) as never

function ids(n: number, from = 0) {
  return Array.from({ length: n }, (_, i) => `v${String(from + i).padStart(5, '0')}`)
}

interface FakeOpts {
  rpcImpl?: (rows: unknown[]) => unknown
  readError?: string
  rpcError?: string
  updateError?: string
}

function fake(videos: Array<{ youtube_video_id: string; privacy_status: string | null; privacy_checked_at: string | null }>, opts: FakeOpts = {}) {
  const calls: string[] = []
  const eqs: Array<[string, unknown]> = []
  const updateEq: Array<[string, unknown]> = []
  const rpc = vi.fn(async (_n: string, args: { p_rows: unknown[] }) =>
    opts.rpcError
      ? { data: null, error: { message: opts.rpcError } }
      : { data: opts.rpcImpl ? opts.rpcImpl(args.p_rows) : args.p_rows.length, error: null })
  const updates: Array<Record<string, unknown>> = []
  const tables: string[] = []
  const from = vi.fn((table: string) => {
    tables.push(table)
    if (table === 'youtube_videos') {
      let order = false
      const q: Record<string, unknown> = {}
      q.select = () => q
      q.eq = (c: string, v: unknown) => { eqs.push([c, v]); return q }
      q.order = (col: string, o: { ascending: boolean }) => {
        expect(col).toBe('youtube_video_id')
        expect(o.ascending).toBe(true)
        order = true
        return q
      }
      q.range = (a: number, b: number) => {
        calls.push(`range:${a}-${b}:order=${order}`)
        return Promise.resolve(opts.readError
          ? { data: null, error: { message: opts.readError } }
          : { data: videos.slice(a, b + 1), error: null })
      }
      return q
    }
    return {
      update: (v: Record<string, unknown>) => {
        updates.push(v)
        return {
          eq: (c: string, val: unknown) => {
            updateEq.push([c, val])
            return Promise.resolve({ error: opts.updateError ? { message: opts.updateError } : null })
          },
        }
      },
    }
  })
  return { supabase: { from, rpc } as never, rpc, updates, calls, eqs, updateEq, tables }
}

const known = (list: string[], st: string | null = 'public', at: string | null = '2026-01-01T00:00:00Z') =>
  list.map((id) => ({ youtube_video_id: id, privacy_status: st, privacy_checked_at: at }))

beforeEach(() => { mockBatch.mockReset() })

describe('refreshPrivacy', () => {
  it('falha da API no 2º lote: nenhuma chamada à RPC', async () => {
    const list = ids(60)
    const f = fake(known(list))
    mockBatch.mockResolvedValueOnce(list.slice(0, 50).map((i) => item(i))).mockRejectedValueOnce(new Error('boom'))
    await expect(refreshPrivacy(f.supabase, canal(), 'k')).rejects.toThrow('boom')
    expect(f.rpc).not.toHaveBeenCalled()
  })

  it('paginação pede order por youtube_video_id antes de range', async () => {
    const list = ids(3)
    const f = fake(known(list))
    mockBatch.mockResolvedValue(list.map((i) => item(i)))
    await refreshPrivacy(f.supabase, canal(), 'k')
    expect(f.calls).toEqual(['range:0-999:order=true'])
    expect(f.eqs).toContainEqual(['channel_id', 'ch-1'])
    expect(f.rpc).toHaveBeenCalledWith('youtube_videos_privacy_apply', expect.objectContaining({ p_site_id: 'site-1' }))
  })

  it('1001 vídeos: 2 páginas lidas e 21 lotes', async () => {
    const list = ids(1001)
    const f = fake(known(list))
    mockBatch.mockImplementation(async (...a: unknown[]) => (a[0] as string[]).map((i) => item(i)))
    const r = await refreshPrivacy(f.supabase, canal(), 'k')
    expect(f.calls).toEqual(['range:0-999:order=true', 'range:1000-1999:order=true'])
    expect(mockBatch).toHaveBeenCalledTimes(21)
    expect(r.quotaUsed).toBe(21)
    expect(r.written).toBe(1001)
    expect(f.rpc).toHaveBeenCalledTimes(21)
  })

  it('privacy_checked_at de 7 dias e API unlisted: linha vira unlisted', async () => {
    const f = fake(known(['a'], 'public', new Date(Date.now() - 7 * 864e5).toISOString()))
    mockBatch.mockResolvedValue([item('a', 'unlisted')])
    await refreshPrivacy(f.supabase, canal(), 'k')
    const rows = f.rpc.mock.calls[0][1].p_rows as Array<{ youtube_video_id: string; privacy_status: string }>
    expect(rows).toEqual([expect.objectContaining({ youtube_video_id: 'a', privacy_status: 'unlisted' })])
  })

  it('anomalySince set: grava privacy_anomaly_since', async () => {
    // 60 ids com resposta vazia: bem acima de qualquer limiar de lote vazio do plano puro
    const list = ids(60)
    const f = fake(known(list))
    mockBatch.mockResolvedValue([])
    const r = await refreshPrivacy(f.supabase, canal(), 'k')
    expect(f.updates).toHaveLength(1)
    expect(f.updateEq).toEqual([['id', 'ch-1']])
    expect(f.tables).toContain('youtube_channels')
    expect(typeof f.updates[0].privacy_anomaly_since).toBe('string')
    expect(r.anomalias.length).toBeGreaterThan(0)
  })

  it('anomalySince clear: zera privacy_anomaly_since', async () => {
    const f = fake(known(['a']))
    mockBatch.mockResolvedValue([item('a')])
    await refreshPrivacy(f.supabase, canal({ privacy_anomaly_since: '2026-11-01T00:00:00Z' }), 'k')
    expect(f.updates).toEqual([{ privacy_anomaly_since: null }])
    expect(f.updateEq).toEqual([['id', 'ch-1']])
  })

  it('R-1: RPC devolve menos que o lote enviado vira anomalia explícita', async () => {
    const list = ids(3)
    const f = fake(known(list), { rpcImpl: () => 0 })
    mockBatch.mockResolvedValue(list.map((i) => item(i)))
    const r = await refreshPrivacy(f.supabase, canal(), 'k')
    expect(r.written).toBe(0)
    expect(r.anomalias.join(' ')).toMatch(/RPC gravou 0 de 3/)
  })

  it('RPC com tamanho igual ao lote não gera anomalia', async () => {
    const f = fake(known(['a']))
    mockBatch.mockResolvedValue([item('a')])
    const r = await refreshPrivacy(f.supabase, canal(), 'k')
    expect(r.anomalias).toEqual([])
  })

  it('erro na leitura: rejeita e não chama API nem RPC', async () => {
    const f = fake(known(['a']), { readError: 'db fora' })
    await expect(refreshPrivacy(f.supabase, canal(), 'k')).rejects.toThrow(/falha ao ler vídeos do canal: db fora/)
    expect(mockBatch).not.toHaveBeenCalled()
    expect(f.rpc).not.toHaveBeenCalled()
  })

  it('erro da RPC: rejeita, carrega a cota já gasta e não atualiza o canal', async () => {
    const f = fake(known(['a']), { rpcError: 'rpc caiu' })
    mockBatch.mockResolvedValue([item('a', 'unlisted')])
    const err = await refreshPrivacy(f.supabase, canal(), 'k').catch((e) => e)
    expect(err.message).toMatch(/youtube_videos_privacy_apply falhou: rpc caiu/)
    expect(err.quotaUsed).toBe(1)
    expect(f.updates).toEqual([])
  })

  it('RPC devolve data nulo: conta como 0 gravadas e vira anomalia', async () => {
    const f = fake(known(['a']), { rpcImpl: () => null })
    mockBatch.mockResolvedValue([item('a')])
    const r = await refreshPrivacy(f.supabase, canal(), 'k')
    expect(r.written).toBe(0)
    expect(r.anomalias.join(' ')).toMatch(/RPC gravou 0 de 1/)
  })

  it('erro no UPDATE de privacy_anomaly_since: rejeita', async () => {
    const f = fake(known(['a']), { updateError: 'sem permissão' })
    mockBatch.mockResolvedValue([item('a')])
    await expect(refreshPrivacy(f.supabase, canal({ privacy_anomaly_since: '2026-11-01T00:00:00Z' }), 'k'))
      .rejects.toThrow(/falha ao gravar privacy_anomaly_since: sem permissão/)
  })

  it('rodada limpa sem anomalia anterior: não escreve no canal', async () => {
    const f = fake(known(['a']))
    mockBatch.mockResolvedValue([item('a')])
    await refreshPrivacy(f.supabase, canal(), 'k')
    expect(f.updates).toEqual([])
  })
})
