import { DAY, spDateOf } from '../time'
import { median } from '../stats'
import { RULES } from '../rules'
import { MEASURE_RULES } from './regras'
import { cruzaMudancaDeContagem } from './contagem'
import { medido, naoMedido, type Formato, type Medida, type Nota } from './tipos'
import type { ValorM1 } from './m1'

/** M3: direção do canal (inteiro e vídeos novos). Puro: datas de São Paulo `AAAA-MM-DD` entram por parâmetro. */
export interface RetratoDoCanal { dia: string; views: number | null }
export type Direcao = 'subindo' | 'igual' | 'descendo'

/** Soma `n` dias a uma data `AAAA-MM-DD` (calendário, sem fuso). */
export function somaDias(dia: string, n: number): string {
  const t = Date.parse(dia + 'T00:00:00Z')
  if (!Number.isFinite(t)) throw new Error('dia_malformado')
  return new Date(t + n * DAY).toISOString().slice(0, 10)
}

/** `>= +0,10` sobe, `<= −0,10` desce. Arredonda a 9 casas: `110/100 − 1` e `90/100 − 1` não podem falhar por ponto flutuante. */
export function direcaoDe(variacao: number): Direcao {
  const v = Math.round(variacao * 1e9) / 1e9
  const lim = MEASURE_RULES.equalPct
  return v >= lim ? 'subindo' : v <= -lim ? 'descendo' : 'igual'
}

export interface ValorDirecaoCanal { variacao: number; direcao: Direcao; ganhoRecente: number; ganhoAnterior: number }

interface Bordas { d: string; views: Map<string, number>; primeiro: string }

/** O retrato mais recente com views, o mapa dia → views e o primeiro dia da série (com ou sem views). */
function bordas(retratos: readonly RetratoDoCanal[]): Bordas | null {
  const views = new Map<string, number>()
  let d: string | null = null
  let primeiro: string | null = null
  for (const r of retratos) {
    if (primeiro === null || r.dia < primeiro) primeiro = r.dia
    if (typeof r.views === 'number' && Number.isFinite(r.views)) {
      views.set(r.dia, r.views)
      if (d === null || r.dia > d) d = r.dia
    }
  }
  return d === null || primeiro === null ? null : { d, views, primeiro }
}

type Falha = { motivo: 'sem_registro_recente' | 'pouco_registro' | 'sem_registro_na_borda'; desde?: string; n?: number; fechaEm?: string }

/** O ganho de uma janela: a soma dos dias em que o total subiu, e quantos registros recuaram. */
interface GanhoDaJanela { ganho: number; recuos: number }

/**
 * O ganho das `k` janelas de 28 dias, da mais recente à mais antiga, ou diz por que não dá. Soma registro a registro, só as altas: subtrair
 * o total das bordas contava como queda as views de vídeo que saiu do ar (Nômade Raiz, 12/2026: 9 vídeos, −86% em vez de −15%).
 */
function ganhosPorJanela(retratos: readonly RetratoDoCanal[], hojeSP: string, k: number): { d: string; g: GanhoDaJanela[] } | Falha {
  const b = bordas(retratos)
  if (!b || b.d < somaDias(hojeSP, -MEASURE_RULES.direction.staleDays)) return { motivo: 'sem_registro_recente' }
  const passo = MEASURE_RULES.direction.windowDays
  if (b.primeiro > somaDias(b.d, -passo * k)) {
    // A5 2ª leva D2: quantos dias há e quando a janela fecha. `n` conta dias de REGISTRO do canal, não de vídeos.
    // `fechaEm` é "a partir de" (a data mais cedo): faltando retrato com views em D−28 ou D−56, depois dela o motivo vira `sem_registro_na_borda`.
    const n = Math.round((Date.parse(b.d) - Date.parse(b.primeiro)) / 86_400_000)
    return { motivo: 'pouco_registro', n, fechaEm: somaDias(b.primeiro, passo * k) }
  }
  const bordasDasJanelas = Array.from({ length: k + 1 }, (_, j) => somaDias(b.d, -passo * j))
  const semBorda = bordasDasJanelas.find(dia => !b.views.has(dia))
  if (semBorda !== undefined) return { motivo: 'sem_registro_na_borda', desde: semBorda }
  const dias = [...b.views].sort(([x], [y]) => (x < y ? -1 : 1))
  const g = bordasDasJanelas.slice(0, -1).map((ate, j) => {
    const de = bordasDasJanelas[j + 1]!
    const soma: GanhoDaJanela = { ganho: 0, recuos: 0 }
    dias.forEach(([dia, views], i) => {
      if (dia <= de || dia > ate) return
      const delta = views - dias[i - 1]![1]
      if (delta < 0) soma.recuos++
      else soma.ganho += delta
    })
    return soma
  })
  return { d: b.d, g }
}

const ehFalha = (x: { d: string; g: GanhoDaJanela[] } | Falha): x is Falha => 'motivo' in x
/** Só recuos na janela: não sobrou alta nenhuma para medir. */
const soRecuou = (g: GanhoDaJanela): boolean => g.recuos > 0 && g.ganho === 0

export function direcaoDoCanalInteiro(retratos: readonly RetratoDoCanal[], hojeSP: string): Medida<ValorDirecaoCanal> {
  const p = ganhosPorJanela(retratos, hojeSP, 2)
  if (ehFalha(p)) return naoMedido(p.motivo, { ...(p.desde ? { desde: p.desde } : {}), ...(p.n != null ? { n: p.n } : {}), ...(p.fechaEm ? { fechaEm: p.fechaEm } : {}) })
  const [recente, anterior] = p.g as [GanhoDaJanela, GanhoDaJanela]
  if (soRecuou(recente) || soRecuou(anterior)) return naoMedido('contagem_recuou')
  const ganhoRecente = recente.ganho, ganhoAnterior = anterior.ganho
  if (ganhoAnterior === 0) return naoMedido('base_zero')
  const de = somaDias(p.d, -2 * MEASURE_RULES.direction.windowDays)
  const variacao = ganhoRecente / ganhoAnterior - 1
  const notas: Nota[] = cruzaMudancaDeContagem(de, p.d) ? [{ tipo: 'mudanca_de_contagem' }] : []
  if (recente.recuos + anterior.recuos > 0) notas.push({ tipo: 'total_do_canal_recuou', recente: recente.recuos, anterior: anterior.recuos })
  return medido({ variacao, direcao: direcaoDe(variacao), ganhoRecente, ganhoAnterior }, 3, { de, ate: p.d, dias: 2 * MEASURE_RULES.direction.windowDays }, notas)
}

/** Ganhos de cada janela de 28 dias, da mais recente à mais antiga, para o estado do canal. Usa o mesmo critério de M3 a. */
export function variacoesDoCanal(retratos: readonly RetratoDoCanal[], hojeSP: string, janelas: number): Medida<{ variacoes: number[] }> {
  const passo = MEASURE_RULES.direction.windowDays
  const k = janelas + 1
  const p = ganhosPorJanela(retratos, hojeSP, k)
  if (ehFalha(p)) return naoMedido(p.motivo, { ...(p.desde ? { desde: p.desde } : {}), ...(p.n != null ? { n: p.n } : {}), ...(p.fechaEm ? { fechaEm: p.fechaEm } : {}) })
  const de = somaDias(p.d, -passo * k)
  if (cruzaMudancaDeContagem(de, p.d)) return naoMedido('janela_cruza_mudanca_de_contagem')
  // Com recuo o ganho é um mínimo: não basta para afirmar que o canal está em queda.
  if (p.g.some(g => g.recuos > 0)) return naoMedido('contagem_recuou')
  const ganhos = p.g.map(g => g.ganho)
  const variacoes: number[] = []
  for (let j = 0; j < janelas; j++) {
    if (ganhos[j + 1] === 0) return naoMedido('base_zero')
    variacoes.push(ganhos[j]! / ganhos[j + 1]! - 1)
  }
  return medido({ variacoes }, k + 1, { de, ate: p.d, dias: passo * k })
}

export interface VideoParaDirecao {
  formato: Formato | null
  publicadoEm: number
  wasLive: boolean | null
  agendadoOuNoAr: boolean
  viewsHidden: boolean | null
  viewsHoje: number | null
  /** V30 do vídeo (M1); só lido quando `base` é `'v30'`. */
  v30: Medida<ValorM1> | null
}

export interface ValorDirecaoVideos { variacao: number; direcao: Direcao; medianaRecente: number; medianaAnterior: number }

/** M3 b e c: mediana dos longos de até 90 dias ÷ a dos de 91 a 180 dias, menos 1. */
export function direcaoDosVideosNovos(
  videos: readonly VideoParaDirecao[],
  o: { agoraMs: number; base: 'views_de_hoje' | 'v30' },
): Medida<ValorDirecaoVideos> {
  const janela = MEASURE_RULES.channelWindowDays
  const longos = videos.filter(v => v.formato === 'long')
  const agendados = longos.filter(v => v.agendadoOuNoAr).length
  const aoVivo = longos.filter(v => !v.agendadoOuNoAr && v.wasLive === true).length
  const notas: Nota[] = []
  if (agendados) notas.push({ tipo: 'agendado_fora', n: agendados })
  if (aoVivo) notas.push({ tipo: 'ao_vivo_fora', n: aoVivo })
  const recente: number[] = [], anterior: number[] = []
  let naoSabe = 0
  for (const v of longos) {
    if (v.agendadoOuNoAr || v.wasLive === true || v.viewsHidden === true) continue
    const x = o.base === 'v30' ? (v.v30 && v.v30.estado === 'medido' ? v.v30.valor.views : null) : v.viewsHoje
    if (x === null || !Number.isFinite(x)) continue
    const idade = (o.agoraMs - v.publicadoEm) / DAY
    if (idade < 0) continue
    if (idade <= janela) recente.push(x)
    else if (idade <= 2 * janela) anterior.push(x)
    else continue
    // wasLive nulo (ainda não relido depois da E1): entra na conta e é contado, como em M1 e M7
    if (v.wasLive === null) naoSabe++
  }
  if (naoSabe) notas.push({ tipo: 'ao_vivo_nao_se_sabe', n: naoSabe })
  const minimo = RULES.weakBase
  if (recente.length < minimo || anterior.length < minimo) {
    return naoMedido('poucos_videos', { n: Math.min(recente.length, anterior.length), minimo, notas })
  }
  const mr = median(recente), ma = median(anterior)
  if (mr === null || ma === null) return naoMedido('poucos_videos', { n: 0, minimo, notas })
  if (ma === 0) return naoMedido('base_zero', { notas })
  const variacao = mr / ma - 1
  return medido(
    { variacao, direcao: direcaoDe(variacao), medianaRecente: mr, medianaAnterior: ma },
    recente.length + anterior.length,
    { de: spDateOf(o.agoraMs - 2 * janela * DAY), ate: spDateOf(o.agoraMs), dias: 2 * janela },
    notas,
  )
}
