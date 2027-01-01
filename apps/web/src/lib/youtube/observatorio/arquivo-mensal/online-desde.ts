/** Manutenção M5 (02 §10.4, itens 34, 35, 81): desde quando cada série está online. Nulo = nada saiu. Não lido = "não medido", nunca 365 dias. */
import * as Sentry from '@sentry/nextjs'
import { z } from 'zod'
import type { SupabaseClient } from '@supabase/supabase-js'
import { spDateStart } from '../time'

export type TabelaDaSerie = 'competitor_video_daily' | 'competitor_video_early' | 'competitor_video_hourly'
const TABELAS: readonly TabelaDaSerie[] = ['competitor_video_daily', 'competitor_video_early', 'competitor_video_hourly']
export type OnlineDesde =
  | { lido: true; porTabela: Record<TabelaDaSerie, number | null> }
  | { lido: false; porque: 'funcao_ausente' | 'erro_do_banco' | 'fora_do_esquema' | 'divergencia' }
const DIA = 86_400_000
/** Dias de cada mês de um ano não bissexto, em sequência circular: a menor soma de n meses seguidos é a garantia de dias online. */
const MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
export function minDias(meses: number): number {
  let menor = Infinity
  for (let i = 0; i < 12; i++) { let s = 0; for (let k = 0; k < meses; k++) s += MES[(i + k) % 12]!; menor = Math.min(menor, s) }
  return menor
}
/** Dias online garantidos pela política: a soma mínima de `window_months` meses seguidos (89 para a série e para a horária: o mínimo que as duas guardam, 3 meses). */
export const JANELA_MINIMA_DIAS: Record<TabelaDaSerie, number> = { competitor_video_daily: minDias(3), competitor_video_early: minDias(3), competitor_video_hourly: minDias(3) }
const Linha = z.object({ class: z.string(), table_name: z.string(), online_since: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(), divergencia: z.boolean() }).strict()
const TAGS = { component: 'observatorio', step: 'online-desde' }
const avisados = new Set<string>()
/** Teto de chaves distintas por instância (a chave de erro do banco leva o código: um timeout cedo não esconde um 42501 depois). */
const MAX_AVISOS = 10
/** Sentry com limite: cada tipo sai 1× por instância (o resto vira console.warn), para um estado repetido não gastar a cota de eventos. */
export function avisarUmaVez(tipo: string, msg: string, level: 'warning' | 'error', extra?: Record<string, unknown>): void {
  if (avisados.has(tipo) || avisados.size >= MAX_AVISOS) { console.warn(msg); return }
  avisados.add(tipo)
  Sentry.captureMessage(msg, { level, tags: { ...TAGS, tipo }, ...(extra ? { extra } : {}) })
}
/** Só para teste: esquece o que já foi avisado. */
export function _esquecerAvisos(): void { avisados.clear() }
const NADA_SAIU: OnlineDesde = { lido: true, porTabela: { competitor_video_daily: null, competitor_video_early: null, competitor_video_hourly: null } }

export function lerOnlineDesdeBruto(bruto: unknown): OnlineDesde {
  const r = z.array(Linha).safeParse(bruto)
  if (!r.success) return { lido: false, porque: 'fora_do_esquema' }
  if (r.data.some(l => l.divergencia)) return { lido: false, porque: 'divergencia' }
  const por = new Map(r.data.map(l => [l.table_name, l.online_since]))
  if (!TABELAS.every(t => por.has(t))) return { lido: false, porque: 'fora_do_esquema' }
  const porTabela = Object.fromEntries(TABELAS.map(t => { const d = por.get(t); return [t, d == null ? null : spDateStart(d)] })) as Record<TabelaDaSerie, number | null>
  return { lido: true, porTabela }
}

/** `saidaDeMesExiste` é obrigatório (sem default, para o teste não ser vazio): o chamador servidor passa `SAIDA_DE_MES_EXISTE` de `capacidades.ts` (que é 'server-only'; este módulo continua puro). */
export async function lerOnlineDesde(sb: SupabaseClient, siteId: string, saidaDeMesExiste: boolean): Promise<OnlineDesde> {
  // nunca lança: a leitura do online desde não derruba a página (falha vira "não lido")
  let res: { data: unknown; error: { code?: string } | null }
  try { res = await sb.rpc('obs_archive_online_since', { p_site: siteId }) } catch (e) {
    if (!avisados.has('excecao')) { avisados.add('excecao'); Sentry.captureException(e, { tags: { ...TAGS, tipo: 'excecao' } }) } else console.warn('obs_archive_online_since: exceção ao chamar o rpc')
    return { lido: false, porque: 'erro_do_banco' }
  }
  const { data, error } = res
  if (error) {
    if (error.code === '42883' || error.code === 'PGRST202') {
      if (!saidaDeMesExiste) { avisarUmaVez('ausente', 'obs_archive_online_since ausente', 'warning'); return NADA_SAIU }
      avisarUmaVez('ausente_com_saida', 'obs_archive_online_since ausente com saída de mês existindo', 'error')
      return { lido: false, porque: 'funcao_ausente' }
    }
    const codigo = error.code || 'sem código'
    avisarUmaVez('erro_do_banco:' + codigo, 'obs_archive_online_since: ' + codigo, 'error', { message: (error as { message?: string }).message })
    return { lido: false, porque: 'erro_do_banco' }
  }
  const o = lerOnlineDesdeBruto(data)
  if (!o.lido && o.porque === 'divergencia') {
    const linhas = z.array(Linha).safeParse(data)
    const tabelas = linhas.success ? linhas.data.filter(l => l.divergencia).map(l => l.table_name) : []
    avisarUmaVez(o.porque, 'obs_archive_online_since: divergência entre o registro e as partições', 'error', { tabelas })
  } else if (!o.lido) avisarUmaVez(o.porque, 'obs_archive_online_since: resposta fora do esquema', 'error')
  return o
}

/** Início (ms, meia-noite SP) a partir do qual há série online garantida: o online desde; não lido, agora menos a janela mínima. */
export function inicioSeguro(o: OnlineDesde, t: TabelaDaSerie, now: number): number | null {
  return o.lido ? o.porTabela[t] : now - JANELA_MINIMA_DIAS[t] * DIA
}
