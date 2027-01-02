// O executor da soma da hora no mapa (E15 parte 2, T3): pede o que falta, calcula as parcelas (`soma.ts`) e manda somar.
// Cada `aplicar` é uma transação e o banco só soma o par que o registro aceitou: queda no meio não perde nem dobra.
// Quem chama é a tarefa `soma_do_mapa` (`agenda/tarefas/soma-do-mapa.ts`), que dá o orçamento de tempo.
import * as Sentry from '@sentry/nextjs'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { BANCO_MS } from '../agenda/relogio'
import type { ResultadoTarefa } from '../agenda/tipos'
import { ehSchemaAusente } from '../coleta/schema'
import { parcelasDoDia, type DiaSomado, type ItemDoLote } from './soma'

export const PARES_POR_LOTE = 200
/** Idas extras ao `aplicar`, por execução, para isolar o par que o banco recusa. */
export const IDAS_PARA_ISOLAR = 20

const inteiro = z.number().int().nonnegative()
const leituraSchema = z.object({
  taken_at: z.string(),
  views: z.number(),
  likes: z.number().nullable(),
  comments: z.number().nullable(),
})
const itemSchema = z.object({
  video_id: z.string(),
  day: z.string(),
  is_short: z.boolean().nullable(),
  published_at: z.string().nullable(),
  base_em: z.string().nullable(),
  leituras: z.array(leituraSchema),
  proxima: leituraSchema.nullable(),
  sem_proxima: z.boolean(),
})
const loteSchema = z.object({
  /** Nulo só sem leitura nenhuma no banco. */
  mes: z.string().nullable(),
  pendentes: inteiro,
  continuar_de: z.string().nullable(),
  pares_de_ontem: inteiro,
  vistos: z.array(z.object({ mes: z.string(), aguardando: inteiro, congelados: inteiro })),
  dias: z.array(itemSchema),
})
const aplicadoSchema = z.object({ somados: inteiro, repetidos: inteiro, ausentes: inteiro, congelados: inteiro })

type Motivo =
  | 'lote_falhou'
  | 'gravacao_falhou'
  | 'resposta_invalida'
  | 'nada_somado'
  | 'par_recusado'
  | 'versao_misturada'
  | 'video_congelado'
  | 'schema_ausente'
  | 'sobrou'

interface Par { video_id: string; day: string }
interface Recusado extends Par { codigo: string }
interface Pronto { item: ItemDoLote; dia: DiaSomado }
/** O que interrompe o laço. `sobrou` é o fim do tempo; o resto é erro. */
type Parada = Motivo | null

interface ErroDaIda { code?: string; message?: string }
type Ida = { data: unknown } | { erro: ErroDaIda }

/** Uma ida ao banco que nunca lança. */
async function ida(chamar: () => PromiseLike<{ data: unknown; error: ErroDaIda | null }>): Promise<Ida> {
  try {
    const r = await chamar()
    return r.error === null ? { data: r.data } : { erro: r.error }
  } catch (err) {
    return { erro: { code: err instanceof Error ? err.name : typeof err } }
  }
}

/** O `abortSignal` venceu: o supabase-js devolve `code` vazio. A gravação pode ter entrado no banco. */
const tempoEsgotado = (e: ErroDaIda): boolean => !e.code && /^(TimeoutError|AbortError)\b/.test(e.message ?? '')

/** Ao Sentry vai o motivo e o código do banco, nunca a mensagem. */
function avisar(motivo: Motivo, erro?: ErroDaIda): void {
  const codigo = erro?.code ? ' ' + erro.code.slice(0, 20) : ''
  Sentry.captureMessage(`soma_do_mapa: ${motivo}${codigo}`, 'error')
}

/** O que o banco respondeu ao recusar o conteúdo: o nome do erro da função ou o SQLSTATE, nunca a mensagem. */
const codigoDaRecusa = (e: ErroDaIda): string =>
  (e.message ?? '').includes('lote_invalido') ? 'lote_invalido' : (e.code ?? 'sem_codigo').slice(0, 20)

/** Vale qualquer que seja o código: partir o lote não resolve. */
const PARA_O_LACO = ['versao_misturada', 'video_congelado'] as const

/** O banco recusou o conteúdo do lote: vale partir ao meio para achar o par. */
const recusaDeConteudo = (e: ErroDaIda): boolean =>
  !PARA_O_LACO.some((m) => (e.message ?? '').includes(m)) &&
  ((e.message ?? '').includes('lote_invalido') || /^2[23][0-9A-Z]{3}$/.test(e.code ?? ''))

function motivoDaGravacao(e: ErroDaIda): Motivo {
  if (ehSchemaAusente(e)) return 'schema_ausente'
  if ((e.message ?? '').includes('versao_misturada')) return 'versao_misturada'
  if ((e.message ?? '').includes('video_congelado')) return 'video_congelado'
  return 'gravacao_falhou'
}

const payload = ({ dia }: Pronto) => ({
  video_id: dia.video_id,
  day: dia.day,
  intervals_clean: dia.intervals_clean,
  intervals_long: dia.intervals_long,
  fases: dia.fases,
  parcelas: dia.parcelas,
})

export async function somarPendentes({ sb, temTempo }: { sb: SupabaseClient; temTempo: () => boolean }): Promise<ResultadoTarefa> {
  const pular: Par[] = []
  const recusados: Recusado[] = []
  let ultimaRecusa: string | null = null
  const porMes = new Map<string, { aguardando: number; congelados: number }>()
  const conta = { fora_idade: 0, fora_formato: 0, fora_sem_data: 0, dias_de_duas_fases: 0, sem_proxima: 0 }
  let feitas = 0
  let congeladosNaGravacao = 0
  let ausentes = 0
  let idasParaIsolar = 0
  let paresDeOntem: number | null = null
  /** O último `lote`: base de `deixadas`. */
  let ultimo: { mes: string | null; pendentes: number; continuarDe: string | null; somados: number } | null = null

  const recusar = (par: Par, codigo: string): void => {
    pular.push(par)
    recusados.push({ ...par, codigo })
  }

  /** Conta o que entrou. Com parte do lote repetida não se sabe quais pares foram: o teto é o número de somados. */
  function contar(enviados: readonly Pronto[], somados: number): void {
    const ate = (f: (p: Pronto) => boolean): number => Math.min(enviados.filter(f).length, somados)
    conta.fora_idade += ate((p) => p.dia.fora === 'idade')
    conta.fora_formato += ate((p) => p.dia.fora === 'formato')
    conta.fora_sem_data += ate((p) => p.dia.fora === 'sem_data')
    conta.dias_de_duas_fases += ate((p) => p.dia.duas_fases)
    conta.sem_proxima += ate((p) => p.item.sem_proxima)
  }

  async function aplicar(prontos: readonly Pronto[]): Promise<Parada> {
    const r = await ida(() =>
      sb.rpc('competitor_hour_fold_aplicar', { p_dias: prontos.map(payload) }).abortSignal(AbortSignal.timeout(BANCO_MS)),
    )
    if ('erro' in r) {
      if (recusaDeConteudo(r.erro)) {
        ultimaRecusa = codigoDaRecusa(r.erro)
        return isolar(prontos, ultimaRecusa)
      }
      const esgotada = tempoEsgotado(r.erro)
      // sem repetir a ida: a rodada seguinte pede o que falta e o registro ignora o par que já entrou
      const motivo = esgotada && feitas > 0 ? 'sobrou' : motivoDaGravacao(r.erro)
      avisar(motivo, esgotada ? { code: 'tempo_esgotado' } : r.erro)
      return motivo
    }
    const lido = aplicadoSchema.safeParse(r.data)
    if (!lido.success) {
      avisar('resposta_invalida')
      return 'resposta_invalida'
    }
    const { somados, repetidos, congelados } = lido.data
    ausentes += lido.data.ausentes
    feitas += somados
    congeladosNaGravacao += congelados
    if (ultimo) ultimo.somados += somados
    contar(prontos, somados)
    if (somados === 0 && repetidos === 0) {
      avisar('nada_somado')
      return 'nada_somado'
    }
    return null
  }

  async function isolar(recusado: readonly Pronto[], codigo: string): Promise<Parada> {
    const [primeiro] = recusado
    if (recusado.length === 1 && primeiro) {
      recusar({ video_id: primeiro.dia.video_id, day: primeiro.dia.day }, codigo)
      return null
    }
    const meio = Math.ceil(recusado.length / 2)
    // a metade mais nova primeiro: os pares ruins se acumulam no começo da fila e gastariam todas as idas
    for (const metade of [recusado.slice(meio), recusado.slice(0, meio)]) {
      if (!temTempo()) return 'sobrou'
      if (idasParaIsolar >= IDAS_PARA_ISOLAR) return 'par_recusado'
      idasParaIsolar += 1
      const parada = await aplicar(metade)
      if (parada) return parada
    }
    return null
  }

  async function laco(): Promise<Parada> {
    let desde: string | null = null
    for (;;) {
      if (!temTempo()) return 'sobrou'
      const r = await ida(() =>
        sb
          .rpc('competitor_hour_fold_lote', { p_limit: PARES_POR_LOTE, ...(desde ? { p_desde: desde } : {}), p_pular: pular })
          .abortSignal(AbortSignal.timeout(BANCO_MS)),
      )
      if ('erro' in r) {
        const motivo: Motivo = ehSchemaAusente(r.erro) ? 'schema_ausente' : 'lote_falhou'
        avisar(motivo, r.erro)
        return motivo
      }
      const lido = loteSchema.safeParse(r.data)
      if (!lido.success) {
        avisar('resposta_invalida')
        return 'resposta_invalida'
      }
      const lote = lido.data
      paresDeOntem ??= lote.pares_de_ontem
      // o mesmo mês volta em várias respostas: vale a última, contada uma vez
      for (const v of lote.vistos) porMes.set(v.mes, { aguardando: v.aguardando, congelados: v.congelados })
      ultimo = { mes: lote.mes, pendentes: lote.pendentes, continuarDe: lote.continuar_de, somados: 0 }

      if (lote.dias.length === 0) {
        if (lote.continuar_de === null && lote.pendentes === 0) return null
        // sem progresso: pendente que não vem, ou mês que não avança
        if (lote.continuar_de === null || (desde !== null && lote.continuar_de <= desde)) {
          avisar('nada_somado')
          return 'nada_somado'
        }
      } else {
        const prontos: Pronto[] = []
        for (const item of lote.dias) {
          try {
            prontos.push({ item, dia: parcelasDoDia(item) })
          } catch {
            recusar({ video_id: item.video_id, day: item.day }, 'calculo')
          }
        }
        if (prontos.length > 0) {
          const parada = await aplicar(prontos)
          if (parada) return parada
        }
      }
      desde = lote.continuar_de
    }
  }

  const parada = await laco()

  const meses = [...porMes.values()]
  const aguardando = meses.reduce((s, m) => s + m.aguardando, 0)
  // o congelado que a gravação recusou também aparece no `lote` seguinte: não se soma duas vezes
  const congelados = Math.max(meses.reduce((s, m) => s + m.congelados, 0), congeladosNaGravacao)

  const [primeiroRecusado] = recusados
  if (primeiroRecusado) {
    Sentry.captureMessage(
      `soma_do_mapa: ${recusados.length} par(es) recusado(s); o primeiro: ${primeiroRecusado.video_id} ${primeiroRecusado.day} (${primeiroRecusado.codigo})`,
      'error',
    )
  } else if (parada === 'par_recusado') avisar('par_recusado', { code: ultimaRecusa ?? undefined })
  if (conta.sem_proxima > 0) {
    Sentry.captureMessage(`soma_do_mapa: ${conta.sem_proxima} par(es) somado(s) sem a leitura seguinte`, 'warning')
  }

  const motivo: Motivo | null =
    parada !== null && parada !== 'sobrou'
      ? parada
      : recusados.length > 0
        ? 'par_recusado'
        : congelados > 0
          ? 'video_congelado'
          : parada

  // lido depois do laço, que é quem escreve `ultimo`
  const fim = ultimo as { mes: string | null; pendentes: number; continuarDe: string | null; somados: number } | null
  let deixadas: number | null = null
  if (fim !== null) {
    const resto = Math.max(fim.pendentes - fim.somados, 0)
    if (fim.continuarDe === null) deixadas = resto
    else if (fim.continuarDe === fim.mes && resto > 0) deixadas = resto
  }

  const detalhe: Record<string, number> = { aguardando, congelados, ausentes, recusados: recusados.length, ...conta }
  if (paresDeOntem !== null) detalhe.pares_de_ontem = paresDeOntem

  return {
    estado: motivo === null ? 'ok' : motivo === 'sobrou' ? 'parcial' : 'erro',
    feitas,
    deixadas,
    ...(motivo !== null ? { motivo } : {}),
    detalhe,
  }
}
