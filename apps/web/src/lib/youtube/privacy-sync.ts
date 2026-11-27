import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchVideoBatch, type ParsedVideo } from './api-client'
import { planPrivacyWrite, type KnownVideo } from './privacy-plan'
import type { YouTubeChannelRow } from './types'

/** Erro depois de gastar cota: carrega o gasto para o log não subestimar. */
export class PrivacySyncError extends Error {
  constructor(message: string, readonly quotaUsed: number) {
    super(message)
    this.name = 'PrivacySyncError'
  }
}

const PAGE = 1000
const BATCH = 50

/**
 * Relê privacidade de todos os vídeos do canal (1 unidade de cota por lote de 50) e grava por UPDATE
 * via RPC `youtube_videos_privacy_apply`. Qualquer erro da API lança antes de gravar qualquer coisa.
 */
export async function refreshPrivacy(
  supabase: SupabaseClient,
  channel: YouTubeChannelRow,
  apiKey: string,
): Promise<{ quotaUsed: number; written: number; anomalias: string[] }> {
  const known: KnownVideo[] = []
  for (let i = 0; ; i += PAGE) {
    const { data, error } = await supabase
      .from('youtube_videos')
      .select('youtube_video_id, privacy_status, privacy_checked_at')
      .eq('channel_id', channel.id)
      .order('youtube_video_id', { ascending: true })
      .range(i, i + PAGE - 1)
    if (error) throw new Error(`falha ao ler vídeos do canal: ${error.message}`)
    const page = (data ?? []) as KnownVideo[]
    known.push(...page)
    if (page.length < PAGE) break
  }

  const batches: Array<{ ids: string[]; items: ParsedVideo[] }> = []
  let quotaUsed = 0
  for (let i = 0; i < known.length; i += BATCH) {
    const ids = known.slice(i, i + BATCH).map((k) => k.youtube_video_id)
    const items = await fetchVideoBatch(ids, apiKey)
    quotaUsed += 1
    batches.push({ ids, items })
  }

  const plan = planPrivacyWrite({ known, batches, anomalySince: channel.privacy_anomaly_since })
  const anomalias = [...plan.anomalias]

  let written = 0
  for (let i = 0; i < plan.rows.length; i += BATCH) {
    const block = plan.rows.slice(i, i + BATCH)
    const { data, error } = await supabase.rpc('youtube_videos_privacy_apply', {
      p_site_id: channel.site_id,
      p_rows: block,
    })
    if (error) throw new PrivacySyncError(`youtube_videos_privacy_apply falhou: ${error.message}`, quotaUsed)
    // R-1 (Phil): a RPC devolve quantas linhas atualizou; menos que o lote enviado não dá erro no banco.
    const n = typeof data === 'number' ? data : 0
    written += n
    if (n < block.length) {
      anomalias.push(`privacidade: RPC gravou ${n} de ${block.length} linhas do lote em ${channel.handle}`)
    }
  }

  if (plan.anomalySince !== 'keep') {
    const { error } = await supabase
      .from('youtube_channels')
      .update({ privacy_anomaly_since: plan.anomalySince === 'set' ? new Date().toISOString() : null })
      .eq('id', channel.id)
    if (error) throw new PrivacySyncError(`falha ao gravar privacy_anomaly_since: ${error.message}`, quotaUsed)
  }

  return { quotaUsed, written, anomalias }
}
