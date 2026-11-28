import { describe, it, expect, vi, beforeEach } from 'vitest'

const success = vi.fn()
const failure = vi.fn()
vi.mock('@/lib/cron-health', () => ({
  recordCronSuccess: (...a: unknown[]) => success(...a),
  recordCronFailure: (...a: unknown[]) => failure(...a),
}))

import { privacyAlarmReasons, evaluatePrivacyAlarm, type AlarmChannel, type AlarmVideo } from '@/lib/youtube/privacy-alarm'
import type { SupabaseClient } from '@supabase/supabase-js'

const NOW = Date.parse('2026-11-27T12:00:00Z')
const ago = (h: number) => new Date(NOW - h * 3_600_000).toISOString()
const ch = (o: Partial<AlarmChannel> = {}): AlarmChannel => ({ id: 'c1', handle: '@c', sync_enabled: true, privacy_anomaly_since: null, ...o })
const vid = (o: Partial<AlarmVideo> = {}): AlarmVideo => ({
  channel_id: 'c1', is_hidden: false, privacy_status: 'public', privacy_checked_at: ago(1), created_at: ago(100), ...o,
})

describe('privacyAlarmReasons', () => {
  it('vitrine com vídeos e privacidade toda null → motivo (i)', () => {
    const nunca = { privacy_status: null, privacy_checked_at: null, created_at: ago(1) }
    const r = privacyAlarmReasons([ch()], [vid(nunca), vid(nunca)], NOW)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatch(/desconhecida/)
  })
  it('vitrine toda confirmada fora do ar (verificada, privacidade null) → (i) sem vídeo, não "desconhecida"', () => {
    const r = privacyAlarmReasons([ch()], [vid({ privacy_status: null }), vid({ privacy_status: null })], NOW)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatch(/fica sem vídeo/)
    expect(r[0]).not.toMatch(/desconhecida/)
  })
  it('fronteira 24 h de (ii): 23 h não, 25 h sim', () => {
    const f = (h: number) => privacyAlarmReasons([ch()], [vid(), vid({ privacy_checked_at: null, created_at: ago(h) })], NOW)
    expect(f(23).some((m) => /sem verificação/.test(m))).toBe(false)
    expect(f(25).some((m) => /sem verificação/.test(m))).toBe(true)
  })
  it('fronteira 36 h de (iii): 35 h não, 37 h sim', () => {
    const f = (h: number) => privacyAlarmReasons([ch()], [vid(), vid({ privacy_checked_at: ago(h) })], NOW)
    expect(f(35).some((m) => /36 h/.test(m))).toBe(false)
    expect(f(37).some((m) => /36 h/.test(m))).toBe(true)
  })
  it('com 1 public → []', () => {
    expect(privacyAlarmReasons([ch()], [vid(), vid({ privacy_status: null })], NOW)).toEqual([])
  })
  it('só unlisted → []', () => {
    expect(privacyAlarmReasons([ch()], [vid({ privacy_status: 'unlisted' })], NOW)).toEqual([])
  })
  it('sem vídeo → []', () => {
    expect(privacyAlarmReasons([ch()], [], NOW)).toEqual([])
  })
  it('privacy_checked_at null e created_at > 24 h → (ii)', () => {
    const r = privacyAlarmReasons([ch()], [vid(), vid({ privacy_checked_at: null, created_at: ago(30) })], NOW)
    expect(r.some((m) => /sem verificação/.test(m))).toBe(true)
  })
  it('privacy_status null com privacy_checked_at recente → sem (ii)', () => {
    const r = privacyAlarmReasons([ch()], [vid(), vid({ privacy_status: null, privacy_checked_at: ago(1) })], NOW)
    expect(r).toEqual([])
  })
  it('vídeo oculto nunca verificado conta em (ii)', () => {
    const r = privacyAlarmReasons([ch()], [vid(), vid({ is_hidden: true, privacy_checked_at: null, created_at: ago(48) })], NOW)
    expect(r.some((m) => /sem verificação/.test(m))).toBe(true)
  })
  it('min(privacy_checked_at) > 36 h → (iii)', () => {
    const r = privacyAlarmReasons([ch()], [vid(), vid({ privacy_checked_at: ago(40) })], NOW)
    expect(r.some((m) => /36 h/.test(m))).toBe(true)
  })
  it('sync_enabled=false → (iv)', () => {
    const r = privacyAlarmReasons([ch({ sync_enabled: false })], [vid()], NOW)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatch(/sincronização desligada/)
  })
  it('privacy_anomaly_since não nulo → (v)', () => {
    const r = privacyAlarmReasons([ch({ privacy_anomaly_since: ago(2) })], [vid()], NOW)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatch(/aguardando confirmação/)
  })
  it('is_hidden=true não conta para (i)', () => {
    const r = privacyAlarmReasons([ch()], [vid({ is_hidden: true, privacy_status: 'public' })], NOW)
    expect(r).toEqual([]) // sem vídeo visível, (i) não dispara
    const r2 = privacyAlarmReasons([ch()], [vid({ privacy_status: null, privacy_checked_at: null, created_at: ago(1) }), vid({ is_hidden: true, privacy_status: 'public' })], NOW)
    expect(r2.some((m) => /desconhecida/.test(m))).toBe(true)
  })
})

function fakeSupabase(opts: { channels?: AlarmChannel[]; videos?: AlarmVideo[]; videosError?: boolean }) {
  const calls: string[] = []
  const ranges: Array<[number, number]> = []
  const from = (table: string) => {
    if (table === 'youtube_channels') {
      return { select: () => ({ eq: async () => ({ data: opts.channels ?? [], error: null }) }) }
    }
    const q = {
      select: () => q,
      in: () => q,
      order: () => { calls.push('order'); return q },
      range: async (from: number, to: number) => {
        calls.push('range')
        ranges.push([from, to])
        return opts.videosError ? { data: null, error: { message: 'boom' } } : { data: (opts.videos ?? []).slice(from, to + 1), error: null }
      },
    }
    return q
  }
  return { client: { from } as unknown as SupabaseClient, calls, ranges }
}

describe('evaluatePrivacyAlarm', () => {
  beforeEach(() => { success.mockClear(); failure.mockClear() })

  it('consulta de vídeos pede order antes de range', async () => {
    const { client, calls } = fakeSupabase({ channels: [ch()], videos: [vid()] })
    await evaluatePrivacyAlarm(client, [], NOW)
    expect(calls).toEqual(['order', 'range'])
  })
  it('1000 vídeos limpos + 1 com 40 h na 2ª página → lê as 2 páginas e falha por (iii)', async () => {
    const videos = [...Array.from({ length: 1000 }, () => vid()), vid({ privacy_checked_at: ago(40) })]
    const { client, calls, ranges } = fakeSupabase({ channels: [ch()], videos })
    const r = await evaluatePrivacyAlarm(client, [], NOW)
    expect(calls).toEqual(['order', 'range', 'order', 'range'])
    expect(ranges).toEqual([[0, 999], [1000, 1999]])
    expect(r.ok).toBe(false)
    expect(r.motivos.some((m) => /36 h/.test(m))).toBe(true)
  })
  it('anomalias não vazio → recordCronFailure mesmo sem motivo', async () => {
    const { client } = fakeSupabase({ channels: [ch()], videos: [vid()] })
    const r = await evaluatePrivacyAlarm(client, ['lote vazio (5 ids)'], NOW)
    expect(r.ok).toBe(false)
    expect(failure).toHaveBeenCalledWith('youtube-privacy', 'lote vazio (5 ids)', 'critical')
    expect(success).not.toHaveBeenCalled()
  })
  it('tudo limpo → recordCronSuccess', async () => {
    const { client } = fakeSupabase({ channels: [ch()], videos: [vid()] })
    const r = await evaluatePrivacyAlarm(client, [], NOW)
    expect(r).toEqual({ ok: true, motivos: [] })
    expect(success).toHaveBeenCalledWith('youtube-privacy', 'critical')
    expect(failure).not.toHaveBeenCalled()
  })
  it('erro de consulta → lança', async () => {
    const { client } = fakeSupabase({ channels: [ch()], videosError: true })
    await expect(evaluatePrivacyAlarm(client, [], NOW)).rejects.toThrow(/boom/)
    expect(success).not.toHaveBeenCalled()
    expect(failure).not.toHaveBeenCalled()
  })
})
