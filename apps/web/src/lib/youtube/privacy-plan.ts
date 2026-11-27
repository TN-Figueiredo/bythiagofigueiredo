import type { ParsedVideo } from './api-client'

export interface PrivacyRow {
  youtube_video_id: string
  privacy_status: 'public' | 'unlisted' | 'private' | null
  embeddable: boolean | null
  upload_status: string | null
  live_broadcast_content: string | null
}
export interface KnownVideo {
  youtube_video_id: string
  privacy_status: string | null
  privacy_checked_at: string | null
}
export interface PrivacyPlanInput {
  known: KnownVideo[]
  batches: Array<{ ids: string[]; items: ParsedVideo[] }>
  anomalySince: string | null
}
export interface PrivacyPlan {
  rows: PrivacyRow[]
  anomalias: string[]
  anomalySince: 'set' | 'clear' | 'keep'
}

const EMPTY_BATCH_MIN_IDS = 5
const PCT_MIN_N = 10
const PCT_LIMIT = 0.5
const VALID_PRIVACY = new Set(['public', 'unlisted', 'private'])

function nullRow(id: string): PrivacyRow {
  return { youtube_video_id: id, privacy_status: null, embeddable: null, upload_status: null, live_broadcast_content: null }
}

function presentRow(v: ParsedVideo): PrivacyRow {
  // R-2 (Phil): valor de privacidade desconhecido vira null antes de chegar na RPC.
  const raw: unknown = v.privacyStatus
  const privacy = typeof raw === 'string' && VALID_PRIVACY.has(raw) ? (raw as PrivacyRow['privacy_status']) : null
  return {
    youtube_video_id: v.youtubeVideoId,
    privacy_status: privacy,
    embeddable: typeof v.embeddable === 'boolean' ? v.embeddable : null,
    upload_status: v.uploadStatus ?? null,
    live_broadcast_content: v.liveBroadcastContent ?? null,
  }
}

export function planPrivacyWrite(input: PrivacyPlanInput): PrivacyPlan {
  const knownById = new Map<string, KnownVideo>()
  for (const k of input.known) knownById.set(k.youtube_video_id, k)
  const confirmedNull = (id: string): boolean => {
    const k = knownById.get(id)
    return !!k && k.privacy_status === null && k.privacy_checked_at !== null
  }

  const present = new Map<string, PrivacyRow>() // o último item da API vence
  const novosAusentes: string[] = [] // ausentes não confirmados nulos (lotes respondidos)
  const ausentesConfirmados: string[] = [] // ausentes já confirmados nulos (lotes respondidos)
  const emptyBatchIds: string[] = [] // ids de lotes vazios
  let n = 0

  for (const batch of input.batches) {
    // Phil I-1: a guarda de lote vazio conta só ids ainda não confirmados nulos; confirmados nulos voltam vazios por direito.
    const pendentes = batch.ids.filter((id) => !confirmedNull(id))
    if (pendentes.length >= EMPTY_BATCH_MIN_IDS && batch.items.length === 0) {
      emptyBatchIds.push(...pendentes)
      for (const id of batch.ids) if (confirmedNull(id)) ausentesConfirmados.push(id)
      continue
    }
    const seen = new Set<string>()
    for (const item of batch.items) {
      seen.add(item.youtubeVideoId)
      present.set(item.youtubeVideoId, presentRow(item))
    }
    for (const id of batch.ids) {
      if (!confirmedNull(id)) n++
      if (seen.has(id)) continue
      if (confirmedNull(id)) ausentesConfirmados.push(id)
      else novosAusentes.push(id)
    }
  }

  // Limite declarado (Phil M-4): a confirmação é por canal, não por id; dois blips seguidos com ids diferentes
  // confirmam ids vistos ausentes uma só vez (falha fechada: o vídeo some da home por 1 rodada).
  const emptyBatchAnomaly = emptyBatchIds.length > 0
  const pctAnomaly = n >= PCT_MIN_N && novosAusentes.length / n > PCT_LIMIT
  const anomaly = emptyBatchAnomaly || pctAnomaly

  const rows = new Map<string, PrivacyRow>(present)
  const anomalias: string[] = []
  let anomalySince: PrivacyPlan['anomalySince']

  if (!anomaly) {
    for (const id of ausentesConfirmados) if (!present.has(id)) rows.set(id, nullRow(id))
    for (const id of novosAusentes) if (!present.has(id)) rows.set(id, nullRow(id))
    anomalySince = input.anomalySince !== null ? 'clear' : 'keep'
  } else if (input.anomalySince === null) {
    // 1ª rodada anômala: retém os novos ausentes e o lote vazio; grava presentes e ausentes já confirmados.
    for (const id of ausentesConfirmados) if (!present.has(id)) rows.set(id, nullRow(id))
    if (emptyBatchAnomaly) anomalias.push(`lote vazio (${emptyBatchIds.length} ids)`)
    if (pctAnomaly) anomalias.push(`${novosAusentes.length} de ${n} vídeos sumiram da API; espero 1 rodada para confirmar`)
    anomalySince = 'set'
  } else {
    // 2ª rodada anômala: confirma e grava todos os nulos.
    for (const id of ausentesConfirmados) if (!present.has(id)) rows.set(id, nullRow(id))
    for (const id of novosAusentes) if (!present.has(id)) rows.set(id, nullRow(id))
    for (const id of emptyBatchIds) if (!present.has(id)) rows.set(id, nullRow(id))
    const total = novosAusentes.length + emptyBatchIds.length
    anomalias.push(`confirmado: ${total} vídeos saíram do ar`)
    anomalySince = 'clear'
  }

  return { rows: [...rows.values()], anomalias, anomalySince }
}
