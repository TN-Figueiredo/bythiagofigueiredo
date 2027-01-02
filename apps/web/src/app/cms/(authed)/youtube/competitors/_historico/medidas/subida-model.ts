// A5 E5a, Tarefa 20 (mockup 13, bloco 3): o cartão da subida (M5) e a célula "Subida" da faixa de números. Puro, com o relógio por parâmetro.
// NENHUMA frase diz "depois da troca" nem afirma causa: a lista dos 14 dias antes é "só uma lista de coincidências".
// Os números (15 dias, 2 vezes, 1.000 views, 7 e 14 dias) saem de `MEASURE_RULES`; nenhum é escrito aqui.
import { JANELA_MINIMA_DIAS } from '@/lib/youtube/observatorio/arquivo-mensal/online-desde'
import { frasePeca1 } from '@/lib/youtube/observatorio/arquivo-mensal/peca1'
import { DAY, spDateOf } from '@/lib/youtube/observatorio/time'
import { MEASURE_RULES } from '@/lib/youtube/observatorio/medidas/regras'
import type { Subida } from '@/lib/youtube/observatorio/medidas/subida'
import type { Medida } from '@/lib/youtube/observatorio/medidas/tipos'
import { subidaFechaEm } from '@/lib/youtube/observatorio/medidas-telas/calendario-das-paginas'
import { dec, dm, milhar } from './formatos'
import { LISTA_CURTA_ATE, dentroDosDiasAntes, listaAgrupadaDosAntes, type MudancaNumerada } from './mudancas-model'

const R = MEASURE_RULES.rise
/** Dias de contagem por dia que a medida pede: 7 antes, o dia da subida e 7 depois. */
export const DIAS_NECESSARIOS = 2 * R.days + 1

export const NOTA_DA_LISTA = 'É só uma lista de coincidências: não diz o que causou a subida.'
export const INFO_DA_SEMANA = 'Leitura por semana: uma leitura a cada semana, em vez de uma por dia.'

/** Sem ponto final: o cartão "não medido" já põe o ponto depois do texto. */
export const RESTO_NO_ARQUIVO = 'Antes disso, os dados estão no arquivo'

export interface EntradaDaSubida {
  hojeSP: string
  /** O vídeo tem uma contagem por semana (`series_tier`). */
  semanal: boolean
  saiu: boolean
  /** Dias com leitura (contagem por dia) até hoje. Nulo = a série não foi lida (nunca zero: zero é "lida e vazia"). */
  diasDeContagem: number | null
  /** Nulo = a série não foi lida. */
  subidas: Medida<Subida[]> | null
  /** Nulo = as mudanças não foram lidas. */
  mudancas: readonly MudancaNumerada[] | null
  inicioDaContagem: string
  /** O vídeo foi publicado antes do início da contagem. */
  publicadoAntesDoInicio: boolean
  /** Desde quando a série por dia está online (nulo = nada saiu; `lido` falso = não se sabe). Ausente = nada a dizer. */
  arquivo?: { onlineDesde: number | null; lido: boolean; coleta: number; publicadoEmMs: number; agoraMs: number }
}

const dmaa = (dia: string): string => `${dm(dia)}/${dia.slice(0, 4)}`

/** O primeiro dia online quando há dias DESTE vídeo só no arquivo; nulo = tudo que foi coletado dele está online (ou não se sabe). */
function onlineDesdeDoVideo(a: EntradaDaSubida['arquivo']): string | null {
  if (!a || !a.lido || a.onlineDesde === null) return null
  const desde = spDateOf(a.onlineDesde)
  const comeco = spDateOf(Math.max(a.publicadoEmMs, a.coleta))
  return desde > comeco ? dmaa(desde) : null
}

/** Não se leu desde quando há dado online e o vídeo é mais velho que o garantido: pode haver dias dele no arquivo. */
function semSaberOQueSaiu(a: EntradaDaSubida['arquivo']): boolean {
  return !!a && !a.lido && a.publicadoEmMs < a.agoraMs - JANELA_MINIMA_DIAS.competitor_video_daily * DAY
}

export interface CartaoSubiu {
  tipo: 'subiu'
  dia: string
  ganho7: number
  fator: number | null
  fraseTopo: string
  /** A lista dos 14 dias antes, na frase curta quando passa de 4. */
  lista: string
  listaCarregou: boolean
  nota: typeof NOTA_DA_LISTA
}
export type CartaoDaSubida =
  | { tipo: 'nao_carregou'; frase: string }
  | { tipo: 'inconclusivo'; titulo: string; texto: string; info: string }
  | CartaoSubiu
  /** `desde` só existe quando parte dos dias do vídeo está no arquivo. */
  | { tipo: 'sem_subida'; titulo: string; texto: string; desde?: string }
  | { tipo: 'nao_medido'; titulo: string; motivo: 'faltam_dias' | 'saiu' | 'contagem_perdida'; texto: string; curto: string; fechaEm: string | null; feitos: number; total: number }

const ritmo = (ganho: number): string => milhar(Math.round(ganho / R.days))

function listaDosAntes(s: Subida, mudancas: readonly MudancaNumerada[] | null): { texto: string; carregou: boolean } {
  // mudanças não lidas nunca viram "nenhuma mudança"
  if (mudancas === null) return { texto: 'A leitura falhou: não deu para ler as mudanças deste vídeo.', carregou: false }
  const antes = listaAgrupadaDosAntes(mudancas, s.dia)
  const n = mudancas.filter((m) => dentroDosDiasAntes(m, s.dia)).length
  if (n === 0) return { texto: `Nenhuma mudança vista nos ${R.lookbackDays} dias antes.`, carregou: true }
  if (n > LISTA_CURTA_ATE) return { texto: `${n} mudanças nos ${R.lookbackDays} dias antes da subida (a lista está logo abaixo).`, carregou: true }
  return { texto: `Mudanças nos ${R.lookbackDays} dias antes: ${antes.join(' e ')}.`, carregou: true }
}

export function cartaoDaSubida(e: EntradaDaSubida): CartaoDaSubida {
  if (e.semanal) {
    return {
      tipo: 'inconclusivo', titulo: 'inconclusivo: leitura por semana',
      texto: 'Com uma leitura por semana não dá para dizer se uma mudança veio antes de uma subida.', info: INFO_DA_SEMANA,
    }
  }
  if (e.subidas === null) return { tipo: 'nao_carregou', frase: 'Subida: a leitura falhou. Não deu para ler o dia a dia deste vídeo; recarregue a página.' }
  const desde = onlineDesdeDoVideo(e.arquivo)
  const naoSeSabe: CartaoDaSubida | null = semSaberOQueSaiu(e.arquivo)
    ? { tipo: 'nao_carregou', frase: frasePeca1({ k: 'nao_medido' }, 'edita').texto }
    : null
  if (e.subidas.estado === 'medido') {
    const s = e.subidas.valor[0]
    if (!s) {
      if (naoSeSabe) return naoSeSabe
      const texto = `Nenhum dia teve o ritmo dos ${R.days} dias seguintes em ${R.factor} vezes o dos ${R.days} anteriores com ganho de ${milhar(R.minGain)} views ou mais.`
      if (desde === null) return { tipo: 'sem_subida', titulo: '＝ Sem subida', texto }
      return { tipo: 'sem_subida', titulo: `＝ Sem subida desde ${desde}`, texto: `${texto} ${RESTO_NO_ARQUIVO}.`, desde }
    }
    const depois = ritmo(s.ganho7)
    const antes = ritmo(s.ganho7Antes)
    const fraseTopo =
      s.fator === null
        // os 7 dias antes sem nenhuma view (a razão não existe)
        ? `▲ Subida em ${dm(s.dia)}: nos ${R.days} dias seguintes o vídeo ganhou ${milhar(s.ganho7)} views (${depois} por dia); nos ${R.days} dias antes não ganhou nenhuma view (medido: 0).`
        : `▲ Subida em ${dm(s.dia)}: nos ${R.days} dias seguintes o vídeo ganhou ${milhar(s.ganho7)} views, ${dec(s.fator, 1)} ${Number(dec(s.fator, 1).replace(',', '.')) >= 2 ? 'vezes' : 'vez'} o ritmo dos ${R.days} dias antes (${depois} contra ${antes} por dia).`
    const l = listaDosAntes(s, e.mudancas)
    return { tipo: 'subiu', dia: s.dia, ganho7: s.ganho7, fator: s.fator, fraseTopo, lista: l.texto, listaCarregou: l.carregou, nota: NOTA_DA_LISTA }
  }
  // não medido. Série não lida, ou medida que falhou na E4 (leitura/cálculo) ou nem foi pedida: não se calcula "faltam N dias" (portão Phil I1, Yannis I-6)
  const m = e.subidas
  if (e.diasDeContagem === null || m.motivo === 'leitura_falhou' || m.motivo === 'calculo_falhou' || m.motivo === 'serie_nao_pedida') {
    return { tipo: 'nao_carregou', frase: 'Subida: a leitura falhou. Não deu para ler o dia a dia deste vídeo; recarregue a página.' }
  }
  if (naoSeSabe) return naoSeSabe
  const dias = e.diasDeContagem
  const feitos = Math.min(DIAS_NECESSARIOS, Math.max(0, dias))
  const fecha = subidaFechaEm(dias, e.hojeSP)
  const precisa = `Precisa de ${DIAS_NECESSARIOS} dias de leitura por dia (${R.days} antes, o dia da subida e ${R.days} depois)`
  const titulo = 'Subida: não medido.'
  if (e.saiu) {
    return {
      tipo: 'nao_medido', titulo, motivo: 'saiu', curto: 'o vídeo saiu antes', fechaEm: null, feitos, total: DIAS_NECESSARIOS,
      texto: desde === null
        ? `${precisa}; o vídeo saiu do YouTube com ${dias} ${dias === 1 ? 'dia' : 'dias'} de leitura, então a subida não vai ser medida`
        : `${precisa}; o vídeo saiu do YouTube com ${dias} ${dias === 1 ? 'dia' : 'dias'} de leitura desde ${desde}, então a subida não vai ser medida. ${RESTO_NO_ARQUIVO}`,
    }
  }
  if (dias < DIAS_NECESSARIOS) {
    // com dias no arquivo, o que está online não diz quantos faltam ler: sem "faltam N" e sem data de fechamento
    if (desde !== null) {
      return {
        tipo: 'nao_medido', titulo, motivo: 'faltam_dias', curto: 'parte no arquivo', fechaEm: null, feitos, total: DIAS_NECESSARIOS,
        texto: `${precisa}; desde ${desde} são ${dias}. ${RESTO_NO_ARQUIVO}`,
      }
    }
    const faltam = DIAS_NECESSARIOS - dias
    const comecou = e.publicadoAntesDoInicio ? ` (começou em ${dm(e.inicioDaContagem)})` : ''
    return {
      tipo: 'nao_medido', titulo, motivo: 'faltam_dias', curto: `fecha em ${dm(fecha)}`, fechaEm: fecha, feitos, total: DIAS_NECESSARIOS,
      texto: `${precisa}; são ${dias}${comecou}. Faltam ${faltam}: fecha em ${dm(fecha)}`,
    }
  }
  const semSeguidos = `faltam leituras por dia (o vídeo entrou tarde e uma leitura não foi feita): sem ${R.days} dias antes e ${R.days} depois seguidos, não dá para medir a subida`
  return {
    tipo: 'nao_medido', titulo, motivo: 'contagem_perdida', curto: 'faltam dias', fechaEm: null, feitos, total: DIAS_NECESSARIOS,
    texto: desde === null ? semSeguidos : `desde ${desde}, ${semSeguidos}. ${RESTO_NO_ARQUIVO}`,
  }
}

// ───── a célula "Subida" da faixa ─────

export interface CelulaDaSubida {
  rotulo: 'Subida'
  estado: 'ok' | 'neutro' | 'nao_medido' | 'nao_carregou'
  /** "16/10" · "nenhuma" · "contagem por semana". */
  valor: string | null
  /** "▲ 4,7× o ritmo" · "＝". */
  razao: string | null
  sub: string
}

export function celulaDaSubida(c: CartaoDaSubida, diasDeContagem: number | null): CelulaDaSubida {
  switch (c.tipo) {
    case 'inconclusivo': return { rotulo: 'Subida', estado: 'neutro', valor: 'leitura por semana', razao: null, sub: 'não dá para ver o dia' }
    case 'nao_carregou': return { rotulo: 'Subida', estado: 'nao_carregou', valor: null, razao: null, sub: 'a leitura falhou' }
    case 'subiu':
      return { rotulo: 'Subida', estado: 'ok', valor: dm(c.dia), razao: c.fator === null ? '▲' : `▲ ${dec(c.fator, 1)}× o ritmo`, sub: `${R.days} dias depois contra ${R.days} antes` }
    case 'sem_subida': return { rotulo: 'Subida', estado: 'ok', valor: 'nenhuma', razao: '＝', sub: c.desde !== undefined ? `desde ${c.desde}` : diasDeContagem === null ? 'a leitura falhou' : `em ${diasDeContagem} dias` }
    case 'nao_medido': return { rotulo: 'Subida', estado: 'nao_medido', valor: null, razao: null, sub: c.curto }
  }
}
