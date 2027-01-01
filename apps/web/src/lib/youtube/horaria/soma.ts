// O cálculo puro da soma da hora no mapa (E15 parte 2, T2): do item que `competitor_hour_fold_lote` devolve
// ao payload que `competitor_hour_fold_aplicar` recebe. Sem banco, sem rede, sem relógio.
// A regra do intervalo, da fase, da casa e da fatia é a de `regra.ts`; aqui só se separa e se soma.
import { RULES } from '@/lib/youtube/observatorio/rules'
import { faseDe, fatiaDoDia, intervalos, type Contador, type Fase, type Intervalo, type Leitura } from './regra'

export interface LeituraDoLote {
  taken_at: string
  views: number
  likes: number | null
  comments: number | null
}

/** Um par (vídeo, dia de São Paulo) como o `lote` devolve. `proxima` é a primeira leitura depois do dia. */
export interface ItemDoLote {
  video_id: string
  day: string
  is_short: boolean | null
  published_at: string | null
  /** Base de idade: a maior entre a publicação e o início ao vivo. */
  base_em: string | null
  leituras: LeituraDoLote[]
  proxima: LeituraDoLote | null
  sem_proxima: boolean
}

/** Casa esparsa: só a que teve intervalo limpo. `i` vai de 0 (domingo 00:00) a 167. */
export interface CasaSomada {
  i: number
  n: 1
  v: number | null
  l: number | null
  c: number | null
  sv: number | null
  sl: number | null
  sc: number | null
}

export interface Parcela {
  phase: Fase
  casas: CasaSomada[]
  video_days_views: number
  video_days_likes: number
  video_days_comments: number
  long_intervals: number
  long_views: number
  long_likes: number
  long_comments: number
  neg_views_n: number
  neg_views_sum: number
  neg_likes_n: number
  neg_likes_sum: number
  neg_comments_n: number
  neg_comments_sum: number
}

export interface DiaSomado {
  video_id: string
  day: string
  intervals_clean: number
  intervals_long: number
  /** Bits: 1 lançamento, 2 depois, 8 fora por idade, 16 sem data ou formato. O 4 (short) é do banco. */
  fases: number
  parcelas: Parcela[]
  duas_fases: boolean
  fora: 'idade' | 'formato' | 'sem_data' | null
}

const BIT_DA_FASE: Record<Fase, number> = { lancamento: 1, depois: 2 }
const BIT_FORA_IDADE = 8
const BIT_SEM_DADO = 16

const CONTADORES: readonly Contador[] = ['views', 'likes', 'comments']

/** Data ilegível estoura: quem chama tira o par do lote em vez de gravar conta errada. */
function instante(iso: string): number {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) throw new Error('data_invalida')
  return t
}

const leituraDe = (l: LeituraDoLote): Leitura => ({
  takenAt: instante(l.taken_at),
  views: l.views,
  likes: l.likes,
  comments: l.comments,
})

type Fatias = Record<Contador, number[] | null>

/** A fatia só existe em dia de uma fase só: `fatiaDoDia` não olha a fase. */
function fatiasDe(doDia: readonly Intervalo[]): Fatias {
  const fase = doDia[0]?.fase ?? null
  const umaFase = fase !== null && doDia.every((iv) => iv.fase === fase)
  const fatia = (c: Contador): number[] | null =>
    umaFase ? fatiaDoDia(doDia, c, RULES.hourly.shareMin[c]) : null
  return { views: fatia('views'), likes: fatia('likes'), comments: fatia('comments') }
}

const positiva = (d: number | null): number | null => (d === null || d < 0 ? null : d)

function parcelaDe(phase: Fase, daFase: readonly Intervalo[], fatias: Fatias): Parcela {
  const p: Parcela = {
    phase,
    casas: [],
    video_days_views: fatias.views ? 1 : 0,
    video_days_likes: fatias.likes ? 1 : 0,
    video_days_comments: fatias.comments ? 1 : 0,
    long_intervals: 0,
    long_views: 0,
    long_likes: 0,
    long_comments: 0,
    neg_views_n: 0,
    neg_views_sum: 0,
    neg_likes_n: 0,
    neg_likes_sum: 0,
    neg_comments_n: 0,
    neg_comments_sum: 0,
  }
  for (const iv of daFase) {
    for (const c of CONTADORES) {
      const d = iv.d[c]
      if (d !== null && d < 0) {
        p[`neg_${c}_n`] += 1
        p[`neg_${c}_sum`] += d
      }
    }
    if (iv.casa === null) {
      p.long_intervals += 1
      for (const c of CONTADORES) p[`long_${c}`] += positiva(iv.d[c]) ?? 0
      continue
    }
    const hora = iv.casa % 24
    p.casas.push({
      i: iv.casa,
      n: 1,
      v: positiva(iv.d.views),
      l: positiva(iv.d.likes),
      c: positiva(iv.d.comments),
      sv: fatias.views?.[hora] ?? null,
      sl: fatias.likes?.[hora] ?? null,
      sc: fatias.comments?.[hora] ?? null,
    })
  }
  return p
}

function semParcela(item: ItemDoLote, fases: number, fora: DiaSomado['fora']): DiaSomado {
  return {
    video_id: item.video_id,
    day: item.day,
    intervals_clean: 0,
    intervals_long: 0,
    fases,
    parcelas: [],
    duas_fases: false,
    fora,
  }
}

export function parcelasDoDia(item: ItemDoLote): DiaSomado {
  if (item.published_at === null || item.base_em === null) return semParcela(item, BIT_SEM_DADO, 'sem_data')
  if (item.is_short === null) return semParcela(item, BIT_SEM_DADO, 'formato')

  const base = instante(item.base_em)
  const leituras = item.leituras.map(leituraDe)
  // O dia inteiro fora da idade: nenhuma leitura dele está entre 0 e 14 dias.
  if (leituras.length > 0 && leituras.every((l) => faseDe(l.takenAt - base) === null)) {
    return semParcela(item, BIT_FORA_IDADE, 'idade')
  }

  // A `proxima` só fecha o último intervalo do dia; todo intervalo começa numa leitura do dia.
  const doDia = intervalos(item.proxima ? [...leituras, leituraDe(item.proxima)] : leituras, base)
  const fatias = fatiasDe(doDia)

  const parcelas: Parcela[] = []
  for (const phase of ['lancamento', 'depois'] as const) {
    const daFase = doDia.filter((iv) => iv.fase === phase)
    if (daFase.length > 0) parcelas.push(parcelaDe(phase, daFase, fatias))
  }

  return {
    video_id: item.video_id,
    day: item.day,
    intervals_clean: parcelas.reduce((s, p) => s + p.casas.length, 0),
    intervals_long: parcelas.reduce((s, p) => s + p.long_intervals, 0),
    fases: parcelas.reduce((s, p) => s | BIT_DA_FASE[p.phase], 0),
    parcelas,
    duas_fases: parcelas.length === 2,
    fora: null,
  }
}
