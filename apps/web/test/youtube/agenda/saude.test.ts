// @vitest-environment node
/**
 * A5 E16, Tarefa 11: o vigia enxerga cada tarefa da agenda (a segunda fonte do relatório de saúde dos crons).
 * Parte pura (`avaliarAgenda`), a leitura limitada (`lerAgendaDoVigia`) e as duas rotas (`/api/health` e o cron-watchdog).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))

import { avaliarAgenda, lerAgendaDoVigia, type ItemAgenda } from '@/lib/youtube/agenda/saude'
import { lerEstado } from '@/lib/youtube/agenda/estado'
import { TODAS_AS_DEFINICOES } from '@/lib/youtube/agenda/definicoes'
import { chaveDoPeriodo } from '@/lib/youtube/agenda/periodo'
import { buildCronHealthReport, resolveCronName } from '@/lib/ops/cron-health-report'
import type { EstadoAgenda, LinhaTarefa } from '@/lib/youtube/agenda/tipos'
import { GET as healthGET } from '../../../src/app/api/health/route'
import { GET as watchdogGET } from '../../../src/app/api/cron/cron-watchdog/route'
import { getSupabaseServiceClient } from '@/lib/supabase/service'

const H = 3_600_000
const MIN = 60_000
const AGORA = Date.now()
const iso = (ms: number): string => new Date(ms).toISOString()

const CAT = [
  { nome: 'leitura_horaria', toleranciaVigiaH: 2, nuncaDesliga: undefined },
  { nome: 'sincronizar_canais', toleranciaVigiaH: 8, nuncaDesliga: undefined },
  { nome: 'serie_semanal', toleranciaVigiaH: 36, nuncaDesliga: undefined },
] as const

function linha(task: string, lastOk: string | null): LinhaTarefa {
  return {
    task, period_key: 'k', status: null, attempts: null, runs: null, unfinished_n: null, started_at: null, finished_at: null,
    done_n: null, left_n: null, reason: null, last_ok_at: lastOk, last_run_status: null, last_run_done_n: null,
  }
}
function estado(oks: Record<string, string | null>, desde: string | null, catalogo: readonly { nome: string }[] = CAT): { valor: EstadoAgenda } {
  return { valor: { agora: iso(AGORA), desde, tarefas: catalogo.map(c => linha(c.nome, oks[c.nome] ?? null)) } }
}
const porNome = (itens: ItemAgenda[], nome: string): ItemAgenda => {
  const i = itens.find(x => x.nome === nome)
  if (!i) throw new Error(`sem item ${nome}`)
  return i
}

/** A tarefa `playlists_semanais` só liga com `OBS_X3_PLAYLISTS=on`; estes testes não são sobre ela. */
const ENV = { OBS_X3_PLAYLISTS: 'on', OBS_WATCH_READ: 'on', AB_NATIVO_REGISTRO: 'on', OBS_SINAIS_NICHO: 'on', OBS_MEDIDA_D2: 'on' } as NodeJS.ProcessEnv

describe('avaliarAgenda (puro)', () => {
  it('apagar os ok de uma tarefa a acusa pelo nome, com as outras em dia', () => {
    const e = estado({ sincronizar_canais: iso(AGORA - H), serie_semanal: iso(AGORA - 5 * H) }, iso(AGORA - 5 * H))
    const itens = avaliarAgenda(e, CAT, AGORA, {})
    expect(itens.filter(i => i.status === 'late').map(i => i.nome)).toEqual(['leitura_horaria'])
    expect(porNome(itens, 'sincronizar_canais').status).toBe('ok')
    expect(porNome(itens, 'serie_semanal').status).toBe('ok')
  })

  it('tabela vazia lê como "sem leitura", nunca verde', () => {
    const itens = avaliarAgenda(estado({}, null), CAT, AGORA, {})
    expect(itens).toHaveLength(3)
    expect(itens.every(i => i.status === 'unknown')).toBe(true)
    expect(itens.some(i => i.status === 'ok')).toBe(false)
  })

  it('sem ok, mas a agenda existe há menos que a tolerância', () => {
    const itens = avaliarAgenda(estado({}, iso(AGORA - 3 * H)), CAT, AGORA, {})
    expect(porNome(itens, 'serie_semanal').status).toBe('unknown')
    expect(porNome(itens, 'serie_semanal').ultimoOk).toBeNull()
    // e a horária (tolerância 2 h) com agenda de 3 h e nenhum ok é atrasada
    expect(porNome(itens, 'leitura_horaria').status).toBe('late')
  })

  it('ok velho além da tolerância', () => {
    const itens = avaliarAgenda(estado({ leitura_horaria: iso(AGORA - (2 * H + 5 * MIN)) }, iso(AGORA - 9 * H)), CAT, AGORA, {})
    expect(porNome(itens, 'leitura_horaria').status).toBe('late')
  })

  it('ok dentro da tolerância', () => {
    const itens = avaliarAgenda(estado({ leitura_horaria: iso(AGORA - (H + 59 * MIN)) }, iso(AGORA - 9 * H)), CAT, AGORA, {})
    const i = porNome(itens, 'leitura_horaria')
    expect(i.status).toBe('ok')
    expect(i.ultimoOk).toBe(iso(AGORA - (H + 59 * MIN)))
    expect(i.toleranciaH).toBe(2)
  })

  it('tarefa nova no catálogo entra no relatório sem tocar em vercel.json nem em resolveCronName', () => {
    const cat = [...CAT, { nome: 'tarefa_inventada_agora', toleranciaVigiaH: 1, nuncaDesliga: undefined }]
    const itens = avaliarAgenda(estado({}, iso(AGORA - 5 * H), cat), cat, AGORA, {})
    expect(itens.map(i => i.nome)).toContain('tarefa_inventada_agora')
    const rel = buildCronHealthReport([], new Date(AGORA), itens)
    expect(rel.crons.map(c => c.name)).toContain('agenda:tarefa_inventada_agora')
    expect(rel.lateNames).toContain('agenda:tarefa_inventada_agora')
    // OP-5: o mapa de nomes de cron não conhece nenhum nome do catálogo, nem do real nem do de teste.
    const fonte = readFileSync(resolve(__dirname, '../../../src/lib/ops/cron-health-report.ts'), 'utf8')
    for (const nome of [...cat.map(c => c.nome), ...TODAS_AS_DEFINICOES.map(d => d.nome)]) {
      expect(fonte.includes(`'${nome}'`), nome).toBe(false)
      expect(resolveCronName(`/api/cron/sync-youtube?mode=${nome}`)).toBe('sync-youtube')
    }
    const vercel = readFileSync(resolve(__dirname, '../../../vercel.json'), 'utf8')
    for (const d of TODAS_AS_DEFINICOES) expect(vercel.includes(d.nome), d.nome).toBe(false)
  })

  it('tarefa em OBS_AGENDA_TASKS_OFF aparece como desligada', () => {
    const e = estado({}, iso(AGORA - 9 * H))
    const itens = avaliarAgenda(e, CAT, AGORA, { OBS_AGENDA_TASKS_OFF: 'leitura_horaria' })
    expect(porNome(itens, 'leitura_horaria').status).toBe('desligada')
    expect(porNome(itens, 'sincronizar_canais').status).toBe('late')
    const rel = buildCronHealthReport([], new Date(AGORA), itens)
    expect(rel.lateNames).not.toContain('agenda:leitura_horaria')
    expect(rel.disabledNames).toEqual(['agenda:leitura_horaria'])
  })

  it('agenda off: todas desligadas, menos a que nunca desliga', () => {
    const cat = [...CAT, { nome: 'anular_identidade', toleranciaVigiaH: 4, nuncaDesliga: true }]
    const e = estado({}, iso(AGORA - 9 * H), cat)
    const itens = avaliarAgenda(e, cat, AGORA, { OBS_AGENDA: 'off' })
    for (const n of ['leitura_horaria', 'sincronizar_canais', 'serie_semanal']) {
      expect(porNome(itens, n).status).toBe('desligada')
      expect(porNome(itens, n).motivo).toBe('agenda off')
    }
    // avaliada normalmente: sem ok e agenda de 9 h contra tolerância de 4 h
    expect(porNome(itens, 'anular_identidade').status).toBe('late')
  })

  it('ok exatamente na tolerância ainda é ok; um milissegundo além é late (fronteira do <=)', () => {
    const noLimite = avaliarAgenda(estado({ leitura_horaria: iso(AGORA - 2 * H) }, iso(AGORA - 9 * H)), CAT, AGORA, {})
    expect(porNome(noLimite, 'leitura_horaria').status).toBe('ok')
    const alem = avaliarAgenda(estado({ leitura_horaria: iso(AGORA - 2 * H - 1) }, iso(AGORA - 9 * H)), CAT, AGORA, {})
    expect(porNome(alem, 'leitura_horaria').status).toBe('late')
  })

  it.each(['prazo', 'excecao', 'erro_do_banco', 'forma_invalida'] as const)(
    'estado não lido (causa %s): UMA entrada agenda:leitura late, sem o texto do banco; as tarefas não viram "ok"',
    causa => {
      const itens = avaliarAgenda({ porque: 'erro do banco (código 42501)', causa }, CAT, AGORA, {})
      expect(itens).toHaveLength(1)
      expect(itens[0]).toMatchObject({ nome: 'leitura', status: 'late', motivo: 'não foi possível ler a agenda' })
      expect(JSON.stringify(itens)).not.toContain('42501')
      const rel = buildCronHealthReport([], new Date(AGORA), itens)
      expect(rel.lateNames).toEqual(['agenda:leitura'])
      expect(rel.status).toBe('degraded')
    },
  )

  it('estado não lido SEM causa (campo opcional ausente): trata como falha, nunca como schema ausente', () => {
    const itens = avaliarAgenda({ porque: 'migration da agenda não aplicada (código PGRST202)' }, CAT, AGORA, {})
    expect(itens.map(i => [i.nome, i.status])).toEqual([['leitura', 'late']])
  })

  it('estado não lido com as desligadas: elas continuam à vista, mais a entrada de leitura', () => {
    const itens = avaliarAgenda({ porque: 'o banco não respondeu', causa: 'prazo' }, CAT, AGORA, { OBS_AGENDA_TASKS_OFF: 'serie_semanal' })
    expect(itens.map(i => [i.nome, i.status])).toEqual([['serie_semanal', 'desligada'], ['leitura', 'late']])
  })

  it('schema da agenda ausente (antes da MG10): não conferida, nunca late', () => {
    const itens = avaliarAgenda({ porque: 'qualquer frase', causa: 'schema_ausente' }, CAT, AGORA, {})
    expect(itens).toHaveLength(3)
    expect(itens.every(i => i.status === 'unknown')).toBe(true)
    for (const i of itens) expect(i.motivo).toBe('não conferida (schema ausente)')
    expect(JSON.stringify(itens)).not.toContain('PGRST')
  })

  it('agenda off vale mesmo com o estado ilegível: desligada, não late', () => {
    const itens = avaliarAgenda({ porque: 'erro do banco (código 42501)', causa: 'erro_do_banco' }, CAT, AGORA, { OBS_AGENDA: 'off' })
    expect(itens).toHaveLength(3)
    expect(itens.every(i => i.status === 'desligada')).toBe(true)
  })
})

// ---- a leitura limitada -------------------------------------------------------------------------------------------

type Resp = { data: unknown; error: { code?: string; message?: string } | null }
function sbRpc(resp: () => Promise<Resp>) {
  const chamadas: Array<{ fn: string; args: unknown }> = []
  const sb = {
    rpc: vi.fn((fn: string, args: unknown) => {
      chamadas.push({ fn, args })
      return { abortSignal: () => resp() }
    }),
  }
  return { sb, chamadas }
}
const respostaDaAgenda = (oks: Record<string, string | null>, desde: string | null): Resp => ({
  data: {
    agora: iso(AGORA), desde,
    tarefas: TODAS_AS_DEFINICOES.map(d => linha(d.nome, oks[d.nome] ?? null)).map(l => ({ ...l, period_key: chaveDoPeriodo(
      TODAS_AS_DEFINICOES.find(d => d.nome === l.task)!.periodo, AGORA) })),
  },
  error: null,
})

describe('lerAgendaDoVigia', () => {
  afterEach(() => { vi.useRealTimers() })

  it('pede o estado das tarefas do catálogo real, com a chave do período corrente', async () => {
    const { sb, chamadas } = sbRpc(() => Promise.resolve(respostaDaAgenda({}, null)))
    await lerAgendaDoVigia(sb as never, AGORA, ENV)
    expect(chamadas).toHaveLength(1)
    expect(chamadas[0]!.fn).toBe('competitor_agenda_state')
    const a = chamadas[0]!.args as { p_tasks: string[]; p_period_keys: string[] }
    expect(a.p_tasks).toEqual(TODAS_AS_DEFINICOES.map(d => d.nome))
    expect(a.p_period_keys).toEqual(TODAS_AS_DEFINICOES.map(d => chaveDoPeriodo(d.periodo, AGORA)))
  })

  it('tabela vazia: todas unknown, nenhuma ok', async () => {
    const { sb } = sbRpc(() => Promise.resolve(respostaDaAgenda({}, null)))
    const r = await lerAgendaDoVigia(sb as never, AGORA, ENV)
    expect(r.itens).toHaveLength(TODAS_AS_DEFINICOES.length)
    expect(r.itens.every(i => i.status === 'unknown')).toBe(true)
    expect(r.nota).toBeNull()
  })

  it('função da agenda ausente (PGRST202) e tabela ausente (PGRST205, 42P01): não conferida, sem nota de falha', async () => {
    for (const code of ['PGRST202', 'PGRST205', '42P01']) {
      const { sb } = sbRpc(() => Promise.resolve({ data: null, error: { code, message: 'TEXTO-SENTINELA-DO-BANCO' } }))
      const r = await lerAgendaDoVigia(sb as never, AGORA, ENV)
      expect(r.itens.every(i => i.status === 'unknown' && i.motivo === 'não conferida (schema ausente)'), code).toBe(true)
      expect(JSON.stringify(r)).not.toContain('SENTINELA')
    }
  })

  it('o banco não respondeu (lança): UMA entrada agenda:leitura late, nota visível, sem texto do banco', async () => {
    const { sb } = sbRpc(() => Promise.reject(new Error('TEXTO-SENTINELA-DO-BANCO')))
    const r = await lerAgendaDoVigia(sb as never, AGORA, ENV)
    expect(r.itens.map(i => [i.nome, i.status, i.motivo])).toEqual([['leitura', 'late', 'não foi possível ler a agenda']])
    expect(r.nota).toBe('agenda não conferida: o banco não respondeu')
    expect(JSON.stringify(r)).not.toContain('SENTINELA')
  })

  it('AbortError do prazo (cliente devolve código vazio, não lança): late, não some do relatório', async () => {
    const { sb } = sbRpc(() => Promise.resolve({ data: null, error: { code: '', message: 'AbortError: The operation was aborted due to timeout' } }))
    const r = await lerAgendaDoVigia(sb as never, AGORA, ENV)
    expect(r.itens.map(i => [i.nome, i.status])).toEqual([['leitura', 'late']])
    const rel = buildCronHealthReport([], new Date(AGORA), r.itens)
    expect(rel.lateNames).toEqual(['agenda:leitura'])
  })

  it('erro de transporte (código sem forma de código do banco): late', async () => {
    const { sb } = sbRpc(() => Promise.resolve({ data: null, error: { code: 'ECONNRESET', message: 'fetch failed' } }))
    const r = await lerAgendaDoVigia(sb as never, AGORA, ENV)
    expect(r.itens.map(i => [i.nome, i.status])).toEqual([['leitura', 'late']])
  })

  it('resposta nula sem erro: late (a agenda não pôde ser lida)', async () => {
    const { sb } = sbRpc(() => Promise.resolve({ data: null, error: null }))
    const r = await lerAgendaDoVigia(sb as never, AGORA, ENV)
    expect(r.itens.map(i => [i.nome, i.status])).toEqual([['leitura', 'late']])
  })

  it('o banco não responde nunca: o prazo corta e a agenda aparece late', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { sb } = sbRpc(() => new Promise<Resp>(() => undefined))
    const p = lerAgendaDoVigia(sb as never, AGORA, ENV)
    await vi.advanceTimersByTimeAsync(10_000)
    const r = await p
    expect(r.itens.map(i => [i.nome, i.status])).toEqual([['leitura', 'late']])
    expect(r.nota).toBe('agenda não conferida: o banco não respondeu')
  })

  it('cliente sem rpc (lança ao chamar): mesma saída, nunca propaga', async () => {
    const r = await lerAgendaDoVigia({} as never, AGORA, ENV)
    expect(r.itens.map(i => [i.nome, i.status])).toEqual([['leitura', 'late']])
    expect(r.nota).not.toBeNull()
  })

  it('erro do banco com código (permissão): late, visível, sem o texto do banco', async () => {
    const { sb } = sbRpc(() => Promise.resolve({ data: null, error: { code: '42501', message: 'TEXTO-SENTINELA-DO-BANCO' } }))
    const r = await lerAgendaDoVigia(sb as never, AGORA, ENV)
    expect(r.itens.map(i => [i.nome, i.status])).toEqual([['leitura', 'late']])
    expect(r.nota).toBeNull()
    expect(JSON.stringify(r)).not.toContain('SENTINELA')
    expect(JSON.stringify(r)).not.toContain('42501')
  })

  it('resposta fora da forma: late (não é "tudo ok")', async () => {
    const { sb } = sbRpc(() => Promise.resolve({ data: { agora: 'x' }, error: null }))
    const r = await lerAgendaDoVigia(sb as never, AGORA, ENV)
    expect(r.itens.map(i => [i.nome, i.status])).toEqual([['leitura', 'late']])
  })

  it('a classificação é pela causa que lerEstado devolve, não pela frase', async () => {
    const { sb: s1 } = sbRpc(() => Promise.resolve({ data: null, error: { code: 'PGRST202' } }))
    expect(await lerEstado(s1 as never, [])).toMatchObject({ causa: 'schema_ausente' })
    const { sb: s2 } = sbRpc(() => Promise.reject(new Error('x')))
    expect(await lerEstado(s2 as never, [])).toMatchObject({ causa: 'excecao' })
  })

  it('OBS_AGENDA=off com a leitura falhando: as desligadas ficam como estão; a anulação de identidade (nuncaDesliga) não se desliga, então a leitura que falhou é acusada', async () => {
    const { sb } = sbRpc(() => Promise.reject(new Error('x')))
    const r = await lerAgendaDoVigia(sb as never, AGORA, { OBS_AGENDA: 'off' })
    expect(r.itens.filter(i => i.status === 'desligada').map(i => i.nome)).toEqual(TODAS_AS_DEFINICOES.filter(d => !d.nuncaDesliga).map(d => d.nome))
    expect(r.itens.filter(i => i.status !== 'desligada')).toEqual([expect.objectContaining({ nome: 'leitura', status: 'late' })])
  })

  it('OBS_AGENDA=off: desligadas, mesmo com a tabela ausente', async () => {
    const { sb } = sbRpc(() => Promise.resolve({ data: null, error: { code: 'PGRST202' } }))
    const r = await lerAgendaDoVigia(sb as never, AGORA, { OBS_AGENDA: 'off' })
    const desligadas = r.itens.filter(i => i.status === 'desligada')
    expect(desligadas.length).toBe(TODAS_AS_DEFINICOES.filter(d => !d.nuncaDesliga).length)
    expect(desligadas.every(i => i.motivo === 'agenda off')).toBe(true)
  })
})

// ---- a junção com a E14: o vigia enxerga as CINCO tarefas ------------------------------------------------------------

describe('o vigia enxerga as nove tarefas (as duas da E14, a medida do banco e as marcas de idade inclusive)', () => {
  const HORAS = (n: number) => iso(AGORA - n * H)
  const TODAS = ['leitura_horaria', 'anular_identidade', 'particoes_a_frente', 'soma_do_mapa', 'tamanho_do_banco', 'poda_acesso_ia', 'poda_leituras_watch', 'marcas_de_idade', 'playlists_semanais', 'leitura_watch', 'registro_teste_nativo', 'avisos_pendentes', 'sincronizar_canais', 'retratos_comentarios', 'serie_semanal', 'sinais_do_nicho', 'medida_d2']

  it('o padrão do vigia são as nove, na ordem do catálogo', () => {
    expect(TODAS_AS_DEFINICOES.map(d => d.nome)).toEqual(TODAS)
  })

  it('(A5 E10) o vigia acusa tamanho_do_banco pelo nome: sem `ok` há mais de 36 h é late, com as outras em dia', async () => {
    const emDia = Object.fromEntries(TODAS.map(n => [n, HORAS(1)]))
    const { sb } = sbRpc(() => Promise.resolve(respostaDaAgenda({ ...emDia, tamanho_do_banco: null }, HORAS(60))))
    const a = await lerAgendaDoVigia(sb as never, AGORA, ENV)
    expect(a.itens.filter(i => i.status === 'late').map(i => i.nome)).toEqual(['tamanho_do_banco'])
    expect(a.itens.find(i => i.nome === 'tamanho_do_banco')).toMatchObject({ toleranciaH: 36 })
  })

  it('(A5 E10) OBS_AGENDA_TASKS_OFF com tamanho_do_banco: desligada; a variável apagada deixa ligada', async () => {
    const emDia = Object.fromEntries(TODAS.map(n => [n, HORAS(1)]))
    const { sb } = sbRpc(() => Promise.resolve(respostaDaAgenda({ ...emDia, tamanho_do_banco: null }, HORAS(60))))
    const off = await lerAgendaDoVigia(sb as never, AGORA, { OBS_AGENDA_TASKS_OFF: 'tamanho_do_banco' } as never)
    expect(off.itens.find(i => i.nome === 'tamanho_do_banco')?.status).not.toBe('late')
    const env: Record<string, string | undefined> = { OBS_AGENDA_TASKS_OFF: 'tamanho_do_banco' }
    delete env.OBS_AGENDA_TASKS_OFF
    const on = await lerAgendaDoVigia(sb as never, AGORA, env as never)
    expect(on.itens.find(i => i.nome === 'tamanho_do_banco')?.status).toBe('late')
  })

  it('a anulação de identidade (LGPD) parada além da tolerância (36 h): late, nomeada; dentro dela: ok', async () => {
    const { sb: velho } = sbRpc(() => Promise.resolve(respostaDaAgenda({ anular_identidade: HORAS(36 * 1 + 1) }, HORAS(60))))
    const a = await lerAgendaDoVigia(velho as never, AGORA, {})
    expect(a.itens.find(i => i.nome === 'anular_identidade')).toMatchObject({ status: 'late', toleranciaH: 36 })
    const { sb: bom } = sbRpc(() => Promise.resolve(respostaDaAgenda({ anular_identidade: HORAS(35) }, HORAS(60))))
    const b = await lerAgendaDoVigia(bom as never, AGORA, {})
    expect(b.itens.find(i => i.nome === 'anular_identidade')).toMatchObject({ status: 'ok' })
  })

  it('a anulação que nunca rodou numa agenda com mais de 36 h: late "sem leitura"; os retratos também', async () => {
    const { sb } = sbRpc(() => Promise.resolve(respostaDaAgenda({}, HORAS(40))))
    const r = await lerAgendaDoVigia(sb as never, AGORA, ENV)
    for (const nome of ['anular_identidade', 'retratos_comentarios']) expect(r.itens.find(i => i.nome === nome), nome).toMatchObject({ status: 'late', motivo: 'sem leitura' })
  })

  it('OBS_AGENDA_TASKS_OFF: os retratos saem "desligada"; a anulação continua cobrada (late se parada)', async () => {
    const { sb } = sbRpc(() => Promise.resolve(respostaDaAgenda({}, HORAS(60))))
    const r = await lerAgendaDoVigia(sb as never, AGORA, { OBS_AGENDA_TASKS_OFF: 'retratos_comentarios,anular_identidade' })
    expect(r.itens.find(i => i.nome === 'retratos_comentarios')).toMatchObject({ status: 'desligada', motivo: 'tarefa desligada (OBS_AGENDA_TASKS_OFF)' })
    expect(r.itens.find(i => i.nome === 'anular_identidade')).toMatchObject({ status: 'late' })
  })
})

// ---- o vigia não alcança o código pesado -----------------------------------------------------------------------------

describe('o grafo de imports do vigia', () => {
  const SRC = resolve(__dirname, '../../../src')
  const resolverImport = (de: string, alvo: string): string | null => {
    const base = alvo.startsWith('@/') ? join(SRC, alvo.slice(2)) : alvo.startsWith('.') ? resolve(dirname(de), alvo) : null
    if (base === null) return null
    for (const c of [base + '.ts', base + '.tsx', join(base, 'index.ts')]) { try { if (statSync(c).isFile()) return c } catch { /* tenta o próximo */ } }
    return null
  }
  const importsDe = (f: string): string[] => {
    const src = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    const out: string[] = []
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s+(?!type\b)[^'"]*?from\s+['"]([^'"]+)['"]/g)) out.push(m[1]!)
    for (const m of src.matchAll(/(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g)) out.push(m[1]!)
    return out.map(a => resolverImport(f, a)).filter((x): x is string => x !== null)
  }
  const alcanca = (inicio: string): Set<string> => {
    const visto = new Set<string>()
    const pilha = [inicio]
    while (pilha.length > 0) {
      const f = pilha.pop()!
      if (visto.has(f)) continue
      visto.add(f)
      pilha.push(...importsDe(f))
    }
    return visto
  }
  const rel = (s: Set<string>): string[] => [...s].map(f => f.slice(SRC.length + 1))

  it('saude.ts não alcança a coleta de comentários, a anulação, a leitura horária, o catálogo com código nem o disparo', () => {
    const r = rel(alcanca(join(SRC, 'lib/youtube/agenda/saude.ts')))
    for (const proibido of [
      'lib/youtube/observatorio/comentarios/coletar.ts', 'lib/youtube/observatorio/comentarios/anular.ts', 'lib/youtube/horaria/executar.ts',
      'lib/youtube/agenda/catalogo.ts', 'lib/youtube/agenda/executar.ts', 'lib/youtube/agenda/despachante.ts',
    ]) expect(r, proibido).not.toContain(proibido)
    expect(r.filter(f => f.startsWith('lib/youtube/agenda/tarefas/'))).toEqual([])
  })

  it('o módulo leve das definições não importa catalogo, executar, despachante nem as tarefas (nenhum ciclo)', () => {
    const r = rel(alcanca(join(SRC, 'lib/youtube/agenda/definicoes.ts')))
    for (const proibido of ['lib/youtube/agenda/catalogo.ts', 'lib/youtube/agenda/executar.ts', 'lib/youtube/agenda/despachante.ts', 'lib/youtube/agenda/saude.ts']) expect(r, proibido).not.toContain(proibido)
    expect(r.filter(f => f.startsWith('lib/youtube/agenda/tarefas/'))).toEqual([])
  })

  // m-4 do portão final: as definições são "leves de propósito", mas importavam VALOR de competitor-sync-batch.ts (Sentry, cliente de serviço,
  // sync, captura, cota, notificações, classificador de Shorts) e por isso `/api/health` e o `cron-watchdog` carregavam a coleta inteira.
  it('saude.ts e definicoes.ts não alcançam competitor-sync-batch.ts (as constantes de tempo moram num módulo só de constantes)', () => {
    for (const f of ['lib/youtube/agenda/saude.ts', 'lib/youtube/agenda/definicoes.ts']) {
      const r = rel(alcanca(join(SRC, f)))
      expect(r, f).not.toContain('lib/youtube/competitor-sync-batch.ts')
      expect(r, f).toContain('lib/youtube/competitor-batch-constantes.ts')
    }
  })

  it('o módulo de constantes não importa nada (nem a coleta), e competitor-sync-batch.ts continua exportando os mesmos valores', async () => {
    const r = rel(alcanca(join(SRC, 'lib/youtube/competitor-batch-constantes.ts')))
    expect(r).toEqual(['lib/youtube/competitor-batch-constantes.ts'])
    const constantes = await import('@/lib/youtube/competitor-batch-constantes')
    const lote = await import('@/lib/youtube/competitor-sync-batch')
    expect(constantes.BATCH_BUDGET_MS).toBe(200_000)
    expect(constantes.WEEKLY_DEADLINE_MS).toBe(210_000)
    for (const nome of ['COMPETITORS_MAX_DURATION_S', 'PROOF_TIMEOUT_MS', 'RECORD_RESERVE_MS', 'FINISH_RESERVE_MS', 'CHANNEL_CALL_WORST_MS', 'WEEKLY_CALL_WORST_MS', 'BATCH_BUDGET_MS', 'WEEKLY_DEADLINE_MS'] as const) {
      expect(lote[nome], nome).toBe(constantes[nome])
    }
  })

  it('competitor-sync-batch.ts e competitor-health.ts continuam sem importar catalogo, definicoes nem executar', () => {
    for (const f of ['lib/youtube/competitor-sync-batch.ts', 'lib/youtube/competitor-health.ts']) {
      const r = rel(alcanca(join(SRC, f)))
      for (const proibido of ['lib/youtube/agenda/catalogo.ts', 'lib/youtube/agenda/definicoes.ts', 'lib/youtube/agenda/executar.ts']) expect(r, `${f} -> ${proibido}`).not.toContain(proibido)
    }
  })
})

// ---- OP-5 ---------------------------------------------------------------------------------------------------------

describe('nenhuma chave de cron_health por tarefa (OP-5)', () => {
  function arquivos(dir: string, out: string[] = []): string[] {
    for (const nome of readdirSync(dir)) {
      const p = join(dir, nome)
      if (statSync(p).isDirectory()) arquivos(p, out)
      else if (/\.(ts|tsx)$/.test(nome)) out.push(p)
    }
    return out
  }
  it('recordCronSuccess( e recordCronFailure( nunca levam o nome de uma tarefa do catálogo', () => {
    const nomes = [...TODAS_AS_DEFINICOES.map(d => d.nome), 'anular_identidade', 'retratos_comentarios', 'tamanho_do_banco', 'soma_do_mapa', 'podas']
    const achados: string[] = []
    for (const f of arquivos(resolve(__dirname, '../../../src'))) {
      const linhas = readFileSync(f, 'utf8').split('\n')
      linhas.forEach((l, i) => {
        if (!/recordCron(Success|Failure)\(/.test(l)) return
        const janela = linhas.slice(i, i + 3).join(' ')
        if (nomes.some(n => janela.includes(`'${n}'`) || janela.includes(`"${n}"`) || janela.includes(`agenda:${n}`))) achados.push(`${f}:${i + 1}`)
      })
    }
    expect(achados).toEqual([])
  })
})

// ---- as duas rotas ------------------------------------------------------------------------------------------------

const SECRET = 'test-secret'
const mock = vi.mocked(getSupabaseServiceClient)
const cronRow = (cron_name: string) => ({
  cron_name, last_success_at: iso(Date.now() - 5 * MIN), last_failure_at: null, last_error: null, consecutive_failures: 0, severity: 'info',
})

function sbDasRotas(agenda: () => Promise<Resp>) {
  const select = vi.fn(() => {
    const payload = { data: [] as unknown[], error: null }
    const thenable = Promise.resolve(payload) as Promise<typeof payload> & { eq: unknown }
    thenable.eq = vi.fn(() => ({ single: vi.fn(() => Promise.resolve({ data: { consecutive_failures: 0 } })) }))
    return thenable
  })
  const from = vi.fn((t?: string) => (t === 'sites' ? { select: () => ({ abortSignal: () => Promise.resolve({ data: [{ id: 's1' }], error: null }) }) } : { select, upsert: vi.fn(() => Promise.resolve({ error: null })) }))
  const rpc = vi.fn((fn: string) => {
    if (fn === 'obs_archive_atraso' || fn === 'obs_archive_vigia_remocao') return { abortSignal: () => Promise.resolve({ data: (fn === 'obs_archive_atraso' ? { amarelos: 0, vermelhos: 0, mais_antiga: null, meses_sem_selo: 0 } : { c1: 0, c2: 0, c3: 0, c4: 0 }), error: null }) }
    if (fn === 'competitor_agenda_state') return { abortSignal: () => agenda() }
    if (fn === 'obs_partitions_months_ahead') {
      const conv = iso(Date.now() - 3_600_000)
      const linhas = ['competitor_video_daily', 'competitor_video_early', 'competitor_video_hourly'].map(table_name => ({ table_name, months_ahead: 12, converted_at: conv }))
      return { abortSignal: () => Promise.resolve({ data: linhas, error: null }) }
    }
    return Promise.resolve({ data: true, error: null })
  })
  return { from, rpc }
}

describe('as duas rotas leem a agenda sem derrubar o resto', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('CRON_SECRET', SECRET)
    vi.stubEnv('OBS_X3_PLAYLISTS', 'on')
    vi.stubEnv('OBS_WATCH_READ', 'on')
    vi.stubEnv('AB_NATIVO_REGISTRO', 'on')
    vi.stubEnv('OBS_SINAIS_NICHO', 'on')
    vi.stubEnv('OBS_MEDIDA_D2', 'on')
    vi.stubEnv('NTFY_URL', 'https://ntfy.example/topico')
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

  const reqHealth = () => new Request('http://localhost/api/health', { headers: { authorization: `Bearer ${SECRET}` } }) as never
  const reqWatchdog = () => new Request('http://localhost/api/cron/cron-watchdog', { method: 'GET', headers: { authorization: `Bearer ${SECRET}` } })

  it('/api/health antes da MG10 (função ausente): status e demais crons como antes; tarefas "não conferida"; nada técnico vaza', async () => {
    mock.mockReturnValue(sbDasRotas(() => Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'TEXTO-SENTINELA-DO-BANCO' } })) as never)
    const res = await healthGET(reqHealth())
    const corpo = await res.json() as { status: string; crons: Array<{ name: string; status: string }>; unknownNames: string[]; disabledNames: string[] }
    expect(res.status).toBe(200)
    expect(corpo.status).toBe('ok')
    for (const d of TODAS_AS_DEFINICOES) expect(corpo.unknownNames).toContain(`agenda:${d.nome}`)
    expect(corpo.disabledNames).toEqual([])
    const texto = JSON.stringify(corpo)
    expect(texto).not.toContain('SENTINELA')
    expect(texto).not.toContain('PGRST')
  })

  it('/api/health com a agenda sem resposta: o vigia ACUSA (agenda:leitura late, degraded), os demais crons como antes', async () => {
    mock.mockReturnValue(sbDasRotas(() => Promise.reject(new Error('x'))) as never)
    const res = await healthGET(reqHealth())
    const corpo = await res.json() as { status: string; crons: Array<{ name: string; status: string }>; agendaNota?: string }
    expect(res.status).toBe(200)
    expect(corpo.status).toBe('degraded')
    expect(corpo.crons.filter(c => c.status === 'late').map(c => c.name)).toEqual(['agenda:leitura'])
    expect(corpo.crons.filter(c => c.name.startsWith('agenda:')).map(c => c.name)).toEqual(['agenda:leitura', 'agenda:particoes_meses_a_frente', 'agenda:arquivo_atraso_copia', 'agenda:arquivo_vigia_remocao'])
    expect(corpo.agendaNota).toBe('agenda não conferida: o banco não respondeu')
  })

  it('/api/health com tarefa atrasada: degraded, nomeada; com OBS_AGENDA=off: tudo desligada e status não muda', async () => {
    mock.mockReturnValue(sbDasRotas(() => Promise.resolve(respostaDaAgenda({
      leitura_horaria: iso(Date.now() - 5 * H), sincronizar_canais: iso(Date.now() - H), serie_semanal: iso(Date.now() - H), poda_leituras_watch: iso(Date.now() - H), leitura_watch: iso(Date.now() - H), registro_teste_nativo: iso(Date.now() - H), avisos_pendentes: iso(Date.now() - H),
    }, iso(Date.now() - 30 * H)))) as never)
    const res = await healthGET(reqHealth())
    const corpo = await res.json() as { status: string; crons: Array<{ name: string; status: string }> }
    expect(corpo.status).toBe('degraded')
    expect(corpo.crons.filter(c => c.name.startsWith('agenda:') && c.status === 'late').map(c => c.name)).toEqual(['agenda:leitura_horaria'])

    vi.stubEnv('OBS_AGENDA', 'off')
    mock.mockReturnValue(sbDasRotas(() => Promise.resolve({ data: null, error: { code: 'PGRST202' } })) as never)
    const off = await (await healthGET(reqHealth())).json() as { status: string; disabledNames: string[] }
    expect(off.status).toBe('ok')
    expect(off.disabledNames).toEqual(TODAS_AS_DEFINICOES.filter(d => !d.nuncaDesliga).map(d => `agenda:${d.nome}`))
  })

  it('/api/health com a anulação parada: degraded e agenda:anular_identidade nomeada', async () => {
    mock.mockReturnValue(sbDasRotas(() => Promise.resolve(respostaDaAgenda({
      leitura_horaria: iso(Date.now() - H), sincronizar_canais: iso(Date.now() - H), serie_semanal: iso(Date.now() - H),
      retratos_comentarios: iso(Date.now() - H), soma_do_mapa: iso(Date.now() - H), tamanho_do_banco: iso(Date.now() - H), marcas_de_idade: iso(Date.now() - H), playlists_semanais: iso(Date.now() - H), poda_leituras_watch: iso(Date.now() - H), leitura_watch: iso(Date.now() - H), registro_teste_nativo: iso(Date.now() - H), avisos_pendentes: iso(Date.now() - H), sinais_do_nicho: iso(Date.now() - H), medida_d2: iso(Date.now() - H), anular_identidade: iso(Date.now() - 40 * H),
    }, iso(Date.now() - 60 * H)))) as never)
    const res = await healthGET(reqHealth())
    const corpo = await res.json() as { status: string; crons: Array<{ name: string; status: string }> }
    expect(corpo.status).toBe('degraded')
    expect(corpo.crons.filter(c => c.name.startsWith('agenda:') && c.status === 'late').map(c => c.name)).toEqual(['agenda:anular_identidade', 'agenda:particoes_a_frente'])
  })

  it('cron-watchdog antes da MG10: ok e nenhum push', async () => {
    const push = vi.fn(() => Promise.resolve(new Response(null, { status: 200 })))
    vi.stubGlobal('fetch', push)
    mock.mockReturnValue(sbDasRotas(() => Promise.resolve({ data: null, error: { code: 'PGRST205' } })) as never)
    const corpo = await (await watchdogGET(reqWatchdog())).json() as Record<string, unknown>
    expect(corpo.status).toBe('ok')
    expect(corpo.alerted).toBe(false)
    expect(push).not.toHaveBeenCalled()
  })

  it('cron-watchdog com a leitura da agenda estourando o prazo: avisa por agenda:leitura (não fica cego)', async () => {
    const push = vi.fn((_u: unknown, _i?: unknown) => Promise.resolve(new Response(null, { status: 200 })))
    vi.stubGlobal('fetch', push)
    mock.mockReturnValue(sbDasRotas(() => Promise.resolve({ data: null, error: { code: '', message: 'AbortError' } })) as never)
    const corpo = await (await watchdogGET(reqWatchdog())).json() as { status: string; lateNames?: string[] }
    expect(corpo.status).toBe('degraded')
    expect(corpo.lateNames).toEqual(['agenda:leitura'])
    expect(push).toHaveBeenCalledTimes(1)
  })

  it('cron-watchdog com a leitura horária atrasada: avisa pelo nome da tarefa', async () => {
    const push = vi.fn((_u: unknown, _i?: unknown) => Promise.resolve(new Response(null, { status: 200 })))
    vi.stubGlobal('fetch', push)
    mock.mockReturnValue(sbDasRotas(() => Promise.resolve(respostaDaAgenda({
      leitura_horaria: iso(Date.now() - 5 * H), sincronizar_canais: iso(Date.now() - H), serie_semanal: iso(Date.now() - H), poda_leituras_watch: iso(Date.now() - H), leitura_watch: iso(Date.now() - H), registro_teste_nativo: iso(Date.now() - H), avisos_pendentes: iso(Date.now() - H),
    }, iso(Date.now() - 30 * H)))) as never)
    const corpo = await (await watchdogGET(reqWatchdog())).json() as { status: string; lateNames?: string[] }
    expect(corpo.status).toBe('degraded')
    expect(corpo.lateNames).toEqual(['agenda:leitura_horaria'])
    expect(push).toHaveBeenCalledTimes(1)
  })
})

describe('soma_do_mapa no vigia (E15 parte 2, T4a)', () => {
  const avaliar = (ok: number, env: NodeJS.ProcessEnv) =>
    avaliarAgenda(estado({ soma_do_mapa: iso(AGORA - ok * H) }, iso(AGORA - 100 * H), TODAS_AS_DEFINICOES), TODAS_AS_DEFINICOES, AGORA, env)
  it('sem sucesso há mais de 36 h fica atrasada; dentro das 36 h, ok', () => {
    expect(porNome(avaliar(37, ENV), 'soma_do_mapa').status).toBe('late')
    expect(porNome(avaliar(35, ENV), 'soma_do_mapa').status).toBe('ok')
  })
  it('desligada aparece desligada, nunca atrasada', () => {
    expect(porNome(avaliar(100, { ...ENV, OBS_AGENDA_TASKS_OFF: 'soma_do_mapa' }), 'soma_do_mapa').status).toBe('desligada')
  })
})
