// @vitest-environment node
// Cálculo puro da soma da hora no mapa (E15 parte 2, T2). Sem banco, sem rede, sem relógio.
import { describe, it, expect } from 'vitest'
import { parcelasDoDia, type ItemDoLote, type LeituraDoLote, type Parcela } from '@/lib/youtube/horaria/soma'

const MIN = 60_000
const H = 60 * MIN
const D = 24 * H

/** Instante a partir de uma hora de parede de São Paulo. */
const sp = (iso: string): number => Date.parse(`${iso}-03:00`)
const iso = (t: number): string => new Date(t).toISOString()

// 2026-10-13 é terça-feira: 00:00 é a casa 48.
const DIA_00 = sp('2026-10-13T00:00:00')
const TERCA = 48

const leitura = (t: number, views: number, likes: number | null = 0, comments: number | null = 0): LeituraDoLote => ({
  taken_at: iso(t),
  views,
  likes,
  comments,
})

/** Os 25 valores acumulados a partir de 24 diferenças. */
const acumulado = (difs: readonly number[]): number[] =>
  difs.reduce<number[]>((acc, d) => [...acc, (acc[acc.length - 1] as number) + d], [1000])

const iguais = (d: number): number[] => new Array<number>(24).fill(d)
/** 24 diferenças que somam `total`. */
const somando = (total: number): number[] => [total - 23, ...new Array<number>(23).fill(1)]

/** Dia inteiro: 24 leituras (hora cheia + 1 min) e a `proxima` às 00:01 do dia seguinte. */
function serie(difs: { views?: number[]; likes?: number[]; comments?: number[] } = {}): LeituraDoLote[] {
  const v = acumulado(difs.views ?? iguais(10))
  const l = acumulado(difs.likes ?? iguais(1))
  const c = acumulado(difs.comments ?? iguais(1))
  return v.map((views, i) => leitura(DIA_00 + i * H + MIN, views, l[i] as number, c[i] as number))
}

function item(serieDoDia: LeituraDoLote[] = serie(), extra: Partial<ItemDoLote> = {}): ItemDoLote {
  return {
    video_id: 'v1',
    day: '2026-10-13',
    is_short: false,
    published_at: iso(DIA_00 - D),
    base_em: iso(DIA_00 - D),
    leituras: serieDoDia.slice(0, -1),
    proxima: serieDoDia[serieDoDia.length - 1] ?? null,
    sem_proxima: false,
    ...extra,
  }
}

/** Item com a base (e a publicação) em `base`. */
const comBase = (base: number, s = serie()): ItemDoLote => item(s, { published_at: iso(base), base_em: iso(base) })

const unica = (i: ItemDoLote): Parcela => {
  const r = parcelasDoDia(i)
  expect(r.parcelas).toHaveLength(1)
  return r.parcelas[0] as Parcela
}

const soma = (xs: readonly (number | null)[]): number => xs.reduce<number>((s, x) => s + (x ?? 0), 0)

describe('parcelasDoDia: dia completo', () => {
  it('24 intervalos limpos viram uma parcela, casa a casa, com fatia que soma 1', () => {
    const r = parcelasDoDia(item())
    expect(r).toMatchObject({
      video_id: 'v1', day: '2026-10-13', intervals_clean: 24, intervals_long: 0,
      fases: 1, duas_fases: false, fora: null,
    })
    const p = unica(item())
    expect(p.phase).toBe('lancamento')
    expect(p.casas.map((c) => c.i)).toEqual(Array.from({ length: 24 }, (_, h) => TERCA + h))
    expect(p.casas[0]).toEqual({ i: TERCA, n: 1, v: 10, l: 1, c: 1, sv: 1 / 24, sl: 1 / 24, sc: 1 / 24 })
    expect(soma(p.casas.map((c) => c.sv))).toBeCloseTo(1, 10)
    expect(soma(p.casas.map((c) => c.sl))).toBeCloseTo(1, 10)
    expect(soma(p.casas.map((c) => c.sc))).toBeCloseTo(1, 10)
    expect(p).toMatchObject({ video_days_views: 1, video_days_likes: 1, video_days_comments: 1, long_intervals: 0 })
  })

  it('a fase "depois" marca o bit 2', () => {
    const r = parcelasDoDia(comBase(DIA_00 - 5 * D))
    expect(r.fases).toBe(2)
    expect(r.parcelas.map((p) => p.phase)).toEqual(['depois'])
  })

  it('vídeo com 100x mais curtidas pesa o mesmo um dia', () => {
    const difs = Array.from({ length: 24 }, (_, i) => i + 1)
    const pequeno = unica(item(serie({ likes: difs })))
    const grande = unica(item(serie({ likes: difs.map((d) => d * 100) })))
    expect(grande.casas.map((c) => c.sl)).toEqual(pequeno.casas.map((c) => c.sl))
    expect(grande.video_days_likes).toBe(1)
    expect(pequeno.video_days_likes).toBe(1)
    expect(soma(grande.casas.map((c) => c.l))).toBe(100 * soma(pequeno.casas.map((c) => c.l)))
  })

  it.each([
    ['views', 200, 'video_days_views', 'sv'],
    ['likes', 20, 'video_days_likes', 'sl'],
    ['comments', 10, 'video_days_comments', 'sc'],
  ] as const)('mínimo da fatia de %s é %i', (contador, minimo, dias, casa) => {
    // Abaixo de 24, `somando` daria diferença negativa: aí as horas que sobram são zero.
    const difs = (total: number) => Array.from({ length: 24 }, (_, i) => (total >= 24 ? somando(total)[i]! : i < total ? 1 : 0))
    const abaixo = unica(item(serie({ [contador]: difs(minimo - 1) })))
    expect(abaixo[dias]).toBe(0)
    expect(abaixo.casas.every((c) => c[casa] === null)).toBe(true)
    const noMinimo = unica(item(serie({ [contador]: difs(minimo) })))
    expect(noMinimo[dias]).toBe(1)
    expect(soma(noMinimo.casas.map((c) => c[casa]))).toBeCloseTo(1, 10)
  })
})

describe('parcelasDoDia: fases e idade', () => {
  it('dia que cruza 72 h: duas parcelas, duas_fases e nenhuma fatia', () => {
    const r = parcelasDoDia(comBase(DIA_00 - 60 * H))
    expect(r).toMatchObject({ fases: 3, duas_fases: true, intervals_clean: 24, intervals_long: 0, fora: null })
    expect(r.parcelas.map((p) => [p.phase, p.casas.length])).toEqual([['lancamento', 12], ['depois', 12]])
    for (const p of r.parcelas) {
      expect(p).toMatchObject({ video_days_views: 0, video_days_likes: 0, video_days_comments: 0 })
      expect(p.casas.every((c) => c.sv === null && c.sl === null && c.sc === null)).toBe(true)
    }
  })

  it('dia que cruza 14 d: o que ficou fora da idade não conta, nem nas casas nem no longo', () => {
    const s = serie()
    // Buraco entre 20:01 e 22:01, já fora da idade.
    s.splice(21, 1)
    const r = parcelasDoDia(comBase(DIA_00 - 14 * D + 12 * H, s))
    expect(r).toMatchObject({ fases: 2, intervals_clean: 12, intervals_long: 0, fora: null, duas_fases: false })
    const p = r.parcelas[0] as Parcela
    expect(p.casas).toHaveLength(12)
    expect(p.long_views).toBe(0)
    expect(p.video_days_views).toBe(0)
  })

  it('dia que cruza 14 d com os 24 intervalos limpos: entra nas somas e não na fatia', () => {
    const r = parcelasDoDia(comBase(DIA_00 - 14 * D + 12 * H))
    expect(r).toMatchObject({ fases: 2, intervals_clean: 12, duas_fases: false })
    const p = r.parcelas[0] as Parcela
    expect(p).toMatchObject({ video_days_views: 0, video_days_likes: 0, video_days_comments: 0 })
    expect(p.casas.every((c) => c.sv === null && c.sl === null && c.sc === null)).toBe(true)
  })

  it('intervals_clean e intervals_long são a soma das parcelas', () => {
    const s = serie()
    s.splice(3, 1)
    s.splice(18, 1)
    const r = parcelasDoDia(comBase(DIA_00 - 60 * H, s))
    expect(r.parcelas).toHaveLength(2)
    expect(r.intervals_clean).toBe(soma(r.parcelas.flatMap((p) => p.casas.map((c) => c.n))))
    expect(r.intervals_long).toBe(soma(r.parcelas.map((p) => p.long_intervals)))
    expect(r.intervals_long).toBe(2)
    expect(r.intervals_clean).toBe(20)
  })

  it('a idade conta de base_em: publicada há 5 dias e iniciada há 2 h é lançamento', () => {
    const r = parcelasDoDia(item(serie(), { published_at: iso(DIA_00 - 5 * D), base_em: iso(DIA_00 - 2 * H) }))
    expect(r.fases).toBe(1)
    expect(r.parcelas.map((p) => p.phase)).toEqual(['lancamento'])
  })

  it.each([
    ['mais de 14 d', DIA_00 - 30 * D],
    ['antes da publicação', DIA_00 + 2 * D],
  ])('dia inteiro fora por idade (%s): só registro, bit 8', (_nome, base) => {
    expect(parcelasDoDia(comBase(base))).toMatchObject({
      fases: 8, fora: 'idade', parcelas: [], intervals_clean: 0, intervals_long: 0, duas_fases: false,
    })
  })
})

describe('parcelasDoDia: hora de São Paulo', () => {
  it('o intervalo 23:00 a 00:00 de São Paulo vai para o dia e a casa de São Paulo, com entrada em UTC', () => {
    const r = unica(
      item([], {
        leituras: [{ taken_at: '2026-10-14T02:01:00+00:00', views: 10, likes: 1, comments: 0 }],
        proxima: { taken_at: '2026-10-14T03:01:00+00:00', views: 15, likes: 1, comments: 0 },
      }),
    )
    expect(r.casas).toEqual([{ i: TERCA + 23, n: 1, v: 5, l: 0, c: 0, sv: null, sl: null, sc: null }])
  })
})

describe('parcelasDoDia: quando o dado não existe', () => {
  it('buraco: intervalo longo vai para long_*, nunca para uma casa', () => {
    const s = serie()
    s.splice(5, 1)
    const p = unica(item(s))
    expect(p).toMatchObject({ long_intervals: 1, long_views: 20, long_likes: 2, long_comments: 2, video_days_views: 0 })
    expect(p.casas).toHaveLength(22)
    expect(p.casas.map((c) => c.i)).not.toContain(TERCA + 4)
    expect(p.casas.map((c) => c.i)).not.toContain(TERCA + 5)
  })

  it('uma leitura só e sem proxima: registro com 0 e 0, nenhuma parcela', () => {
    const s = serie()
    const r = parcelasDoDia(item([], { leituras: [s[0]!], proxima: null, sem_proxima: true }))
    expect(r).toMatchObject({ intervals_clean: 0, intervals_long: 0, fases: 0, parcelas: [], fora: null })
  })

  it('proxima distante: o intervalo longo entra em long_*', () => {
    const p = unica(item([], { leituras: [leitura(DIA_00 + 23 * H + MIN, 10)], proxima: leitura(DIA_00 + 30 * H, 40) }))
    expect(p).toMatchObject({ long_intervals: 1, long_views: 30, casas: [] })
  })

  it('menos de 24 intervalos limpos: soma as casas e video_days não sobe', () => {
    const s = serie()
    const p = unica(item(s, { leituras: s.slice(0, 24), proxima: null }))
    expect(p.casas).toHaveLength(23)
    expect(p.casas.every((c) => c.sv === null)).toBe(true)
    expect(p).toMatchObject({ video_days_views: 0, video_days_likes: 0, video_days_comments: 0 })
  })

  it('curtida nula num dos lados: não soma nem vira 0, e não há fatia dela', () => {
    const s = serie()
    s[3] = { ...s[3]!, likes: null }
    const p = unica(item(s))
    expect(p.casas[2]!.l).toBeNull()
    expect(p.casas[3]!.l).toBeNull()
    expect(p.casas[2]!.v).toBe(10)
    expect(p.casas.every((c) => c.sl === null)).toBe(true)
    expect(p).toMatchObject({ video_days_likes: 0, video_days_views: 1, neg_likes_n: 0 })
  })

  it('diferença zero é zero, não é nula', () => {
    const difs = iguais(10)
    difs[0] = 0
    expect(unica(item(serie({ views: difs }))).casas[0]!.v).toBe(0)
  })

  it('diferença negativa: vai para neg_*, fora do valor da casa, sem fatia daquele contador', () => {
    const difs = iguais(10)
    difs[2] = -5
    const p = unica(item(serie({ views: difs })))
    expect(p).toMatchObject({ neg_views_n: 1, neg_views_sum: -5, video_days_views: 0, video_days_likes: 1 })
    expect(p.casas[2]).toMatchObject({ n: 1, v: null, l: 1 })
    expect(p.casas.every((c) => c.sv === null)).toBe(true)
  })

  it('intervalo longo com diferença negativa: conta em long_intervals e neg_*; long_* soma só o positivo', () => {
    const p = unica(
      item([], { leituras: [leitura(DIA_00 + MIN, 100, 5, 5)], proxima: leitura(DIA_00 + 3 * H + MIN, 90, 8, 3) }),
    )
    expect(p).toMatchObject({
      long_intervals: 1, long_views: 0, long_likes: 3, long_comments: 0,
      neg_views_n: 1, neg_views_sum: -10, neg_likes_n: 0, neg_likes_sum: 0, neg_comments_n: 1, neg_comments_sum: -2,
    })
  })

  it.each([
    ['is_short', { is_short: null }, 'formato'],
    ['published_at', { published_at: null, base_em: null }, 'sem_data'],
  ] as const)('%s nulo: só registro, bit 16', (_nome, extra, fora) => {
    expect(parcelasDoDia(item(serie(), extra))).toMatchObject({
      fases: 16, fora, parcelas: [], intervals_clean: 0, intervals_long: 0,
    })
  })

  it('data ilegível estoura, para o par sair do lote', () => {
    expect(() => parcelasDoDia(item(serie(), { base_em: 'x' }))).toThrow('data_invalida')
  })
})
