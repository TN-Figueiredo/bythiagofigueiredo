// @vitest-environment node
// L105 séries, T2: nas idades 2, 3, 5, 14, 21, 60 e 90 as telas leem a marca gravada (R2: marca válida, depois série, depois o motivo da falta).
import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { derivarDoVideo } from '@/app/cms/(authed)/youtube/competitors/_historico/medidas/derivar-do-video'
import { lancamentosDoCanal } from '@/app/cms/(authed)/youtube/competitors/_canal/medidas/lancamentos-model'
import { formatoDoCanal } from '@/app/cms/(authed)/youtube/competitors/_canal/medidas/cabecalho-model'
import type { CanalInteiro } from '@/lib/youtube/observatorio/medidas-telas/carregar-do-canal'
import { pontosDoVideo, pontosDoVideoDeM1, type PontoDoVideo } from '@/lib/youtube/observatorio/medidas-telas/pontos-por-idade'
import { curvaDoCanal, type VideoComSerie } from '@/lib/youtube/observatorio/medidas/curva'
import { medidasDoCanal } from '@/lib/youtube/observatorio/medidas/do-canal'
import { m1DoVideo, viewsNaIdade, type FaltaLida, type IdadeDeMarca, type Leitura, type MarcaLida } from '@/lib/youtube/observatorio/medidas/m1'
import { MEASURE_RULES } from '@/lib/youtube/observatorio/medidas/regras'
import { AGORA_CHEIA, HOJE_CHEIA, insumosCheios } from './medidas-fixture'

const DAY = 864e5, H = 36e5
const AGORA = Date.UTC(2026, 9, 20, 18)
const NOVAS = MEASURE_RULES.ages.filter((i) => !(MEASURE_RULES.screenAges as readonly number[]).includes(i))
type Marcas = Partial<Record<IdadeDeMarca, MarcaLida>>

/** As marcas que o escritor gravaria a partir desta série. */
function marcasDaSerie(leituras: Leitura[], baseMs: number, idades: readonly IdadeDeMarca[] = MEASURE_RULES.ages): Marcas {
  const m: Marcas = {}
  for (const i of idades) {
    const r = viewsNaIdade(leituras, baseMs, i, { maxGapHoras: i >= 60 ? 192 : 36 })
    if ('medido' in r) m[i] = { views: r.medido.views, likes: null, comments: null, likesHidden: null, readBeforeAt: r.medido.antes, readAfterAt: r.medido.depois, ageBaseAt: baseMs }
  }
  return m
}
const serie = (pub: number, k: number): Leitura[] =>
  Array.from({ length: Math.floor((AGORA - pub) / DAY) + 1 }, (_, d) => ({ t: pub + d * DAY, views: 100 * d * k + 50, likes: null, comments: null }))
const VIDEOS = [1, 2, 3, 4, 5].map((k) => {
  const pub = AGORA - (100 + k) * DAY
  const leituras = serie(pub, k)
  return { id: 'v' + k, pub, leituras, marcas: marcasDaSerie(leituras, pub) }
})
const comSerie = (leituras: (v: (typeof VIDEOS)[number]) => Leitura[], marcas: boolean): VideoComSerie[] => VIDEOS.map((v) => ({
  formato: 'long', publicadoEm: v.pub, baseMs: v.pub, wasLive: false, agendadoOuNoAr: false, marcas: marcas ? v.marcas : {}, faltas: {}, leituras: leituras(v),
}))
const pontosDaCurva = (vs: VideoComSerie[]) => {
  const c = curvaDoCanal(vs, { formato: 'long', agoraMs: AGORA })
  if (c.estado !== 'medido') throw new Error('curva não medida')
  return c.valor
}

describe('curvaDoCanal com marcas', () => {
  it('série inteira e série cortada com marcas dão a mesma linha', () => {
    expect(pontosDaCurva(comSerie(() => [], true))).toEqual(pontosDaCurva(comSerie((v) => v.leituras, false)))
  })
  it('marca de outra base é ignorada, e sem marca nem série a base diminui', () => {
    const vs = comSerie(() => [], true)
    const outra = (m: MarcaLida): MarcaLida => ({ ...m, ageBaseAt: m.ageBaseAt + 1 })
    vs[0] = { ...vs[0]!, marcas: { ...vs[0]!.marcas, 14: outra(vs[0]!.marcas[14]!) } }
    const { 14: _sem, ...resto } = vs[1]!.marcas
    vs[1] = { ...vs[1]!, marcas: resto }
    expect(pontosDaCurva(vs).find((p) => p.idadeDias === 14)!.ponto).toMatchObject({ estado: 'medido', n: 3 })
  })
  it('marca de 60 dias com vão de 168 h traz a nota de série semanal', () => {
    const vs = comSerie(() => [], true).map((v) => ({ ...v, marcas: { ...v.marcas, 60: { ...v.marcas[60]!, readBeforeAt: v.baseMs! + 57 * DAY, readAfterAt: v.baseMs! + 64 * DAY } } }))
    const p = pontosDaCurva(vs)
    expect(p.find((q) => q.idadeDias === 60)!.ponto).toMatchObject({ notas: [{ tipo: 'serie_semanal' }] })
    expect(p.find((q) => q.idadeDias === 14)!.ponto).toMatchObject({ notas: [] })
  })
})

describe('pontos de um vídeo com marcas e faltas', () => {
  const v = VIDEOS[0]!
  const falta = (ageBaseAt: number): FaltaLida => ({ reason: 'leituras_distantes', sinceAt: null, ageBaseAt })
  const em14 = (p: PontoDoVideo[]) => p.find((q) => q.idadeDias === 14)!
  const pontos = (leituras: Leitura[], marcas: Marcas, faltas: Partial<Record<IdadeDeMarca, FaltaLida>> = {}) => pontosDoVideo({ baseMs: v.pub }, leituras, { marcas, faltas }, AGORA)

  it('a marca vence a série', () => {
    const marca = { ...v.marcas[14]!, views: 7 }
    expect(em14(pontos(v.leituras, { 14: marca })).ponto).toMatchObject({ valor: 7 })
  })
  it('falta gravada com série online mantém o ponto; sem a série, dá o motivo', () => {
    expect(em14(pontos(v.leituras, {}, { 14: falta(v.pub) })).ponto).toMatchObject({ estado: 'medido', valor: 1450 })
    expect(em14(pontos([], {}, { 14: falta(v.pub) })).ponto).toMatchObject({ estado: 'nao_medido', motivo: 'leituras_distantes' })
  })
  it('marca e falta de outra base são ignoradas', () => {
    const p = em14(pontos([], { 14: { ...v.marcas[14]!, ageBaseAt: v.pub + 1 } }, { 14: falta(v.pub + 1) }))
    expect(p.ponto).toMatchObject({ estado: 'nao_medido', motivo: 'leitura_comecou_depois' })
    expect(p.temMarca).toBeUndefined()
  })
  it('pontosDoVideoDeM1 aplica a mesma regra e põe temMarca', () => {
    const marcas = { marcas: v.marcas, faltas: {} }
    const m1 = Object.fromEntries(MEASURE_RULES.screenAges.map((i) => [i, m1DoVideo({ idadeDias: i, baseMs: v.pub, agendadoOuNoAr: false, agoraMs: AGORA, marca: v.marcas[i] ?? null, falta: null })])) as Parameters<typeof pontosDoVideoDeM1>[2]
    const p = pontosDoVideoDeM1({ baseMs: v.pub }, [], m1, marcas, AGORA)
    expect(p).toEqual(pontosDoVideo({ baseMs: v.pub }, [], marcas, AGORA))
    expect(p.every((q) => q.temMarca === true && q.ponto.estado === 'medido')).toBe(true)
  })
})

describe('tela do vídeo (derivarDoVideo): série cortada com marcas', () => {
  const tela = (leituras: (v: (typeof VIDEOS)[number]) => Leitura[], idades: readonly IdadeDeMarca[]) => {
    const marcas = new Map(VIDEOS.map((v) => [v.id, marcasDaSerie(v.leituras, v.pub, idades)]))
    const porVideo = new Map(VIDEOS.map((v) => [v.id, {
      m1: Object.fromEntries(MEASURE_RULES.screenAges.map((i) => [i, m1DoVideo({ idadeDias: i, baseMs: v.pub, agendadoOuNoAr: false, agoraMs: AGORA, marca: marcas.get(v.id)![i] ?? null, falta: null, leituras: leituras(v) })])),
      m5: { estado: 'nao_medido', motivo: 'serie_nao_pedida', notas: [] },
    }]))
    const videos = VIDEOS.map((v) => ({
      id: v.id, videoId: 'y' + v.id, publishedAt: new Date(v.pub).toISOString(), liveActualStartAt: null, liveBroadcastContent: 'none', wasLive: false, isShort: false,
      durationSeconds: 600, viewCount: 50_000, likeCount: null, commentCount: null, likesHidden: null, commentsDisabled: null, viewsHidden: null,
      discoveredAt: new Date(v.pub).toISOString(), missingSince: null, seriesTier: 'diaria', lastCheckedAt: null,
    }))
    const canal = {
      medidas: { porFormato: {}, m3a: {}, m8: {}, porVideo, falhas: [] }, videos: { lido: true, dados: videos }, retratos: { lido: true, dados: [] },
      marcas: { lido: true, dados: { marcas, faltas: new Map() } }, serie: { lido: true, dados: new Map(VIDEOS.map((v) => [v.id, leituras(v)])) },
      mudancas: { lido: false }, horas: { lido: false }, falhas: [], esgotou: [],
    } as unknown as CanalInteiro
    return derivarDoVideo(canal, { agoraMs: AGORA, video: { id: 'v1', publicadoEmMs: VIDEOS[0]!.pub, viewsAgora: 50_000, dur: 600 }, eixoH: { fromH: 0, H: 100 } }).idade
  }
  it('os mesmos 10 pontos e a mesma linha do normal', () => {
    const inteira = tela((v) => v.leituras, [1, 7, 30])
    expect(tela(() => [], MEASURE_RULES.ages)).toEqual(inteira)
    if (inteira.tipo !== 'ok') throw new Error('idade')
    expect(inteira.pontos).toHaveLength(10)
    expect(inteira.pontos.every((p) => p.video.tipo === 'medido' && p.normal.tipo === 'medido')).toBe(true)
  })
})

describe('Lançamentos: série cortada com marcas', () => {
  it('o mesmo até 30 dias', () => {
    const ins = insumosCheios()
    if (!ins.videos.lido || !ins.marcas.lido || ins.series === 'nao_pedida' || !ins.series.lido) throw new Error('fixture')
    const videos = ins.videos.dados
    const inteiras = ins.series.dados.series
    const marcas = new Map(ins.marcas.dados.marcas)
    for (const v of videos) {
      const base = v.publishedAt === null ? null : Date.parse(v.publishedAt)
      if (base !== null) marcas.set(v.id, { ...marcasDaSerie(inteiras.get(v.id) ?? [], base, NOVAS), ...marcas.get(v.id) })
    }
    const medidas = medidasDoCanal(ins, { agoraMs: AGORA_CHEIA })
    const modelo = (series: Map<string, Leitura[]>, m: typeof marcas) => lancamentosDoCanal({
      F: { num: (x) => String(x) }, medidas, videos, marcas: { ...ins.marcas.dados!, marcas: m }, serie: series,
      formato: formatoDoCanal(videos), titulos: new Map(), primeiraBusca: false, agoraMs: AGORA_CHEIA, hojeSP: HOJE_CHEIA,
    }).modelo
    const antes = modelo(inteiras, ins.marcas.dados.marcas)
    if (antes.tipo !== 'curvas') throw new Error('curvas')
    expect(antes.videos.some((v) => v.curva.some((p) => p.idadeDias === 14))).toBe(true)
    expect(modelo(new Map(), marcas)).toEqual(antes)
  })
})
