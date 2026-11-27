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
    const r = privacyAlarmReasons([ch()], [vid({ privacy_status: null }), vid({ privacy_status: null })], NOW)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatch(/desconhecida/)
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
    const r2 = privacyAlarmReasons([ch()], [vid({ privacy_status: null }), vid({ is_hidden: true, privacy_status: 'public' })], NOW)
    expect(r2.some((m) => /desconhecida/.test(m))).toBe(true)
  })
})

function fakeSupabase(opts: { channels?: AlarmChannel[]; videos?: AlarmVideo[]; videosError?: boolean }) {
  const calls: string[] = []
  const from = (table: string) => {
    if (table === 'youtube_channels') {
      return { select: () => ({ eq: async () => ({ data: opts.channels ?? [], error: null }) }) }
    }
    const q = {
      select: () => q,
      in: () => q,
      order: () => { calls.push('order'); return q },
      range: async () => {
        calls.push('range')
        return opts.videosError ? { data: null, error: { message: 'boom' } } : { data: opts.videos ?? [], error: null }
      },
    }
    return q
  }
  return { client: { from } as unknown as SupabaseClient, calls }
}

describe('evaluatePrivacyAlarm', () => {
  beforeEach(() => { success.mockClear(); failure.mockClear() })

  it('consulta de vídeos pede order antes de range', async () => {
    const { client, calls } = fakeSupabase({ channels: [ch()], videos: [vid()] })
    await evaluatePrivacyAlarm(client, [], NOW)
    expect(calls).toEqual(['order', 'range'])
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
