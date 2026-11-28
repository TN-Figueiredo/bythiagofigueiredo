/**
 * Cadastro de canais próprios (/cms/youtube): tipos, textos de tela e regras puras, usados pelas actions e pela tela.
 * Puro: sem banco, sem relógio. Os textos são os do mockup aprovado (docs/superpowers/mockups/2026-10-04-multi-canal).
 */
import { z } from 'zod'
import { CHANNEL_LOCALES, channelLocaleDef, type ChannelLocale } from './channel-locales'
import { isNicheSlug } from './observatorio/niche'
import { showcaseChannels } from './showcase'
import type { CampoNome } from './ab-restore'

/* ------------------------------------------------------------------ slug */

/** A forma do slug de um canal: a mesma do CHECK youtube_channels_slug_check. A normalização a partir do handle mora no banco. */
export const CHANNEL_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const CHANNEL_SLUG_MIN = 2, CHANNEL_SLUG_MAX = 32
export function isChannelSlug(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length >= CHANNEL_SLUG_MIN && raw.length <= CHANNEL_SLUG_MAX && CHANNEL_SLUG_RE.test(raw)
}

/**
 * O slug de um nicho novo, saído do nome: sem acento, minúsculo, hífens, no máximo 24 caracteres. Pode devolver algo
 * que não é um slug válido ('' para um nome só de símbolos, 'todos' para um reservado): quem chama confere com isNicheSlug.
 */
export function nicheSlugFromLabel(label: string): string {
  return label.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24).replace(/-+$/, '')
}
/**
 * O rótulo de um nicho como vai para o banco: aparado, espaços internos colapsados, 1 a 24 caracteres, e só letras
 * (com acento), números, espaço, hífen e &. Quebra de linha, tabulação, aspas e pontuação ficam de fora: o rótulo
 * entra em frases e em expressões regulares do Observatório. null = o nome não serve.
 */
const NICHE_LABEL_RE = /^[\p{L}\p{N}&-]+(?: [\p{L}\p{N}&-]+)*$/u
export function normalizeNicheLabel(raw: string): string | null {
  if (/[\r\n\t\f\v]/.test(raw)) return null
  const label = raw.trim().replace(/ +/g, ' ')
  return label.length >= 1 && label.length <= 24 && NICHE_LABEL_RE.test(label) ? label : null
}
/** O slug do nicho que este nome criaria, ou null quando o nome não serve. */
export function nicheSlugOrNull(label: string): string | null {
  const clean = normalizeNicheLabel(label)
  if (clean == null) return null
  const slug = nicheSlugFromLabel(clean)
  return isNicheSlug(slug) ? slug : null
}

/* ------------------------------------------------------------------ tipos que cruzam action ↔ tela */

/** Um nicho do site como a tela o mostra. competitors null = a contagem não pôde ser lida (não se inventa zero). */
export interface NicheView {
  slug: string
  label: string
  dark: string
  light: string
  builtin: boolean
  /** canais próprios neste nicho */
  channels: number
  competitors: number | null
}

/** O que o lookup do YouTube trouxe. Nada aqui é inventado pela tela. */
export interface ChannelLookup {
  channelId: string
  handle: string
  name: string
  description: string | null
  uploadsPlaylistId: string
  subscriberCount: number
  videoCount: number
  thumbnailUrl: string | null
  bannerUrl: string | null
  customUrl: string | null
}
export type LookupChannelResult =
  /** slug: o slug livre que o banco sugere para este handle; null quando o banco ainda não tem a coluna. */
  | { ok: true; channel: ChannelLookup; slug: string | null }
  | { ok: false; error: string }

export interface AddChannelInput extends ChannelLookup {
  locale: ChannelLocale
  niche: string | null
  /** null = o banco deriva do handle. */
  slug: string | null
}
export type AddChannelResult =
  | { ok: true; id: string; slug: string | null }
  /** field: embaixo de que campo o erro aparece. */
  | { ok: false; error: string; field?: 'slug' | 'niche' | 'handle' }

export interface ChannelIdentityInput { channel_id: string; locale: ChannelLocale; niche: string | null }
export type SimpleResult = { ok: true } | { ok: false; error: string }
/** Frases da vitrine que são contrato entre a action e a tela (a tela reage a elas): um só lugar. */
export const SHOWCASE_TEXT = {
  syncOffFirst: 'Ligue a sincronização do canal antes de torná-lo vitrine.',
  concurrent: 'Outra troca aconteceu agora; recarregue a página.',
  failed: 'Não deu para trocar o canal. Nada mudou. Tente de novo.',
} as const
export type CreateNicheResult = { ok: true; slug: string } | { ok: false; error: string }

/** Um teste A/B que impede a remoção: começou e não terminou, ou está na fila (o cron o inicia sozinho). */
export interface RemovalBlocker {
  id: string
  name: string
  status: 'active' | 'paused' | 'queued'
  /** ISO; null quando o banco não tem a data. */
  since: string | null
  videoTitle: string
}
export interface RemovalImpact {
  name: string
  slug: string
  videos: number
  comments: number
  syncLogs: number
  /** Testes A/B encerrados ou arquivados, apagados junto. */
  abTests: number
  /** Rascunhos de teste A/B (nunca rodaram), apagados junto. */
  abDrafts: number
  analyses: number
  tasks: number
  notes: number
  /** Notificações de um vídeo, teste ou ciclo do canal, apagadas junto. */
  notifications: number
  /** Conexões OAuth do YouTube deste canal, desligadas junto. */
  connections: number
  /** Itens do pipeline que ficam, sem o vínculo. */
  pipelineLinks: number
  /** Linhas da coleta (metadados diários, relatórios, jobs, tentativas) que apontam para o canal. Maior que zero impede a remoção. */
  serieColetada: number
  blockers: RemovalBlocker[]
  /**
   * Restaurações do A/B que ficaram pendentes em vídeos do canal (emenda 39). Depois da remoção só o YouTube Studio corrige.
   * `null` = a leitura falhou (nunca lista vazia no lugar de erro). Não bloqueia a remoção.
   */
  restauracoesPendentes: RestauracaoPendente[] | null
}
export type EstadoPendente = 'falhou' | 'desistiu' | 'em_andamento' | 'pulado_drift' | 'pulado_sem_original'
export interface RestauracaoPendente {
  testId: string
  videoTitulo: string
  campo: CampoNome
  estado: EstadoPendente
  /** "a variante B", "o original", "o título editado por fora" ou "não se sabe". */
  noAr: string
}
export const RESTAURACOES_NAO_CONFERIDAS = 'Não foi possível conferir restaurações pendentes deste canal. Confira os testes A/B dele antes de remover.'
/** Uma frase por restauração pendente. */
export function restauracaoLinha(r: RestauracaoPendente): string {
  const campo = r.campo === 'title' ? 'título' : 'thumbnail'
  const artigo = r.campo === 'title' ? 'O' : 'A'
  const fim = ' Depois da remoção, só o YouTube Studio corrige.'
  const v = r.videoTitulo.trim() || '(sem título)'
  if (r.noAr === 'não se sabe') return `Não se sabe o que está no ar ${r.campo === 'title' ? 'no título' : 'na thumbnail'} do vídeo ${v}.${fim}`
  if (r.estado === 'pulado_drift') return `${artigo} ${campo} do vídeo ${v} foi editado por fora.${fim}`
  // Voltando ao original e ainda em andamento: quase terminou, sem alarme.
  if (r.estado === 'em_andamento' && r.noAr === 'o original') return `A restauração d${artigo === 'O' ? 'o' : 'a'} ${campo} do vídeo ${v} ainda está em andamento e deve terminar com o original. Se não terminar antes da remoção, só o YouTube Studio corrige.`
  return `${artigo} ${campo} do vídeo ${v} ficou com ${r.noAr}.${fim}`
}
export type RemovalImpactResult = { ok: true; impact: RemovalImpact } | { ok: false; error: string }
export type RemoveChannelResult =
  | { ok: true }
  /** blockers presente = a remoção foi recusada por teste A/B rodando; nada foi apagado. */
  | { ok: false; error: string; blockers?: RemovalBlocker[] }

/* ------------------------------------------------------------------ o que as funções do banco devolvem */

const count = z.number().int().min(0)
const impactRow = z.object({
  status: z.enum(['ok', 'blocked', 'removed', 'serie_coletada']),
  name: z.string(),
  slug: z.string(),
  videos: count, comments: count, sync_logs: count, ab_tests: count, ab_drafts: count, analyses: count, tasks: count, notes: count,
  notifications: count, connections: count, pipeline_links: count,
  // Ausente quando o banco ainda não tem a migration do L1b: vale 0 (a função antiga não bloqueia por série).
  serie_coletada: count.default(0),
  blockers: z.array(z.object({
    id: z.string(),
    name: z.string(),
    status: z.enum(['active', 'paused', 'queued']),
    started_at: z.string().nullable(),
    paused_at: z.string().nullable(),
    video_title: z.string(),
  })),
})
export type RemovalRpc =
  | { status: 'ok' | 'blocked' | 'removed' | 'serie_coletada'; impact: RemovalImpact }
  | { status: 'not_found' | 'slug_mismatch' }
  /** O banco devolveu algo que este código não entende: nunca tratado como sucesso. */
  | { status: 'invalid' }

/** Lê o jsonb de youtube_channel_removal_impact / youtube_channel_remove. */
export function parseRemovalRpc(raw: unknown): RemovalRpc {
  const status = typeof raw === 'object' && raw !== null && 'status' in raw ? (raw as { status: unknown }).status : null
  if (status === 'not_found' || status === 'slug_mismatch') return { status }
  const p = impactRow.safeParse(raw)
  if (!p.success) return { status: 'invalid' }
  const r = p.data
  return {
    status: r.status,
    impact: {
      name: r.name, slug: r.slug, videos: r.videos, comments: r.comments, syncLogs: r.sync_logs, abTests: r.ab_tests, abDrafts: r.ab_drafts,
      analyses: r.analyses, tasks: r.tasks, notes: r.notes, notifications: r.notifications, connections: r.connections, pipelineLinks: r.pipeline_links,
      serieColetada: r.serie_coletada,
      // preenchido pela action (leitura própria); aqui ainda não foi conferido
      restauracoesPendentes: [],
      blockers: r.blockers.map(b => ({
        id: b.id, name: b.name, status: b.status, videoTitle: b.video_title,
        since: b.status === 'queued' ? null : b.status === 'paused' ? (b.paused_at ?? b.started_at) : b.started_at,
      })),
    },
  }
}

/* ------------------------------------------------------------------ textos */

export const CHANNEL_TEXT = {
  slugTaken: (slug: string, name: string) => `Slug “${slug}” is already used by “${name}”.`,
  alreadyRegistered: (slug: string) => `This channel is already registered as “${slug}”.`,
  nicheNotFound: 'Niche not found. Reload the page and try again.',
  nicheLabelTaken: (label: string) => `A niche named “${label}” already exists.`,
  nicheNameInvalid: 'Choose another name for this niche.',
  channelNotFound: 'Channel not found',
  /* fora do mockup (ver o relatório da Task 7) */
  slugInvalid: 'Use lowercase letters, numbers and hyphens (2 to 32 characters).',
  slugMismatch: 'Slug confirmation does not match',
  removalUnavailable: 'Channel removal is not available yet: a database update is pending. Nothing was deleted.',
  serieColetada: 'Este canal tem série coletada. Apagar a série é um passo manual, descrito no runbook.',
  nichesUnavailable: 'Niches cannot be created yet: a database update is pending.',
  sameLanguageUnavailable: 'A second channel in the same language cannot be saved yet: a database update is pending.',
  saveFailed: 'Error saving',
} as const

const s = (n: number, one: string, many: string) => (n === 1 ? one : many)

/**
 * As linhas "isto será apagado". As seis do mockup aparecem sempre, mesmo com zero; rascunhos de teste e notificações
 * só entram quando existem.
 */
export function removalLines(i: RemovalImpact): Array<{ key: string; count: number; text: string }> {
  const all = [
    { key: 'videos', count: i.videos, text: `${s(i.videos, 'video', 'videos')}, with ${s(i.videos, 'its', 'their')} analytics, grades and optimization cycles` },
    { key: 'comments', count: i.comments, text: s(i.comments, 'curated comment', 'curated comments') },
    { key: 'syncLogs', count: i.syncLogs, text: s(i.syncLogs, 'sync log entry', 'sync log entries') },
    { key: 'abTests', count: i.abTests, text: `${s(i.abTests, 'finished A/B test', 'finished A/B tests')}, with ${s(i.abTests, 'its', 'their')} variants and results` },
    { key: 'abDrafts', count: i.abDrafts, text: s(i.abDrafts, 'draft A/B test', 'draft A/B tests') },
    { key: 'analyses', count: i.analyses, text: `${s(i.analyses, 'intelligence analysis', 'intelligence analyses')} and ${i.tasks} ${s(i.tasks, 'queued task', 'queued tasks')}` },
    { key: 'notes', count: i.notes, text: s(i.notes, 'note', 'notes') },
    { key: 'notifications', count: i.notifications, text: `${s(i.notifications, 'notification', 'notifications')} about its videos and tests` },
  ]
  return all.filter(l => l.count > 0 || (l.key !== 'abDrafts' && l.key !== 'notifications'))
}
/** A conexão OAuth do YouTube do canal é desligada junto; null quando o canal não tem conexão viva. */
export function removalConnectionLine(i: RemovalImpact): string | null {
  return i.connections > 0 ? 'The YouTube connection of this channel is disconnected and its saved tokens are erased.' : null
}
/** "6 pipeline items" + " keep their content and lose the link to their video." */
export function removalKeepLine(i: RemovalImpact): { strong: string; rest: string } {
  const n = i.pipelineLinks
  return {
    strong: `${n} ${s(n, 'pipeline item', 'pipeline items')}`,
    rest: n === 1 ? ' keeps its content and loses the link to its video.' : ' keep their content and lose the link to their video.',
  }
}
export const removalTitle = (name: string) => `Remove “${name}”?`
export const blockedTitle = (name: string) => `“${name}” cannot be removed yet`
/** "is running" só quando todos os testes estão rodando; com algum pausado ou na fila, a frase diz que não terminaram. */
export function blockedLead(blockers: readonly RemovalBlocker[]): string {
  const many = blockers.length > 1
  if (blockers.every(b => b.status === 'active')) {
    return many ? 'A/B tests are running on its videos. Stop them first:' : 'An A/B test is running on one of its videos. Stop it first:'
  }
  return many ? 'A/B tests on its videos have not finished. Stop them first:' : 'An A/B test on one of its videos has not finished. Stop it first:'
}
/** " · running since Oct 18, on “<vídeo>”"; sem a data quando o banco não a tem. */
export function blockerDetail(b: RemovalBlocker, fmt: (iso: string) => string): string {
  const when = b.status === 'queued' ? 'queued, '
    : b.since ? `${b.status === 'paused' ? 'paused' : 'running'} since ${fmt(b.since)}, ` : b.status === 'paused' ? 'paused, ' : ''
  return `· ${when}on “${b.videoTitle}”`
}

/** "no channels yet" / "1 channel" / "3 channels", e os concorrentes do nicho quando a contagem existe. */
export function nicheUsage(channels: number, competitors: number | null): string {
  const own = channels === 0 ? 'no channels yet' : `${channels} ${s(channels, 'channel', 'channels')}`
  return competitors == null ? own : `${own} · ${competitors} ${s(competitors, 'competitor', 'competitors')}`
}

/* ------------------------------------------------------------------ troca de idioma: efeito no site público */

/** Um canal como a regra da vitrine o lê (showcase.ts), mais o nome para a frase. */
export interface LanguageChannel { id: string; name: string; locale: string; created_at?: string | null; showcase: boolean }

/**
 * O site público mostra um canal por idioma: o marcado no CMS. A regra NÃO é reescrita aqui: é showcaseChannels, de
 * showcase.ts. O canal movido de idioma perde a marca (vira showcase: false). Diz em que idiomas a vitrine muda se `channelId` passar a `next`: o chip do
 * idioma e o nome do canal que passa a aparecer (null = o idioma fica sem canal). Lista vazia = o site não muda.
 */
export function languageChangeEffect(channels: readonly LanguageChannel[], channelId: string, next: string): Array<{ chip: string; name: string | null }> {
  if (channels.find(c => c.id === channelId)?.locale === next) return []
  const after = channels.map(c => (c.id === channelId ? { ...c, locale: next, showcase: false } : c))
  const was = new Map(showcaseChannels(channels).map(c => [c.locale, c]))
  const now = new Map(showcaseChannels(after).map(c => [c.locale, c]))
  const locales = [...new Set([...CHANNEL_LOCALES.map(l => l.id as string), ...was.keys(), ...now.keys()])]
  const out: Array<{ chip: string; name: string | null }> = []
  for (const l of locales) {
    const a = was.get(l) ?? null, b = now.get(l) ?? null
    if ((a?.id ?? null) !== (b?.id ?? null)) out.push({ chip: channelLocaleDef(l).chip, name: b?.name ?? null })
  }
  return out
}
export const LANGUAGE_CHANGE_LEAD = 'The public site shows the channel chosen for each language.'
export const languageChangeTitle = (next: string) => `Change language to ${channelLocaleDef(next).chip}?`
export function languageChangeLines(channels: readonly LanguageChannel[], channelId: string, next: string): string[] {
  const effect = languageChangeEffect(channels, channelId, next)
  if (effect.length === 0) return ['The public site does not change.']
  return effect.map(e => (e.name === null ? `${e.chip} will show no channel.` : `${e.chip} will show “${e.name}”.`))
}
