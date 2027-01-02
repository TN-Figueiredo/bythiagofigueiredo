// @vitest-environment node
// L108 T5d: a MESMA série, inteira e cortada em 01/11/2026 (o resto "foi para o arquivo"), pela cadeia real. Relógio fixo.
import { describe, expect, it } from 'vitest'
import { derivarDoVideo } from '@/app/cms/(authed)/youtube/competitors/_historico/medidas/derivar-do-video'
import { cartaoDaSubida, celulaDaSubida, type CartaoDaSubida } from '@/app/cms/(authed)/youtube/competitors/_historico/medidas/subida-model'
import { subidasDoVideo, type PontoDaSerie } from '@/lib/youtube/observatorio/medidas/subida'
import type { CanalInteiro } from '@/lib/youtube/observatorio/medidas-telas/carregar-do-canal'
import type { VideoLido } from '@/lib/youtube/observatorio/medidas/ler'

const DAY = 864e5
const AGORA = Date.parse('2026-12-30T15:00:00Z')
const PUB = Date.parse('2026-10-20T15:00:00Z') // primeira leitura, 12:00 de São Paulo
const CORTE = '2026-11-01'
const DESDE = Date.parse('2026-11-01T03:00:00Z')
const diaDe = (t: number): string => new Date(t).toISOString().slice(0, 10)

/** 10 views por dia; a partir de `salto`, 5.000 por dia. */
function serie(salto: string): PontoDaSerie[] {
  const out: PontoDaSerie[] = []
  let views = 0
  for (let t = PUB; t <= AGORA; t += DAY) {
    views += diaDe(t) >= salto ? 5000 : 10
    out.push({ dia: diaDe(t), t, views })
  }
  return out
}
const cortada = (s: PontoDaSerie[]): PontoDaSerie[] => s.filter((p) => p.dia >= CORTE)
const arquivo = { onlineDesde: DESDE, lido: true, coleta: PUB, publicadoEmMs: PUB, agoraMs: AGORA }
const cartao = (pontos: PontoDaSerie[], arq = arquivo): CartaoDaSubida =>
  cartaoDaSubida({
    hojeSP: diaDe(AGORA), semanal: false, saiu: false, diasDeContagem: pontos.length, subidas: subidasDoVideo(pontos, []), mudancas: [],
    inicioDaContagem: '2026-10-03', publicadoAntesDoInicio: false, arquivo: arq, primeiroDiaLido: pontos[0]!.dia,
  })

function derivado(pontos: PontoDaSerie[], over: { arquivo?: { onlineDesde: number | null; lido: boolean; coleta: number }; saiuEm?: string } = {}) {
  const v: VideoLido = {
    id: 'v1', videoId: 'yt1', publishedAt: new Date(PUB).toISOString(), liveActualStartAt: null, liveBroadcastContent: 'none', wasLive: false, isShort: false,
    durationSeconds: 600, viewCount: 50_000, likeCount: null, commentCount: null, likesHidden: null, commentsDisabled: null, viewsHidden: null,
    discoveredAt: new Date(PUB).toISOString(), missingSince: over.saiuEm ?? null, seriesTier: 'diaria', lastCheckedAt: null,
  }
  const porVideo = new Map([['v1', { m5: subidasDoVideo(pontos, []) }]])
  const c: CanalInteiro = {
    medidas: { porFormato: {}, m3a: {}, m8: {}, porVideo, falhas: [] } as unknown as CanalInteiro['medidas'],
    videos: { lido: true, dados: [v] }, retratos: { lido: true, dados: [] }, marcas: { lido: true, dados: { marcas: new Map(), faltas: new Map() } },
    serie: { lido: true, dados: new Map([['v1', pontos.map((p) => ({ t: p.t, views: p.views, likes: null, comments: null }))]]) } as unknown as CanalInteiro['serie'],
    mudancas: { lido: true, dados: new Map() } as unknown as CanalInteiro['mudancas'], horas: { lido: false, causa: 'erro_do_banco' }, falhas: [], esgotou: [],
  }
  return derivarDoVideo(c, {
    agoraMs: AGORA, video: { id: 'v1', publicadoEmMs: PUB, viewsAgora: 50_000, dur: 600 }, eixoH: { fromH: 0, H: 2000 },
    ...(over.arquivo ? { arquivo: over.arquivo } : {}),
  })
}

const CASOS: [salto: string, inteira: string, cortado: string][] = [
  ['2026-11-04', '2026-10-28', '＝ Sem subida desde 08/11/2026'],
  ['2026-11-09', '2026-11-02', '▲ Subida em 08/11 ou antes; o começo está no arquivo.'],
  ['2026-11-13', '2026-11-06', '▲ Subida em 08/11 ou antes; o começo está no arquivo.'],
]

describe('I1: o cartão da subida depois do corte', () => {
  it.each(CASOS)('salto em %s: nunca nega uma subida no período citado nem dá outra data sem "ou antes"', (salto, inteira, texto) => {
    const a = cartao(serie(salto), { ...arquivo, onlineDesde: null })
    const b = cartao(cortada(serie(salto)))
    expect(a.tipo === 'subiu' && a.dia).toBe(inteira)
    if (b.tipo === 'sem_subida') {
      expect(b.titulo).toBe(texto)
      expect(inteira < '2026-11-08').toBe(true)
    } else {
      expect(b.tipo === 'subiu' && b.fraseTopo).toBe(texto)
      expect(b).toMatchObject({ ouAntes: true, lista: null, nota: null, fator: null })
      expect(celulaDaSubida(b, 50)).toMatchObject({ valor: '08/11 ou antes', razao: '▲', sub: 'o começo está no arquivo' })
    }
  })

  it('subida que começa depois do primeiro dia avaliável: data e números iguais aos da série inteira', () => {
    const s = serie('2026-11-20')
    expect(cartao(cortada(s))).toEqual(cartao(s, { ...arquivo, onlineDesde: null }))
  })

  it('online desde não lido e vídeo além dos 89 dias: o primeiro dia avaliável da série lida vira "ou antes"', () => {
    const arq = { ...arquivo, lido: false, onlineDesde: null, publicadoEmMs: AGORA - 200 * DAY }
    expect(cartao(cortada(serie('2026-11-09')), arq)).toMatchObject({ dia: '2026-11-08', ouAntes: true })
    expect(cartao(cortada(serie('2026-11-20')), arq)).not.toHaveProperty('ouAntes')
  })

  it('tela inteira: resumo, célula e gráfico levam o "ou antes", sem os 14 dias antes', () => {
    const d = derivado(cortada(serie('2026-11-09')), { arquivo: { onlineDesde: DESDE, lido: true, coleta: PUB } })
    expect(d.subida).toMatchObject({ tipo: 'subiu', ouAntes: true })
    expect(d.resumo.frase).toContain('▲ Subiu em 08/11 ou antes; o começo está no arquivo.')
    expect(d.resumo.frase).not.toMatch(/14 dias/)
    expect(d.resumo.faixa.subida.valor).toBe('08/11 ou antes')
    expect(d.lista?.fraseDeDentro).toBeNull()
    expect(d.acrescimos.faixaAntes).toBeNull()
    expect(d.acrescimos.faixaSubida?.rotulo).toBe('subida em 08/11 ou antes; o começo está no arquivo')
  })
})
