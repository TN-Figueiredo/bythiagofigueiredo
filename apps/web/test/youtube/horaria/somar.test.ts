// @vitest-environment node
// O executor da soma da hora (E15 parte 2, T3): o laço e o estado final. Banco falso em memória; sem rede, banco ou relógio.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

const sentry = vi.hoisted(() => ({ captureMessage: vi.fn() }))
vi.mock('@sentry/nextjs', () => sentry)

import { somarPendentes, IDAS_PARA_ISOLAR, PARES_POR_LOTE } from '@/lib/youtube/horaria/somar'
import type { ItemDoLote } from '@/lib/youtube/horaria/soma'

const H = 3_600_000
const D = 24 * H
const T = Date.parse('2026-10-13T12:00:00-03:00')
const iso = (t: number): string => new Date(t).toISOString()

const item = (n: number, extra: Partial<ItemDoLote> = {}): ItemDoLote => ({
  video_id: `v${n}`,
  day: '2026-10-13',
  is_short: false,
  published_at: iso(T - D),
  base_em: iso(T - D),
  leituras: [{ taken_at: iso(T), views: 10, likes: 1, comments: 0 }],
  proxima: { taken_at: iso(T + H), views: 20, likes: 2, comments: 0 },
  sem_proxima: false,
  ...extra,
})
const itens = (de: number, quantos: number): ItemDoLote[] => Array.from({ length: quantos }, (_, i) => item(de + i))

interface Lote {
  mes: string | null
  pendentes: number
  continuar_de: string | null
  pares_de_ontem: number
  vistos: { mes: string; aguardando: number; congelados: number }[]
  dias: ItemDoLote[]
}
const OUT = '2026-10-01'
const NOV = '2026-11-01'
const lote = (dias: ItemDoLote[], extra: Partial<Lote> = {}): Lote => ({
  mes: OUT,
  pendentes: dias.length,
  continuar_de: dias.length > 0 ? OUT : null,
  pares_de_ontem: 7,
  vistos: [{ mes: OUT, aguardando: 0, congelados: 0 }],
  dias,
  ...extra,
})
const fim = (extra: Partial<Lote> = {}): Lote => lote([], extra)

interface Erro { code: string; message: string }
type Resposta = { data: unknown; error: Erro | null }
const ok = (data: unknown): Resposta => ({ data, error: null })
const falha = (code: string, message = 'x'): Resposta => ({ data: null, error: { code, message } })

interface PedidoDeLote { p_limit: number; p_desde?: string; p_pular: { video_id: string; day: string }[] }
interface PedidoDeSoma { p_dias: { video_id: string; day: string; fases: number }[] }

/** `lotes` é a fila de respostas do `lote`; `somar` responde cada `aplicar` (padrão: soma tudo). */
function banco(lotes: (Lote | Resposta | unknown)[], somar?: (p: PedidoDeSoma) => Resposta) {
  const pedidos: PedidoDeLote[] = []
  const somas: PedidoDeSoma[] = []
  const sinais: AbortSignal[] = []
  const fila = [...lotes]
  const sb = {
    rpc: (nome: string, args: unknown) => ({
      abortSignal: (s: AbortSignal): Promise<Resposta> => {
        sinais.push(s)
        if (nome === 'competitor_hour_fold_lote') {
          pedidos.push(structuredClone(args) as PedidoDeLote)
          const r = fila.shift()
          if (r === undefined) return Promise.reject(new Error('lote a mais'))
          return Promise.resolve(typeof r === 'object' && r !== null && 'error' in r ? (r as Resposta) : ok(r))
        }
        const p = structuredClone(args) as PedidoDeSoma
        somas.push(p)
        return Promise.resolve(
          somar ? somar(p) : ok({ somados: p.p_dias.length, repetidos: 0, ausentes: 0, congelados: 0 }),
        )
      },
    }),
  } as unknown as SupabaseClient
  return { sb, pedidos, somas, sinais }
}

const sempre = (): boolean => true
/** `true` nas primeiras `n` perguntas. */
const vezes = (n: number) => {
  let i = 0
  return (): boolean => i++ < n
}
const rodar = (b: ReturnType<typeof banco>, temTempo = sempre) => somarPendentes({ sb: b.sb, temTempo })

/** Recusa todo lote que leve o vídeo `ruim`. */
const recusando = (...ruins: string[]) => (p: PedidoDeSoma): Resposta =>
  p.p_dias.some((d) => ruins.includes(d.video_id))
    ? falha('P0001', 'lote_invalido')
    : ok({ somados: p.p_dias.length, repetidos: 0, ausentes: 0, congelados: 0 })

beforeEach(() => sentry.captureMessage.mockClear())

describe('o laço', () => {
  it('soma os lotes até não sobrar nada: ok, com o sinal de prazo em toda ida', async () => {
    const b = banco([lote(itens(0, 3)), lote(itens(3, 2)), fim()])
    const r = await rodar(b)
    expect(r).toMatchObject({ estado: 'ok', feitas: 5, deixadas: 0 })
    expect(r.motivo).toBeUndefined()
    expect(b.pedidos.map((p) => p.p_desde)).toEqual([undefined, OUT, OUT])
    expect(b.pedidos[0]?.p_limit).toBe(PARES_POR_LOTE)
    expect(b.sinais).toHaveLength(5)
    expect(b.somas[0]?.p_dias[0]).toEqual({
      video_id: 'v0',
      day: '2026-10-13',
      intervals_clean: 1,
      intervals_long: 0,
      fases: 1,
      parcelas: expect.any(Array),
    })
  })

  it('banco sem leitura nenhuma: ok com zero, e o zero de ontem vai no detalhe', async () => {
    const b = banco([fim({ mes: null, vistos: [], pares_de_ontem: 0 })])
    const r = await rodar(b)
    expect(r).toMatchObject({ estado: 'ok', feitas: 0, deixadas: 0, detalhe: { pares_de_ontem: 0 } })
    expect(b.somas).toEqual([])
  })

  it('mês sem pendente cortado por tempo no banco: segue do mês seguinte', async () => {
    const b = banco([fim({ continuar_de: NOV }), fim({ mes: NOV, vistos: [] })])
    expect((await rodar(b)).estado).toBe('ok')
    expect(b.pedidos[1]?.p_desde).toBe(NOV)
  })

  it('dias vazio com continuar_de igual ao enviado encerra com nada_somado', async () => {
    const b = banco([fim({ continuar_de: NOV }), fim({ mes: NOV, continuar_de: NOV })])
    const r = await rodar(b)
    expect(r).toMatchObject({ estado: 'erro', motivo: 'nada_somado' })
    expect(b.pedidos).toHaveLength(2)
  })

  it('pendente que não vem em dias e sem para onde seguir é erro', async () => {
    const r = await rodar(banco([fim({ pendentes: 3 })]))
    expect(r).toMatchObject({ estado: 'erro', motivo: 'nada_somado', deixadas: 3 })
  })

  it('aplicar com 0 somados e 0 repetidos = nada_somado', async () => {
    const b = banco([lote(itens(0, 2))], () => ok({ somados: 0, repetidos: 0, ausentes: 2, congelados: 0 }))
    expect(await rodar(b)).toMatchObject({ estado: 'erro', motivo: 'nada_somado', feitas: 0, deixadas: 2 })
    expect(b.pedidos).toHaveLength(1)
  })

  it('só repetidos é progresso: pede o próximo', async () => {
    const b = banco([lote(itens(0, 2)), fim()], () => ok({ somados: 0, repetidos: 2, ausentes: 0, congelados: 0 }))
    expect(await rodar(b)).toMatchObject({ estado: 'ok', feitas: 0 })
  })
})

describe('par ruim', () => {
  it('o que parcelasDoDia recusa sai do payload, entra em pular e o resto é somado', async () => {
    const ruim = item(1, { base_em: 'ontem' })
    const b = banco([lote([item(0), ruim, item(2)]), fim()])
    const r = await rodar(b)
    expect(r).toMatchObject({ estado: 'erro', motivo: 'par_recusado', feitas: 2, detalhe: { recusados: 1 } })
    expect(b.somas[0]?.p_dias.map((d) => d.video_id)).toEqual(['v0', 'v2'])
    expect(b.pedidos[1]?.p_pular).toEqual([{ video_id: 'v1', day: '2026-10-13' }])
    expect(sentry.captureMessage).toHaveBeenCalledWith(expect.stringContaining('v1 2026-10-13 (calculo)'), 'error')
  })

  it('lote que foi inteiro para pular segue para o próximo', async () => {
    const b = banco([lote([item(0, { base_em: 'x' })]), fim()])
    expect(await rodar(b)).toMatchObject({ estado: 'erro', motivo: 'par_recusado' })
    expect(b.somas).toEqual([])
    expect(b.pedidos).toHaveLength(2)
  })

  it('1 par inválido entre 600: 599 somados e erro', async () => {
    const b = banco([lote(itens(0, 500), { pendentes: 600 }), lote(itens(500, 100)), fim()], recusando('v317'))
    const r = await rodar(b)
    expect(r).toMatchObject({ estado: 'erro', motivo: 'par_recusado', feitas: 599, detalhe: { recusados: 1 } })
    expect(sentry.captureMessage).toHaveBeenCalledWith(expect.stringContaining('v317 2026-10-13 (lote_invalido)'), 'error')
    expect(b.pedidos[1]?.p_pular).toEqual([{ video_id: 'v317', day: '2026-10-13' }])
  })

  it.each([['22P02'], ['23502']])('SQLSTATE %s também parte o lote', async (code) => {
    const b = banco([lote(itens(0, 2)), fim()], (p) =>
      p.p_dias.some((d) => d.video_id === 'v1')
        ? falha(code)
        : ok({ somados: p.p_dias.length, repetidos: 0, ausentes: 0, congelados: 0 }),
    )
    expect(await rodar(b)).toMatchObject({ motivo: 'par_recusado', feitas: 1, detalhe: { recusados: 1 } })
    expect(sentry.captureMessage).toHaveBeenCalledWith(expect.stringContaining(`v1 2026-10-13 (${code})`), 'error')
  })

  it('idas esgotadas = par_recusado, com o já somado mantido', async () => {
    const b = banco([lote(itens(0, 4)), lote(itens(4, 500))], (p) =>
      p.p_dias.some((d) => Number(d.video_id.slice(1)) >= 4)
        ? falha('P0001', 'lote_invalido')
        : ok({ somados: p.p_dias.length, repetidos: 0, ausentes: 0, congelados: 0 }),
    )
    const r = await rodar(b)
    expect(r).toMatchObject({ estado: 'erro', motivo: 'par_recusado', feitas: 4 })
    // 1 do primeiro lote, 1 do segundo e as idas para isolar
    expect(b.somas).toHaveLength(2 + IDAS_PARA_ISOLAR)
    expect(b.pedidos).toHaveLength(2)
  })

  it('idas esgotadas sem nenhum par isolado: o aviso leva o código da recusa', async () => {
    // cada lote de 2 é recusado e as metades passam: 2 idas por lote, e o 11º já não tem ida
    const lotes = Array.from({ length: IDAS_PARA_ISOLAR / 2 + 1 }, (_, i) => lote(itens(i * 2, 2)))
    const b = banco(lotes, (p) =>
      p.p_dias.length > 1
        ? falha('P0001', 'lote_invalido')
        : ok({ somados: 1, repetidos: 0, ausentes: 0, congelados: 0 }),
    )
    expect(await rodar(b)).toMatchObject({ estado: 'erro', motivo: 'par_recusado', feitas: IDAS_PARA_ISOLAR, detalhe: { recusados: 0 } })
    expect(sentry.captureMessage).toHaveBeenCalledWith('soma_do_mapa: par_recusado lote_invalido', 'error')
  })

  it('muitos pares ruins no começo da fila: as idas acabam, mas os bons entram', async () => {
    const ruins = Array.from({ length: 8 }, (_, i) => `v${i}`)
    const r = await rodar(banco([lote(itens(0, 500))], recusando(...ruins)))
    expect(r).toMatchObject({ estado: 'erro', motivo: 'par_recusado', feitas: 492 })
  })

  it('erro que para o laço numa metade não deixa a outra ser enviada', async () => {
    let chamada = 0
    const b = banco([lote(itens(0, 4))], () =>
      chamada++ === 0 ? falha('P0001', 'lote_invalido') : falha('57014', 'canceling statement'),
    )
    expect(await rodar(b)).toMatchObject({ estado: 'erro', motivo: 'gravacao_falhou', feitas: 0 })
    expect(b.somas).toHaveLength(2)
  })

  it('o limite de tempo continua valendo ao partir o lote', async () => {
    const b = banco([lote(itens(0, 4))], recusando('v0'))
    const r = await rodar(b, vezes(2))
    expect(r).toMatchObject({ estado: 'parcial', motivo: 'sobrou', feitas: 2, deixadas: 2 })
    expect(b.somas).toHaveLength(2)
  })
})

describe('o que para o laço', () => {
  it.each([
    ['PGRST202', 'x', 'schema_ausente'],
    ['42883', 'x', 'schema_ausente'],
    ['57014', 'canceling statement', 'lote_falhou'],
  ])('lote com erro %s', async (code, message, motivo) => {
    const r = await rodar(banco([falha(code, message)]))
    expect(r).toMatchObject({ estado: 'erro', motivo, feitas: 0, deixadas: null })
  })

  it.each([
    ['PGRST202', 'x', 'schema_ausente'],
    ['P0001', 'versao_misturada', 'versao_misturada'],
    ['23514', 'video_congelado', 'video_congelado'],
    ['57014', 'canceling statement', 'gravacao_falhou'],
  ])('aplicar com erro %s %s: %s, sem partir o lote', async (code, message, motivo) => {
    const b = banco([lote(itens(0, 4))], () => falha(code, message))
    expect(await rodar(b)).toMatchObject({ estado: 'erro', motivo, feitas: 0, deixadas: 4 })
    expect(b.somas).toHaveLength(1)
  })

  it('a ida que lança vira erro, sem exceção para fora e sem mensagem no Sentry', async () => {
    const r = await rodar(banco([]))
    expect(r).toMatchObject({ estado: 'erro', motivo: 'lote_falhou' })
    expect(sentry.captureMessage).toHaveBeenCalledWith('soma_do_mapa: lote_falhou Error', 'error')
  })

  it.each([
    ['nulo', ok(null)],
    ['sem dias', ok({ mes: OUT })],
    ['item torto', ok({ ...lote(itens(0, 1)), dias: [{ video_id: 'v0' }] })],
  ])('resposta do lote fora da forma (%s): erro e nada aplicado', async (_nome, resposta) => {
    const b = banco([resposta])
    expect(await rodar(b)).toMatchObject({ estado: 'erro', motivo: 'resposta_invalida' })
    expect(b.somas).toEqual([])
  })

  it('resposta do aplicar fora da forma', async () => {
    const b = banco([lote(itens(0, 1))], () => ok({ somados: '1' }))
    expect(await rodar(b)).toMatchObject({ estado: 'erro', motivo: 'resposta_invalida', feitas: 0 })
  })
})

describe('ida que não volta (tempo esgotado)', () => {
  const esgotada = (nome = 'TimeoutError'): Resposta => falha('', `${nome}: The operation was aborted due to timeout`)
  /** O primeiro `aplicar` soma; os seguintes não voltam. */
  const depoisDeSomar = (nome?: string) => {
    let chamada = 0
    return (p: PedidoDeSoma): Resposta =>
      chamada++ === 0 ? ok({ somados: p.p_dias.length, repetidos: 0, ausentes: 0, congelados: 0 }) : esgotada(nome)
  }

  it('o lote é de 200 pares', () => {
    expect(PARES_POR_LOTE).toBe(200)
  })

  it.each([['TimeoutError'], ['AbortError']])('%s depois de já ter somado: parcial, sem repetir a ida', async (nome) => {
    const b = banco([lote(itens(0, 2), { pendentes: 4 }), lote(itens(2, 2)), fim()], depoisDeSomar(nome))
    expect(await rodar(b)).toMatchObject({ estado: 'parcial', motivo: 'sobrou', feitas: 2 })
    expect(b.somas).toHaveLength(2)
    expect(b.pedidos).toHaveLength(2)
    expect(sentry.captureMessage.mock.calls).toEqual([['soma_do_mapa: sobrou tempo_esgotado', 'error']])
  })

  it('sem nenhum par somado na rodada: gravacao_falhou', async () => {
    const b = banco([lote(itens(0, 2))], () => esgotada())
    expect(await rodar(b)).toMatchObject({ estado: 'erro', motivo: 'gravacao_falhou', feitas: 0 })
    expect(b.somas).toHaveLength(1)
    expect(sentry.captureMessage.mock.calls).toEqual([['soma_do_mapa: gravacao_falhou tempo_esgotado', 'error']])
  })

  it('código vazio sem ser tempo esgotado segue erro, mesmo com par somado', async () => {
    let chamada = 0
    const b = banco([lote(itens(0, 2), { pendentes: 4 }), lote(itens(2, 2))], (p) =>
      chamada++ === 0 ? ok({ somados: p.p_dias.length, repetidos: 0, ausentes: 0, congelados: 0 }) : falha('', 'TypeError: fetch failed'),
    )
    expect(await rodar(b)).toMatchObject({ estado: 'erro', motivo: 'gravacao_falhou', feitas: 2 })
  })
})

describe('tempo e deixadas', () => {
  it('sem tempo nenhum: parcial, sem ida ao banco', async () => {
    const b = banco([])
    expect(await rodar(b, () => false)).toMatchObject({ estado: 'parcial', motivo: 'sobrou', feitas: 0, deixadas: null })
    expect(b.sinais).toEqual([])
  })

  it('10 lotes disponíveis e tempo para 4: parcial com feitas = somados e o que falta no mês', async () => {
    const b = banco(Array.from({ length: 10 }, (_, i) => lote(itens(i * 2, 2), { pendentes: 20 - i * 2 })))
    const r = await rodar(b, vezes(4))
    expect(r).toMatchObject({ estado: 'parcial', motivo: 'sobrou', feitas: 8, deixadas: 12 })
    expect(b.pedidos).toHaveLength(4)
  })

  it('corte com mês ainda não visto: deixadas nulo', async () => {
    const b = banco([lote(itens(0, 2)), fim({ continuar_de: NOV })])
    expect(await rodar(b, vezes(2))).toMatchObject({ estado: 'parcial', feitas: 2, deixadas: null })
  })

  it('corte depois de somar todos os pendentes do mês, com continuar_de no mesmo mês: deixadas nulo', async () => {
    expect(await rodar(banco([lote(itens(0, 2))]), vezes(1))).toMatchObject({ estado: 'parcial', feitas: 2, deixadas: null })
  })
})

describe('estado final e detalhe', () => {
  it('aguardando não é erro e cada mês é contado uma vez', async () => {
    const out = { mes: OUT, aguardando: 3, congelados: 0 }
    const nov = { mes: NOV, aguardando: 2, congelados: 0 }
    const b = banco([
      lote(itens(0, 1), { vistos: [out] }),
      lote(itens(1, 1), { vistos: [out] }),
      fim({ mes: NOV, vistos: [out, nov] }),
    ])
    expect(await rodar(b)).toMatchObject({ estado: 'ok', detalhe: { aguardando: 5, congelados: 0 } })
  })

  it('congelado no lote = erro video_congelado, contado uma vez por mês', async () => {
    const out = { mes: OUT, aguardando: 0, congelados: 2 }
    const b = banco([lote(itens(0, 1), { vistos: [out] }), fim({ vistos: [out] })])
    expect(await rodar(b)).toMatchObject({ estado: 'erro', motivo: 'video_congelado', feitas: 1, detalhe: { congelados: 2 } })
  })

  it('congelado na gravação = erro, e o laço continua', async () => {
    const b = banco([lote(itens(0, 2)), fim()], () => ok({ somados: 1, repetidos: 0, ausentes: 0, congelados: 1 }))
    expect(await rodar(b)).toMatchObject({ estado: 'erro', motivo: 'video_congelado', feitas: 1, detalhe: { congelados: 1 } })
    expect(b.pedidos).toHaveLength(2)
  })

  it('congelado da gravação que volta no lote seguinte não conta duas vezes', async () => {
    const b = banco([lote(itens(0, 2)), fim({ vistos: [{ mes: OUT, aguardando: 0, congelados: 1 }] })], () =>
      ok({ somados: 1, repetidos: 0, ausentes: 0, congelados: 1 }),
    )
    expect(await rodar(b)).toMatchObject({ estado: 'erro', motivo: 'video_congelado', detalhe: { congelados: 1 } })
  })

  it('ausentes acumulam no detalhe', async () => {
    const b = banco([lote(itens(0, 2)), lote(itens(2, 3)), fim()], (p) =>
      ok({ somados: p.p_dias.length - 1, repetidos: 0, ausentes: 1, congelados: 0 }),
    )
    expect(await rodar(b)).toMatchObject({ estado: 'ok', feitas: 3, detalhe: { ausentes: 2 } })
  })

  it('com parte do lote repetida, fora_* não passa do número de somados', async () => {
    const dias = [item(0, { is_short: null }), item(1, { is_short: null })]
    const b = banco([lote(dias), fim()], () => ok({ somados: 1, repetidos: 1, ausentes: 0, congelados: 0 }))
    expect(await rodar(b)).toMatchObject({ estado: 'ok', detalhe: { fora_formato: 1 } })
  })

  it('fora_*, duas fases, sem_proxima (aviso, não erro) e pares_de_ontem da primeira resposta', async () => {
    const dias = [
      item(0, { published_at: iso(T - 20 * D), base_em: iso(T - 20 * D) }),
      item(1, { is_short: null }),
      item(2, { published_at: null, base_em: null }),
      // lançamento e depois no mesmo dia: a primeira leitura é exatamente a das 72 h
      item(3, {
        published_at: iso(T - 72 * H),
        base_em: iso(T - 72 * H),
        leituras: [
          { taken_at: iso(T), views: 10, likes: 1, comments: 0 },
          { taken_at: iso(T + H), views: 20, likes: 2, comments: 0 },
        ],
        proxima: { taken_at: iso(T + 2 * H), views: 30, likes: 3, comments: 0 },
      }),
      item(4, { proxima: null, sem_proxima: true }),
    ]
    const b = banco([lote(dias), fim({ pares_de_ontem: 99 })])
    const r = await rodar(b)
    expect(r.estado).toBe('ok')
    expect(r.detalhe).toEqual({
      aguardando: 0,
      congelados: 0,
      ausentes: 0,
      recusados: 0,
      fora_idade: 1,
      fora_formato: 1,
      fora_sem_data: 1,
      dias_de_duas_fases: 1,
      sem_proxima: 1,
      pares_de_ontem: 7,
    })
    expect(sentry.captureMessage).toHaveBeenCalledWith(expect.stringContaining('sem a leitura seguinte'), 'warning')
  })
})
