// A5 E5a, Tarefa 14b: os pontos de um vídeo nas dez idades de M2 (CP21: a E4 não traz `curva` por vídeo, pedido P5 ausente).
// Não é conta nova: 1, 7 e 30 dias saem de `m1DoVideo`, as outras de `viewsNaIdade`, com as tolerâncias de `MEASURE_RULES` que `curvaDoCanal` usa.
import { DAY, spDateOf } from '../time'
import { MEASURE_RULES } from '../medidas/regras'
import { medido, naoMedido, type Medida, type MotivoNaoMedido } from '../medidas/tipos'
import { m1DoVideo, viewsNaIdade, type FaltaLida, type IdadeDeMarca, type IdadeDeTela, type Leitura, type MarcaLida } from '../medidas/m1'

export interface PontoDoVideo {
  idadeDias: number
  ponto: Medida<number>
  /** O ponto tem marca ou falta gravada que vale (mesma base): o dado está online, nunca "no arquivo". */
  temMarca?: true
}

const IDADES_DE_MARCA: readonly number[] = MEASURE_RULES.screenAges
const MOTIVO_DA_FALTA = {
  sem_vizinha_antes: 'leitura_comecou_depois',
  sem_vizinha_depois: 'leitura_parou_antes',
  distantes: 'leituras_distantes',
} as const satisfies Record<string, MotivoNaoMedido>

type MarcasDoVideo = { marcas: Partial<Record<IdadeDeMarca, MarcaLida>>; faltas: Partial<Record<IdadeDeMarca, FaltaLida>> }

export function pontosDoVideo(video: { baseMs: number | null }, leituras: Leitura[] | undefined, marcas: MarcasDoVideo, agoraMs: number): PontoDoVideo[] {
  return montarPontos(video, leituras, marcas, agoraMs, (i, baseMs) =>
    m1DoVideo({ idadeDias: i, baseMs, agendadoOuNoAr: false, agoraMs, marca: marcas.marcas[i] ?? null, falta: marcas.faltas[i] ?? null, leituras }))
}

/**
 * Os mesmos pontos, para quem já tem o M1 do vídeo montado (`MedidasDoVideo.m1`): 1, 7 e 30 dias saem dele, sem refazer a marca; as outras
 * idades, como acima. A página do canal usa esta, porque o montador já devolveu o M1 de cada vídeo.
 */
export function pontosDoVideoDeM1(
  video: { baseMs: number | null },
  leituras: Leitura[] | undefined,
  m1: Record<IdadeDeTela, Medida<{ views: number }>>,
  marcas: MarcasDoVideo,
  agoraMs: number,
): PontoDoVideo[] {
  return montarPontos(video, leituras, marcas, agoraMs, (i) => m1[i])
}

/** 1, 7 e 30 dias: o M1. Nas outras idades: marca da mesma base, senão a série, senão o motivo da falta gravada. */
function montarPontos(
  video: { baseMs: number | null },
  leituras: Leitura[] | undefined,
  marcas: MarcasDoVideo,
  agoraMs: number,
  m1De: (idade: IdadeDeTela, baseMs: number) => Medida<{ views: number }>,
): PontoDoVideo[] {
  return MEASURE_RULES.curve.ages.map((idade): PontoDoVideo => {
    const base = video.baseMs
    if (base === null) return { idadeDias: idade, ponto: naoMedido('sem_publicacao') }
    const marca = marcas.marcas[idade]?.ageBaseAt === base ? marcas.marcas[idade] : undefined
    const falta = marcas.faltas[idade]?.ageBaseAt === base ? marcas.faltas[idade] : undefined
    const p: PontoDoVideo = { idadeDias: idade, ponto: pontoDaIdade(idade, base, marca, falta) }
    return marca || falta ? { ...p, temMarca: true } : p
  })

  function pontoDaIdade(idade: IdadeDeMarca, base: number, marca: MarcaLida | undefined, falta: FaltaLida | undefined): Medida<number> {
    if (IDADES_DE_MARCA.includes(idade)) {
      const m = m1De(idade as IdadeDeTela, base)
      if (m.estado === 'medido') return medido(m.valor.views, 1, m.janela)
      return naoMedido(m.motivo, { desde: m.desde, fechaEm: m.fechaEm })
    }
    const alvo = base + idade * DAY
    const janela = { de: spDateOf(base), ate: spDateOf(alvo), dias: idade }
    if (marca) return medido(marca.views, 1, janela)
    if (agoraMs < alvo) return naoMedido('fecha_em', { fechaEm: spDateOf(alvo) })
    const gap = idade >= MEASURE_RULES.curve.weeklyFromAge ? MEASURE_RULES.weeklyGapHours : MEASURE_RULES.maxGapHours
    const r = leituras ? viewsNaIdade(leituras, base, idade, { maxGapHoras: gap }) : null
    if (r && 'medido' in r) return medido(r.medido.views, 1, janela)
    if (falta) return naoMedido(falta.reason, { desde: falta.sinceAt === null ? undefined : spDateOf(falta.sinceAt) })
    return naoMedido(r ? MOTIVO_DA_FALTA[r.falta] : 'serie_nao_pedida')
  }
}
