// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { CATALOGO, DEFINICOES, agendaLigada, tarefasDesligadas, notaDoInterruptorDaAgenda } from '@/lib/youtube/agenda/catalogo'
import { DEFINICOES_COMENTARIOS, DEFINICOES_MANUTENCAO, TODAS_AS_DEFINICOES } from '@/lib/youtube/agenda/definicoes'
import {
  LIMITE_FUNCAO_MS, ARRENDAMENTO_TTL_S, HORARIA_ULTIMA_ONDA_MS, HORARIA_CHAMADA_MS, HORARIA_FIM_MS, BANCO_MS,
  LEVE_COMECA_ATE_MS, LEVE_FIM_MS, PESADA_FIM_MS, RODANDO_VENCE_MIN,
} from '@/lib/youtube/agenda/relogio'
import { BATCH_BUDGET_MS, WEEKLY_DEADLINE_MS, COMPETITORS_MAX_DURATION_S, RECORD_RESERVE_MS, CHANNEL_CALL_WORST_MS, WEEKLY_CALL_WORST_MS } from '@/lib/youtube/competitor-sync-batch'
import { RULES } from '@/lib/youtube/observatorio/rules'
import { COMMENT_RULES } from '@/lib/youtube/observatorio/comentarios/regras'

const guardado = { a: process.env.OBS_AGENDA, t: process.env.OBS_AGENDA_TASKS_OFF }
beforeEach(() => { delete process.env.OBS_AGENDA; delete process.env.OBS_AGENDA_TASKS_OFF })
afterEach(() => {
  if (guardado.a === undefined) delete process.env.OBS_AGENDA; else process.env.OBS_AGENDA = guardado.a
  if (guardado.t === undefined) delete process.env.OBS_AGENDA_TASKS_OFF; else process.env.OBS_AGENDA_TASKS_OFF = guardado.t
})

const CAT = DEFINICOES.map(d => ({ nome: d.nome, nuncaDesliga: d.nuncaDesliga }))

describe('OBS_AGENDA', () => {
  it('agenda ligada com a variável ausente (padrão: lê process.env, apagada)', () => {
    delete process.env.OBS_AGENDA
    expect(agendaLigada()).toBe(true)
    expect(agendaLigada({})).toBe(true)
  })
  it('agenda desligada só com off', () => {
    expect(agendaLigada({ OBS_AGENDA: 'off' })).toBe(false)
    for (const v of ['OFF', 'Off', '0', '', ' ', ' off', 'off ', 'false', 'on']) expect(agendaLigada({ OBS_AGENDA: v }), JSON.stringify(v)).toBe(true)
  })
  it('sem argumento, lê process.env na hora da chamada', () => {
    process.env.OBS_AGENDA = 'off'
    expect(agendaLigada()).toBe(false)
    process.env.OBS_AGENDA = ''
    expect(agendaLigada()).toBe(true)
  })
})

describe('nota do interruptor da agenda', () => {
  const NOTA = 'valor não reconhecido em OBS_AGENDA; a agenda segue ligada'
  it('sem nota com a variável apagada, vazia ou exatamente off (lê process.env)', () => {
    delete process.env.OBS_AGENDA
    expect(notaDoInterruptorDaAgenda()).toBeNull()
    expect(notaDoInterruptorDaAgenda({})).toBeNull()
    expect(notaDoInterruptorDaAgenda({ OBS_AGENDA: '' })).toBeNull()
    expect(notaDoInterruptorDaAgenda({ OBS_AGENDA: 'off' })).toBeNull()
    process.env.OBS_AGENDA = 'off'
    expect(notaDoInterruptorDaAgenda()).toBeNull()
  })
  it('qualquer outro valor: nota fixa, sem o valor, e a agenda segue ligada', () => {
    for (const v of ['OFF', ' off', 'off\n', 'off ', '0', 'false', 'disabled', ' ', 'on']) {
      const n = notaDoInterruptorDaAgenda({ OBS_AGENDA: v })
      expect(n, JSON.stringify(v)).toBe(NOTA)
      expect(agendaLigada({ OBS_AGENDA: v }), JSON.stringify(v)).toBe(true)
    }
    process.env.OBS_AGENDA = 'segredo-xyz'
    expect(notaDoInterruptorDaAgenda()).toBe(NOTA)
    expect(notaDoInterruptorDaAgenda()).not.toContain('segredo')
  })
})

describe('OBS_AGENDA_TASKS_OFF', () => {
  it('todas as tarefas ligadas com a variável ausente', () => {
    delete process.env.OBS_AGENDA_TASKS_OFF
    const r = tarefasDesligadas(process.env, CAT)
    expect([...r.desligadas]).toEqual([])
    expect(r.desconhecidas).toEqual([])
  })
  it('vazia ou só espaços: nada desligado, nada desconhecido', () => {
    for (const v of ['', '   ', ',', ' , , ']) {
      const r = tarefasDesligadas({ OBS_AGENDA_TASKS_OFF: v }, CAT)
      expect([...r.desligadas], JSON.stringify(v)).toEqual([])
      expect(r.desconhecidas, JSON.stringify(v)).toEqual([])
    }
  })
  it('lista com espaços, vazios e nome desconhecido', () => {
    const r = tarefasDesligadas({ OBS_AGENDA_TASKS_OFF: ' leitura_horaria , ,nao_existe' }, CAT)
    expect([...r.desligadas]).toEqual(['leitura_horaria'])
    expect(r.desconhecidas).toEqual(['nao_existe'])
  })
  it('nome desconhecido repetido aparece uma vez; os conhecidos entram todos', () => {
    const r = tarefasDesligadas({ OBS_AGENDA_TASKS_OFF: 'x,x,serie_semanal,sincronizar_canais' }, CAT)
    expect([...r.desligadas].sort()).toEqual(['serie_semanal', 'sincronizar_canais'])
    expect(r.desconhecidas).toEqual(['x'])
  })
  it('maiúsculas não casam: o nome é exato e o erro de digitação fica visível em desconhecidas', () => {
    const r = tarefasDesligadas({ OBS_AGENDA_TASKS_OFF: 'LEITURA_HORARIA' }, CAT)
    expect([...r.desligadas]).toEqual([])
    expect(r.desconhecidas).toEqual(['LEITURA_HORARIA'])
  })
  it('nome que parece o de uma propriedade de objeto é só desconhecido', () => {
    const r = tarefasDesligadas({ OBS_AGENDA_TASKS_OFF: '__proto__,constructor' }, CAT)
    expect([...r.desligadas]).toEqual([])
    expect(r.desconhecidas).toEqual(['__proto__', 'constructor'])
  })
  it('tarefa que nunca desliga é ignorada na lista', () => {
    const cat = [{ nome: 'a' }, { nome: 'b', nuncaDesliga: true }]
    const r = tarefasDesligadas({ OBS_AGENDA_TASKS_OFF: 'a,b' }, cat)
    expect([...r.desligadas]).toEqual(['a'])
    expect(r.desconhecidas).toEqual([])
    expect(r.ignoradas).toEqual(['b'])
  })
  it('ignoradas: só as nuncaDesliga pedidas, sem repetir; vazia quando nenhuma', () => {
    const cat = [{ nome: 'a' }, { nome: 'b', nuncaDesliga: true }, { nome: 'c', nuncaDesliga: true }]
    expect(tarefasDesligadas({ OBS_AGENDA_TASKS_OFF: 'b,a,b,x' }, cat).ignoradas).toEqual(['b'])
    expect(tarefasDesligadas({ OBS_AGENDA_TASKS_OFF: 'c,b' }, cat).ignoradas).toEqual(['c', 'b'])
    expect(tarefasDesligadas({ OBS_AGENDA_TASKS_OFF: 'a' }, cat).ignoradas).toEqual([])
    expect(tarefasDesligadas({}, cat).ignoradas).toEqual([])
    expect(tarefasDesligadas({ OBS_AGENDA_TASKS_OFF: 'b' }, cat).desligadas.has('b')).toBe(false)
  })
})

describe('limites de tempo e definições', () => {
  it('os limites cabem na função', () => {
    expect(HORARIA_ULTIMA_ONDA_MS + HORARIA_CHAMADA_MS).toBeLessThan(HORARIA_FIM_MS)
    expect(HORARIA_FIM_MS).toBeLessThanOrEqual(LEVE_COMECA_ATE_MS)
    expect(LEVE_COMECA_ATE_MS).toBeLessThan(LEVE_FIM_MS)
    expect(LEVE_FIM_MS).toBeLessThan(BATCH_BUDGET_MS)
    expect(ARRENDAMENTO_TTL_S * 1000).toBeLessThan(LIMITE_FUNCAO_MS)
    expect(LIMITE_FUNCAO_MS).toBe(COMPETITORS_MAX_DURATION_S * 1000)
    expect(PESADA_FIM_MS).toBe(LIMITE_FUNCAO_MS - RECORD_RESERVE_MS)
    expect(BANCO_MS).toBe(5_000)
    expect(RODANDO_VENCE_MIN).toBe(10)
  })
  it('LIMITE_FUNCAO_MS confere com o maxDuration da rota', () => {
    const src = readFileSync(resolve(__dirname, '../../../src/app/api/cron/sync-youtube/route.ts'), 'utf8')
    const m = /export const maxDuration = (\d+)/.exec(src)
    expect(m).not.toBeNull()
    expect(Number(m![1]) * 1000).toBe(LIMITE_FUNCAO_MS)
  })
  it('toda definição tem começo antes do fim e fim dentro do teto do peso', () => {
    expect(DEFINICOES.length).toBe(3)
    for (const d of DEFINICOES) {
      expect(d.comecaAteMs, d.nome).toBeLessThan(d.fimAteMs)
      if (d.peso === 'pesada') expect(d.fimAteMs, d.nome).toBeLessThanOrEqual(PESADA_FIM_MS)
      else expect(d.fimAteMs, d.nome).toBeLessThanOrEqual(LEVE_FIM_MS)
    }
  })
  it('começo mais a pior chamada cabe no fim, para cada definição', () => {
    const pior = (n: string): number => n === 'sincronizar_canais' ? CHANNEL_CALL_WORST_MS : n === 'serie_semanal' ? WEEKLY_CALL_WORST_MS : HORARIA_CHAMADA_MS
    for (const d of DEFINICOES) expect(d.comecaAteMs + pior(d.nome), d.nome).toBeLessThanOrEqual(d.fimAteMs)
  })
  it('as três linhas da tabela, valor por valor', () => {
    const por = (n: string) => DEFINICOES.find(d => d.nome === n)!
    const h = por('leitura_horaria')
    expect(h).toMatchObject({ rotulo: 'leitura horária', ordem: 1, peso: 'sempre', periodo: 'hora', tetoTentativas: 3, toleranciaVigiaH: 2, naoTerminouVermelhoEm: 3, comecaAteMs: 22_000, fimAteMs: HORARIA_FIM_MS })
    expect(h.aPartirDaHoraSP).toBeUndefined()
    const s = por('sincronizar_canais')
    expect(s).toMatchObject({ rotulo: 'sincronização dos canais', ordem: 6, peso: 'pesada', periodo: 'faixa', tetoTentativas: 9, toleranciaVigiaH: 8, naoTerminouVermelhoEm: 6, comecaAteMs: BATCH_BUDGET_MS, fimAteMs: PESADA_FIM_MS })
    const w = por('serie_semanal')
    expect(w).toMatchObject({ rotulo: 'série semanal', ordem: 8, peso: 'pesada', periodo: 'dia', aPartirDaHoraSP: 12, tetoTentativas: 12, toleranciaVigiaH: 36, naoTerminouVermelhoEm: null, comecaAteMs: WEEKLY_DEADLINE_MS, fimAteMs: PESADA_FIM_MS, cedeA: ['sincronizar_canais'] })
    expect(new Set(DEFINICOES.map(d => d.nome)).size).toBe(3)
    expect(new Set(DEFINICOES.map(d => d.ordem)).size).toBe(3)
  })
  it('nenhuma definição é "nuncaDesliga" nesta ordem', () => {
    expect(DEFINICOES.some(d => d.nuncaDesliga)).toBe(false)
  })
})

describe('RULES.hourly', () => {
  it('os cinco valores (quatro do plano e o mínimo de horas lidas, pergunta 28)', () => {
    expect(RULES.hourly).toEqual({ ageDays: 14, videosMax: 25, bufferDays: 60, emptyAnswerMin: 5, minReadHours24: 20,
      shareMin: { views: 200, likes: 20, comments: 10 } })
  })
})

describe('a lista única de definições (o catálogo e o vigia leem a mesma)', () => {
  it('são dezessete, em ordem, e as do catálogo e as do vigia vêm do mesmo lugar (catalogo re-exporta o módulo leve)', () => {
    expect(TODAS_AS_DEFINICOES.map(d => d.nome)).toEqual(['leitura_horaria', 'anular_identidade', 'particoes_a_frente', 'soma_do_mapa', 'tamanho_do_banco', 'poda_acesso_ia', 'poda_leituras_watch', 'marcas_de_idade', 'playlists_semanais', 'leitura_watch', 'registro_teste_nativo', 'avisos_pendentes', 'sincronizar_canais', 'retratos_comentarios', 'serie_semanal', 'sinais_do_nicho', 'medida_d2'])
    expect(TODAS_AS_DEFINICOES.map(d => d.ordem)).toEqual([1, 2, 2.5, 3, 4, 5.2, 5.3, 5.5, 5.7, 5.9, 5.95, 5.96, 6, 7, 8, 8.5, 8.6])
    expect(DEFINICOES_COMENTARIOS.map(d => d.nome)).toEqual(['anular_identidade', 'retratos_comentarios'])
    expect(DEFINICOES.length).toBe(3)
    expect(TODAS_AS_DEFINICOES.length).toBe(DEFINICOES.length + DEFINICOES_COMENTARIOS.length + DEFINICOES_MANUTENCAO.length + 11) // + soma_do_mapa (E15 parte 2, T4a) + medida_d2 (F2b T4) + sinais_do_nicho (F2 T7) + tamanho_do_banco (A5 E10) + poda_acesso_ia (A5 E17 d2) + marcas_de_idade (A5 E4) + playlists_semanais (A5 X3) + leitura_watch (A5 S4) + poda_leituras_watch (A5 S4) + registro_teste_nativo (S7 fase 1) + avisos_pendentes (F1a-dado T12)
  })
  it('as duas da E14, valor por valor', () => {
    const por = (n: string) => TODAS_AS_DEFINICOES.find(d => d.nome === n)!
    expect(por('anular_identidade')).toMatchObject({ rotulo: 'anular identidade de autores', ordem: 2, peso: 'leve', periodo: 'dia', aPartirDaHoraSP: 3, tetoTentativas: 12, toleranciaVigiaH: 36, naoTerminouVermelhoEm: null, nuncaDesliga: true })
    expect(por('retratos_comentarios')).toMatchObject({ rotulo: 'retratos de comentários', ordem: 7, peso: 'pesada', periodo: 'dia', aPartirDaHoraSP: 13, tetoTentativas: 12, toleranciaVigiaH: 36, naoTerminouVermelhoEm: 6, cedeA: ['sincronizar_canais'] })
    expect(por('retratos_comentarios').nuncaDesliga).toBeUndefined()
  })
  it('a Tarefa do catálogo carrega a definição inteira da lista única (nada diverge entre o que roda e o que o vigia cobra)', () => {
    expect(CATALOGO.map(t => t.nome)).toEqual(TODAS_AS_DEFINICOES.map(d => d.nome))
    for (const d of TODAS_AS_DEFINICOES) {
      const t = CATALOGO.find(x => x.nome === d.nome)!
      const { fraseDe: _f, ...semFuncao } = d
      expect(t, d.nome).toMatchObject(semFuncao)
      expect(typeof t.rodar, d.nome).toBe('function')
    }
  })
  it('começo antes do fim e fim dentro do teto do peso, também para as duas da E14', () => {
    for (const d of DEFINICOES_COMENTARIOS) {
      expect(d.comecaAteMs, d.nome).toBeLessThan(d.fimAteMs)
      expect(d.fimAteMs, d.nome).toBeLessThanOrEqual(d.peso === 'pesada' ? PESADA_FIM_MS : LEVE_FIM_MS)
    }
  })
})

describe('OBS_AGENDA_TASKS_OFF e as duas tarefas da E14 (o catálogo real e a lista do vigia)', () => {
  const dois = [
    ['o catálogo real', CATALOGO.map(t => ({ nome: t.nome, nuncaDesliga: t.nuncaDesliga }))],
    ['a lista do vigia', TODAS_AS_DEFINICOES.map(d => ({ nome: d.nome, nuncaDesliga: d.nuncaDesliga }))],
  ] as const
  for (const [quem, cat] of dois) {
    it(`${quem}: anular_identidade (nuncaDesliga) é ignorada e vai em "ignoradas"; retratos_comentarios desliga`, () => {
      const r = tarefasDesligadas({ OBS_AGENDA_TASKS_OFF: 'anular_identidade,retratos_comentarios' }, cat)
      expect(r.ignoradas).toEqual(['anular_identidade'])
      expect([...r.desligadas]).toEqual(['retratos_comentarios'])
      expect(r.desconhecidas).toEqual([])
    })
    it(`${quem}: só a anulação no interruptor: nada desliga, uma nota`, () => {
      const r = tarefasDesligadas({ OBS_AGENDA_TASKS_OFF: ' anular_identidade ,anular_identidade' }, cat)
      expect(r.ignoradas).toEqual(['anular_identidade'])
      expect(r.desligadas.size).toBe(0)
    })
  }
})

describe('tamanho_do_banco (A5 E10, T9)', () => {
  it('a definição, valor por valor; motivos iguais aos da medida; dentro do teto das leves', async () => {
    const { DEFINICAO_TAMANHO_DO_BANCO: d } = await import('@/lib/youtube/agenda/definicoes')
    const { MOTIVOS_TAMANHO } = await import('@/lib/youtube/observatorio/arquivo/medir-tamanho')
    expect(d).toMatchObject({
      nome: 'tamanho_do_banco', rotulo: 'tamanho do banco', ordem: 4, peso: 'leve', periodo: 'dia', aPartirDaHoraSP: 5,
      tetoTentativas: 12, toleranciaVigiaH: 36, naoTerminouVermelhoEm: null, comecaAteMs: LEVE_COMECA_ATE_MS, fimAteMs: 85_000,
    })
    expect(d.comecaAteMs).toBeLessThan(d.fimAteMs)
    expect(d.fimAteMs).toBeLessThanOrEqual(LEVE_FIM_MS)
    expect(d.motivos).toEqual(MOTIVOS_TAMANHO)
    expect(TODAS_AS_DEFINICOES.map(x => x.nome)).toContain('tamanho_do_banco')
    expect(DEFINICOES.map(x => x.nome)).not.toContain('tamanho_do_banco')
  })
})

describe('marcas_de_idade (A5 E4, T11): a posição é por relação, nunca por índice', () => {
  it('vem depois de toda leve de ordem menor que 5,5 e antes de toda pesada', () => {
    const m = TODAS_AS_DEFINICOES.find(d => d.nome === 'marcas_de_idade')!
    const pos = (n: string): number => TODAS_AS_DEFINICOES.findIndex(d => d.nome === n)
    for (const d of TODAS_AS_DEFINICOES) {
      if (d.peso === 'leve' && d.ordem < 5.5) expect(pos(d.nome), d.nome).toBeLessThan(pos(m.nome))
      if (d.peso === 'pesada') expect(pos(d.nome), d.nome).toBeGreaterThan(pos(m.nome))
    }
    expect(m.ordem).toBe(5.5)
  })
})

describe('A10 leitura_watch no catálogo (A5 S4)', () => {
  const alvoDoCatalogo = CATALOGO.map(t => ({ nome: t.nome, ligaCom: t.ligaCom }))
  it('variável apagada: desligada; só o valor exato "on" liga', () => {
    const env: NodeJS.ProcessEnv = {}
    delete env.OBS_WATCH_READ
    expect(tarefasDesligadas(env, alvoDoCatalogo).desligadas.has('leitura_watch')).toBe(true)
    expect(tarefasDesligadas({ OBS_WATCH_READ: 'ON' }, alvoDoCatalogo).desligadas.has('leitura_watch')).toBe(true)
    expect(tarefasDesligadas({ OBS_WATCH_READ: '1' }, alvoDoCatalogo).desligadas.has('leitura_watch')).toBe(true)
    expect(tarefasDesligadas({ OBS_WATCH_READ: 'on' }, alvoDoCatalogo).desligadas.has('leitura_watch')).toBe(false)
  })
  it('a definição, valor por valor', () => {
    const d = TODAS_AS_DEFINICOES.find(x => x.nome === 'leitura_watch')!
    expect(d).toMatchObject({ rotulo: 'leitura das páginas do YouTube', ordem: 5.9, peso: 'leve', periodo: 'hora', tetoTentativas: 3, toleranciaVigiaH: 2, naoTerminouVermelhoEm: 3,
      comecaAteMs: LEVE_COMECA_ATE_MS, fimAteMs: 88_000, ligaCom: 'OBS_WATCH_READ' })
    expect(d.nuncaDesliga).toBeUndefined()
    expect(Object.keys(d.motivos).sort()).toEqual(['bloqueado', 'extensao_falhou', 'gravacao_falhou', 'layout_mudou', 'leitura_bloqueada', 'lista_falhou', 'sem_alvos', 'sobrou'])
  })
  it('fimAteMs cabe no teto das leves e a soma horária + 30 s + margem fica antes da coleta de comentários', () => {
    const d = TODAS_AS_DEFINICOES.find(x => x.nome === 'leitura_watch')!
    expect(d.fimAteMs).toBeLessThanOrEqual(LEVE_FIM_MS)
    expect(HORARIA_FIM_MS + 30_000 + 5_000).toBeLessThan(COMMENT_RULES.startsByMs)
  })
  it('o catálogo tem a tarefa depois das leves diárias e antes das pesadas, com devidaPeloDado', () => {
    const nomes = CATALOGO.map(t => t.nome)
    expect(nomes.indexOf('leitura_watch')).toBeGreaterThan(nomes.indexOf('playlists_semanais'))
    expect(nomes.indexOf('leitura_watch')).toBeLessThan(nomes.indexOf('sincronizar_canais'))
    expect(CATALOGO.find(t => t.nome === 'leitura_watch')!.devidaPeloDado?.({ linhas: null, agora: () => 0 })).toBe(true)
  })
})

describe('registro_teste_nativo no catálogo (S7 fase 1)', () => {
  const alvoDoCatalogo = CATALOGO.map(t => ({ nome: t.nome, ligaCom: t.ligaCom }))
  const d = (): (typeof TODAS_AS_DEFINICOES)[number] => TODAS_AS_DEFINICOES.find(x => x.nome === 'registro_teste_nativo')!
  it('variável apagada: desligada; só o valor exato "on" liga', () => {
    const env: NodeJS.ProcessEnv = {}
    delete env.AB_NATIVO_REGISTRO
    expect(tarefasDesligadas(env, alvoDoCatalogo).desligadas.has('registro_teste_nativo')).toBe(true)
    expect(tarefasDesligadas({ AB_NATIVO_REGISTRO: 'ON' }, alvoDoCatalogo).desligadas.has('registro_teste_nativo')).toBe(true)
    expect(tarefasDesligadas({ AB_NATIVO_REGISTRO: '1' }, alvoDoCatalogo).desligadas.has('registro_teste_nativo')).toBe(true)
    expect(tarefasDesligadas({ AB_NATIVO_REGISTRO: 'on' }, alvoDoCatalogo).desligadas.has('registro_teste_nativo')).toBe(false)
  })
  it('a definição, valor por valor', () => {
    expect(d()).toMatchObject({ rotulo: 'registro do teste do YouTube', ordem: 5.95, peso: 'leve', periodo: 'hora', tetoTentativas: 3, toleranciaVigiaH: 3, naoTerminouVermelhoEm: 3,
      comecaAteMs: 60_000, fimAteMs: 88_000, ligaCom: 'AB_NATIVO_REGISTRO' })
    expect(d().nuncaDesliga).toBeUndefined()
    expect(Object.keys(d().motivos).sort()).toEqual(['gravacao_falhou', 'lista_falhou', 'observados_falhou', 'observados_schema_ausente', 'sem_video', 'sobrou', 'video_falhou'])
  })
  it('ordem 5.9 < 5.95 < 6 e fimAteMs dentro do teto das leves', () => {
    const o = (n: string): number => TODAS_AS_DEFINICOES.find(x => x.nome === n)!.ordem
    expect(o('leitura_watch')).toBeLessThan(o('registro_teste_nativo'))
    expect(o('registro_teste_nativo')).toBeLessThan(o('sincronizar_canais'))
    expect(d().fimAteMs).toBeLessThanOrEqual(LEVE_FIM_MS)
  })
  it('a soma horária + 30 s da watch + 30 s do registrador fica antes da coleta de comentários', () => {
    expect(HORARIA_FIM_MS + 30_000 + 30_000).toBeLessThan(COMMENT_RULES.startsByMs)
  })
  it('naoTerminouVermelhoEm cabe nos disparos do período: para toda tarefa de período hora, no máximo 3 (o contador é por linha de período)', () => {
    for (const x of TODAS_AS_DEFINICOES.filter(y => y.periodo === 'hora')) {
      if (x.naoTerminouVermelhoEm !== null) expect(x.naoTerminouVermelhoEm, x.nome).toBeLessThanOrEqual(3)
    }
  })
  it('o catálogo tem a tarefa depois da leitura_watch, antes das pesadas, com devidaPeloDado sempre verdadeira', () => {
    const nomes = CATALOGO.map(t => t.nome)
    expect(nomes.indexOf('registro_teste_nativo')).toBe(nomes.indexOf('leitura_watch') + 1)
    expect(nomes.indexOf('registro_teste_nativo')).toBeLessThan(nomes.indexOf('sincronizar_canais'))
    expect(CATALOGO.find(t => t.nome === 'registro_teste_nativo')!.devidaPeloDado?.({ linhas: null, agora: () => 0 })).toBe(true)
  })
})

describe('A10 poda_leituras_watch no catálogo (A5 S4)', () => {
  const alvoDoCatalogo = CATALOGO.map(t => ({ nome: t.nome, ligaCom: t.ligaCom }))
  it('com OBS_WATCH_READ apagada, leitura_watch fica desligada e poda_leituras_watch NÃO (roda sempre, sem ligaCom)', () => {
    const env: NodeJS.ProcessEnv = {}
    delete env.OBS_WATCH_READ
    const r = tarefasDesligadas(env, alvoDoCatalogo).desligadas
    expect(r.has('leitura_watch')).toBe(true)
    expect(r.has('poda_leituras_watch')).toBe(false)
    expect(CATALOGO.find(t => t.nome === 'poda_leituras_watch')!.ligaCom).toBeUndefined()
  })
  it('a definição, valor por valor', () => {
    const d = TODAS_AS_DEFINICOES.find(x => x.nome === 'poda_leituras_watch')!
    expect(d).toMatchObject({ rotulo: 'poda das leituras da página do YouTube', ordem: 5.3, peso: 'leve', periodo: 'dia', aPartirDaHoraSP: 5, tetoTentativas: 12,
      toleranciaVigiaH: 36, naoTerminouVermelhoEm: null, comecaAteMs: LEVE_COMECA_ATE_MS, fimAteMs: 85_000 })
    expect(Object.keys(d.motivos).sort()).toEqual(['banco_falhou', 'prova_falhou', 'sobrou'])
  })
})

describe('avisos_pendentes no catálogo (F1a-dado T12)', () => {
  const alvoDoCatalogo = CATALOGO.map(t => ({ nome: t.nome, ligaCom: t.ligaCom }))
  const t = (): (typeof CATALOGO)[number] => CATALOGO.find(x => x.nome === 'avisos_pendentes')!

  it('sem ligaCom: com AB_NATIVO_REGISTRO apagada (ou em off) a tarefa continua ligada (Yannis C6)', () => {
    delete process.env.AB_NATIVO_REGISTRO
    expect(t().ligaCom).toBeUndefined()
    expect(tarefasDesligadas({}, alvoDoCatalogo).desligadas.has('avisos_pendentes')).toBe(false)
    expect(tarefasDesligadas({ AB_NATIVO_REGISTRO: 'off' }, alvoDoCatalogo).desligadas.has('avisos_pendentes')).toBe(false)
  })

  it('o desligamento operacional é OBS_AGENDA_TASKS_OFF', () => {
    expect(tarefasDesligadas({ OBS_AGENDA_TASKS_OFF: 'avisos_pendentes' }, alvoDoCatalogo).desligadas.has('avisos_pendentes')).toBe(true)
  })

  it('definição: leve, diária, a partir das 9h, no catálogo na ordem da lista única', () => {
    expect(t()).toMatchObject({ rotulo: 'avisos do teste do YouTube', peso: 'leve', periodo: 'dia', aPartirDaHoraSP: 9 })
    expect(t().fimAteMs).toBeLessThanOrEqual(LEVE_FIM_MS)
    expect(CATALOGO.map(x => x.nome)).toEqual(TODAS_AS_DEFINICOES.map(d => d.nome))
  })
})

describe('F2 sinais_do_nicho no catálogo (T7)', () => {
  const alvoDoCatalogo = CATALOGO.map(t => ({ nome: t.nome, ligaCom: t.ligaCom }))
  afterEach(() => vi.unstubAllEnvs())
  it('variável OBS_SINAIS_NICHO apagada: desligada', () => {
    vi.unstubAllEnvs()
    delete process.env.OBS_SINAIS_NICHO
    expect(tarefasDesligadas(process.env, alvoDoCatalogo).desligadas.has('sinais_do_nicho')).toBe(true)
  })
  it('"ON" e "1" desligam; só "on" liga', () => {
    expect(tarefasDesligadas({ OBS_SINAIS_NICHO: 'ON' }, alvoDoCatalogo).desligadas.has('sinais_do_nicho')).toBe(true)
    expect(tarefasDesligadas({ OBS_SINAIS_NICHO: '1' }, alvoDoCatalogo).desligadas.has('sinais_do_nicho')).toBe(true)
    expect(tarefasDesligadas({ OBS_SINAIS_NICHO: 'on' }, alvoDoCatalogo).desligadas.has('sinais_do_nicho')).toBe(false)
  })
  it('a definição, valor por valor, sem nuncaDesliga', () => {
    const d = TODAS_AS_DEFINICOES.find(x => x.nome === 'sinais_do_nicho')!
    expect(d).toMatchObject({ rotulo: 'sinais do nicho', ordem: 8.5, peso: 'pesada', periodo: 'dia', aPartirDaHoraSP: 7, cedeA: ['sincronizar_canais'],
      tetoTentativas: 12, toleranciaVigiaH: 36, naoTerminouVermelhoEm: null, comecaAteMs: 120_000, fimAteMs: PESADA_FIM_MS, ligaCom: 'OBS_SINAIS_NICHO' })
    expect(d.nuncaDesliga).toBeUndefined()
    expect(Object.keys(d.motivos)).toEqual(expect.arrayContaining(['motor_estourou', 'gravar_falhou', 'site_falhou', 'inesperado']))
    expect(CATALOGO.map(x => x.nome)).toEqual(TODAS_AS_DEFINICOES.map(x => x.nome))
  })
})

describe('soma_do_mapa no catálogo (E15 parte 2, T4a)', () => {
  it('a definição, valor por valor', () => {
    const d = TODAS_AS_DEFINICOES.find(x => x.nome === 'soma_do_mapa')!
    expect(d).toMatchObject({ rotulo: 'soma do mapa', ordem: 3, peso: 'leve', periodo: 'dia', aPartirDaHoraSP: 4, tetoTentativas: 12,
      toleranciaVigiaH: 36, naoTerminouVermelhoEm: null, comecaAteMs: 50_000, fimAteMs: 85_000 })
    expect(d.nuncaDesliga).toBeUndefined()
    expect(d.ligaCom).toBeUndefined()
    expect(Object.keys(d.motivos).sort()).toEqual(['gravacao_falhou', 'inesperado', 'lote_falhou', 'nada_somado', 'par_recusado', 'resposta_invalida', 'sobrou', 'versao_misturada', 'video_congelado'])
  })
  it('a Tarefa do catálogo não consulta o dado e cabe no teto das leves', () => {
    const t = CATALOGO.find(x => x.nome === 'soma_do_mapa')!
    expect(t.devidaPeloDado).toBeUndefined()
    expect(t.comecaAteMs).toBeLessThan(t.fimAteMs)
    expect(t.fimAteMs).toBeLessThanOrEqual(LEVE_FIM_MS)
  })
})
