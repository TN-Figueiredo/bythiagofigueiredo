import type { SupabaseClient } from '@supabase/supabase-js'
import { recordCronFailure, recordCronSuccess } from '@/lib/cron-health'

export interface AlarmChannel { id: string; handle: string; sync_enabled: boolean; privacy_anomaly_since: string | null }
export interface AlarmVideo {
  channel_id: string
  is_hidden: boolean
  privacy_status: string | null
  privacy_checked_at: string | null
  created_at: string
}

const H = 3_600_000
const PAGE = 1000

/** Condições (i)–(v) da spec 4.7, por canal vitrine. Agrupa por canal em O(C+V). */
export function privacyAlarmReasons(channels: AlarmChannel[], videos: AlarmVideo[], nowMs: number): string[] {
  const byChannel = new Map<string, AlarmVideo[]>()
  for (const v of videos) {
    const list = byChannel.get(v.channel_id)
    if (list) list.push(v)
    else byChannel.set(v.channel_id, [v])
  }

  const reasons: string[] = []
  for (const ch of channels) {
    const vs = byChannel.get(ch.id) ?? []

    // (i) há vídeo visível e nenhum com privacidade conhecida (public/unlisted); oculto não conta.
    let hasVisible = false
    let hasKnown = false
    let allChecked = true
    for (const v of vs) {
      if (v.is_hidden) continue
      hasVisible = true
      if (v.privacy_checked_at === null) allChecked = false
      if (v.privacy_status === 'public' || v.privacy_status === 'unlisted') { hasKnown = true; break }
    }
    if (hasVisible && !hasKnown) {
      reasons.push(allChecked
        ? `${ch.handle}: nenhum vídeo público ou não listado; a home deste idioma fica sem vídeo`
        : `${ch.handle}: privacidade de todos os vídeos visíveis é desconhecida`)
    }

    // (ii) nunca verificado e criado há mais de 24 h (todos os vídeos, ocultos inclusive).
    // (iii) min(privacy_checked_at) > 36 h.
    let neverChecked = 0
    let minChecked = Infinity
    for (const v of vs) {
      if (v.privacy_checked_at === null) {
        if (nowMs - Date.parse(v.created_at) > 24 * H) neverChecked++
      } else {
        const t = Date.parse(v.privacy_checked_at)
        if (t < minChecked) minChecked = t
      }
    }
    if (neverChecked > 0) reasons.push(`${ch.handle}: ${neverChecked} vídeos sem verificação de privacidade há mais de 24 h`)
    if (minChecked !== Infinity && nowMs - minChecked > 36 * H) reasons.push(`${ch.handle}: verificação de privacidade parada há mais de 36 h`)

    // (iv)
    if (!ch.sync_enabled) reasons.push(`${ch.handle}: canal vitrine com sincronização desligada`)
    // (v)
    if (ch.privacy_anomaly_since !== null) reasons.push(`${ch.handle}: anomalia de privacidade aguardando confirmação`)
  }
  return reasons
}

export async function evaluatePrivacyAlarm(
  supabase: SupabaseClient,
  anomalias: string[],
  nowMs: number = Date.now(),
): Promise<{ ok: boolean; motivos: string[] }> {
  const { data: chData, error: chErr } = await supabase
    .from('youtube_channels')
    .select('id, handle, sync_enabled, privacy_anomaly_since')
    .eq('showcase', true)
  if (chErr) throw new Error(`youtube-privacy: falha ao ler canais vitrine: ${chErr.message}`)
  const channels = (chData ?? []) as AlarmChannel[]

  const videos: AlarmVideo[] = []
  if (channels.length > 0) {
    const channelIds = channels.map((c) => c.id)
    for (let i = 0; ; i += PAGE) {
      const { data, error } = await supabase
        .from('youtube_videos')
        .select('channel_id, is_hidden, privacy_status, privacy_checked_at, created_at')
        .in('channel_id', channelIds)
        .order('id')
        .range(i, i + PAGE - 1)
      if (error) throw new Error(`youtube-privacy: falha ao ler vídeos: ${error.message}`)
      const page = (data ?? []) as AlarmVideo[]
      videos.push(...page)
      if (page.length < PAGE) break
    }
  }

  const motivos = [...anomalias, ...privacyAlarmReasons(channels, videos, nowMs)]
  const ok = motivos.length === 0
  if (ok) await recordCronSuccess('youtube-privacy', 'critical')
  else await recordCronFailure('youtube-privacy', motivos.join('; '), 'critical')
  return { ok, motivos }
}
