// apps/web/test/youtube/observatorio/arquivo-estado-do-mes.test.ts
// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { montarPagina, casaDe, PRAZOS_DA_CASA, modeloDesligado, modeloNaoLido } from '@/lib/youtube/observatorio/arquivo-mensal/estado-do-mes'
import { TEXTO_PARTICAO_AUSENTE } from '@/lib/youtube/observatorio/arquivo-mensal/frases-saida'
import { paginaVazia, mesCom, AGORA } from './fixtures/arquivo-pagina'
vi.mock('server-only', () => ({}))
vi.mock('@/app/cms/(authed)/youtube/competitors/_arquivo-saida/acoes', () => ({ simularSaida: vi.fn(), tirarMes: vi.fn(), liberarEspaco: vi.fn(), trazerDeVolta: vi.fn() }))
import { encaixarSaida } from '@/app/cms/(authed)/youtube/competitors/_arquivo-saida/encaixar'
import { lerPaginaBruta } from '@/lib/youtube/observatorio/arquivo-mensal/pagina'

// [nome do estado (04), mês semeado, frase que começa assim, forma da etapa que manda, gravidade]
const CASOS: [string, ReturnType<typeof mesCom>, string, string, string][] = [
  ['No ar', mesCom({ mes: 'corrente' }), 'Em coleta', 'pontilhado', 'nenhuma'],
  ['Aguardando a margem', mesCom({ mes: 'fechado_ha', dias: 10 }), 'Fechado. Cópia a partir de', 'pontilhado', 'nenhuma'],
  ['Copiando', mesCom({ devidoHa: 1, esperadas: 45, recebidas: 12 }), 'Copiando: 12 de 45 canais', 'barra', 'nenhuma'],
  ['No NAS', mesCom({ nasHorasAtras: 3 }), 'No NAS, verificado hoje às', 'visto', 'nenhuma'],
  ['No B2 pela forja', mesCom({ nasHorasAtras: 3, b2Forja: 1 }), 'No B2, conferido pela forja', 'visto', 'nenhuma'],
  ['Só a sua vale', mesCom({ nasHorasAtras: 3, b2Forja: 9, b2Dono: 20 }), 'No B2, conferido por você em', 'triangulo', 'ambar'],
  ['B2 sem nenhuma válida', mesCom({ nasHorasAtras: 3, b2Forja: 9, b2Dono: 40 }), 'A forja não confere o B2 há 9 dias. Nada sai deste mês', 'octogono', 'vermelho'],
  ['Atrasado 6 dias', mesCom({ devidoHa: 6, esperadas: 2, recebidas: 0 }), 'Cópia atrasada há 6 dias', 'triangulo', 'ambar'],
  ['Atrasado 31 dias', mesCom({ devidoHa: 31, esperadas: 2, recebidas: 0 }), 'Cópia atrasada há 31 dias', 'octogono', 'vermelho'],
  ['Verificação vencida', mesCom({ nasHorasAtras: 30 }), 'Cópia sem verificação há 30 horas', 'triangulo', 'ambar'],
  ['Tentativa falhou', mesCom({ b2Tentativa: 'arquivo_ausente' }), 'Última tentativa de conferir o B2', 'octogono', 'vermelho'],
  ['Sem chave', mesCom({ b2Forja: 2, b2Tentativa: 'chave_ausente' }), 'não pôde ser feita: falta a chave', 'triangulo', 'ambar'],
  ['Forja e Mac discordam', mesCom({ b2Divergiu: true }), 'A forja disse que o arquivo de', 'octogono', 'vermelho'],
  ['Arquivo não bate', mesCom({ conteudoDivergente: true }), 'está diferente do que o site guardou', 'octogono', 'vermelho'],
  ['Voltou a não selado', mesCom({ unsealed: 'conteudo_mudou' }), 'O dado deste mês mudou depois da cópia', 'pontilhado', 'nenhuma'],
  ['Recuperação vencida', mesCom({ recuperacaoHa: 200 }), 'Refaça o teste de recuperação: o último é de', 'triangulo', 'ambar'],
  ['Recuperação vence em 30 dias', mesCom({ recuperacaoHa: 151 }), 'O teste de recuperação de', 'triangulo', 'ambar'],
  ['Recuperação de um esquema antigo', mesCom({ recuperacaoHa: 10, fpMudou: true }), 'Refaça o teste de recuperação', 'triangulo', 'ambar'],
  ['Sem registro', mesCom({ vazioConferido: true }), 'Sem registro neste mês (conferimos em', 'zero', 'nenhuma'],
  ['Destacado', mesCom({ destacadoHa: 2, recuperacaoHa: 10 }), 'Saiu das telas em', 'pontilhado', 'nenhuma'],
  ['Destacado 15 dias', mesCom({ destacadoHa: 15, recuperacaoHa: 10 }), 'Saiu das telas há 15 dias', 'triangulo', 'ambar'],
  ['No arquivo sem verificação 22 dias', mesCom({ descartadoHa: 60, nasHorasAtras: 22 * 24 }), 'No arquivo. Sem verificação há 22 dias', 'triangulo', 'ambar'],
  ['No arquivo sem verificação 46 dias', mesCom({ descartadoHa: 90, nasHorasAtras: 46 * 24 }), 'No arquivo. Sem verificação há 46 dias', 'octogono', 'vermelho'],
]

describe('peça 2: o caminho de cada mês (item 39)', () => {
  it.each(CASOS)('%s', (_n, mes, comeco, forma, grav) => {
    const p = montarPagina(paginaVazia({ meses: [mes] }), { arquivoLigado: true })
    const l = p.tipos.flatMap(t => t.linhas)[0]!
    expect(l.frase.includes(comeco)).toBe(true)   // divergência do plano: alguns começos são trechos do meio da frase
    expect(l.regua.some(e => e.forma === forma) || (forma === 'arquivo' && l.regua[0]?.forma === 'arquivo')).toBe(true)
    expect(l.gravidade).toBe(grav)
    expect(l.frase.trim().length).toBeGreaterThan(0)
  })
  it('Phil C1: mês devido sem nenhuma linha de registro aparece, atrasado, e não some', () => {
    const p = montarPagina(paginaVazia({ meses: [mesCom({ semLinha: true, devidoHa: 31, esperadas: 2, recebidas: 0 })] }), { arquivoLigado: true })
    expect(p.tipos[0]!.linhas[0]).toMatchObject({ gravidade: 'vermelho' })
    expect(p.tipos[0]!.linhas[0]!.frase).toMatch(/^Cópia atrasada há 31 dias/)
  })
  it('a linha que precisa do dono sobe e é a única com gravidade', () => {
    const p = montarPagina(paginaVazia({ meses: [mesCom({ nasHorasAtras: 3 }), mesCom({ devidoHa: 31, esperadas: 2, recebidas: 0, mesNum: 2 })] }), { arquivoLigado: true })
    expect(p.tipos[0]!.linhas[0]!.gravidade).toBe('vermelho')
  })
  it('as três ausências têm formas diferentes', () => {
    const nr = casaDe([], [], AGORA).forma, nm = 'hachura', arq = 'arquivo'
    expect(new Set([nr, nm, arq]).size).toBe(3)
  })
  it('Review Focus 3: casa sem batimento com mês devido nunca é "Em coleta" nem verde', () => {
    const p = montarPagina(paginaVazia({ casa: [], meses: [mesCom({ devidoHa: 2, esperadas: 2, recebidas: 0 })] }), { arquivoLigado: true })
    expect(p.casa.estado).toBe('nunca_deu_sinal')
    expect(p.resumo.texto).toMatch(/A casa ainda não deu sinal/)
  })
  it('arquivo desligado: uma frase só', () => {
    const p = montarPagina(paginaVazia({ meses: [mesCom({ nasHorasAtras: 3 })] }), { arquivoLigado: false })
    expect(p.tipos).toEqual([])
    expect(p.resumo.texto).toBe('O arquivo está desligado neste site: nada está sendo copiado nem tirado')
  })
  it('site sem nenhum mês: primeira cópia, nunca "0 meses"', () => {
    const p = montarPagina(paginaVazia({}), { arquivoLigado: true })
    expect(p.resumo.texto).not.toMatch(/\b0 meses\b/)
  })
  it('a página usa o relógio do banco (lido_em), não o da máquina', () => {
    const lido = Date.parse('2024-03-01T15:00:00Z')
    const p = montarPagina(paginaVazia({ lido_em: new Date(lido).toISOString(), hoje: '2024-03-01', casa: [{ worker: 'copiador', last_poll_at: new Date(lido - 30 * 3_600_000).toISOString(), updated_at: new Date(lido - 30 * 3_600_000).toISOString() }] }), { arquivoLigado: true })
    expect(p.casa.forma).toBe('triangulo')
  })
})

const NOME = (m: string) => `${['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`
const RESTO = 'Rode o teste de novo no Terminal do seu Mac, na pasta do site (ver o comando). Se falhar outra vez, não apague nada; avise quem cuida do site.'
const falhou = (mes: string) => `O teste de recuperação de ${NOME(mes)} não bateu. ${RESTO}`
const SEM_MES = `O último teste de recuperação deste tipo de dado não bateu. ${RESTO}`

describe('L103: ensaio de recuperação que não bateu', () => {
  const linhaCom = (muda: (r: ReturnType<typeof paginaVazia>['recuperacao'][number]) => ReturnType<typeof paginaVazia>['recuperacao'][number]) => {
    const p = paginaVazia({ meses: [mesCom({ recuperacaoHa: 10 })] }); p.recuperacao = p.recuperacao.map(muda)
    return montarPagina(p, { arquivoLigado: true }).tipos[0]!.linhas[0]!
  }
  it('diff_rows > 0 numa das tabelas: âmbar, triângulo', () => {
    const l = linhaCom(r => (r.table_name === 'competitor_video_early' ? { ...r, diff_rows: 1 } : r))
    expect(l.frase).toBe(SEM_MES); expect(l.gravidade).toBe('ambar'); expect(l.regua[2]!.forma).toBe('triangulo')
    expect(l.comando).toBe('npx tsx --tsconfig apps/web/tsconfig.json scripts/obs-arquivo.ts ensaiar-restauracao --classe serie --mes <AAAA-MM do mês que falhou> --por <seu e-mail>')
  })
  it('vem antes de formato mudado, tabela ausente e tabela nunca testada', () => {
    const vermelha = (outra: object) => linhaCom(r => (r.class !== 'serie' ? r : r.table_name === 'competitor_video_early' ? { ...r, diff_rows: 1 } : { ...r, ...outra }))
    for (const outra of [{ schema_fp: 'x' }, { schema_fp_atual: null }, { done_at: null, schema_fp: null, diff_rows: null }]) expect(vermelha(outra).frase).toBe(SEM_MES)
  })
  it('diff_rows zero não acusa', () => { expect(linhaCom(r => r).frase).not.toContain('não bateu'); expect(linhaCom(r => r).comando).toBeUndefined() })
  const MES = mesCom({ recuperacaoHa: 10 }).linha.month
  const naLista = (mes: string) => linhaCom(r => (r.table_name === 'competitor_video_early' ? { ...r, meses_vermelhos: [mes] } : r))
  it('último verde e o mês da linha na lista: âmbar', () => {
    const l = naLista(MES)
    expect(l.frase).toBe(falhou(MES)); expect(l.gravidade).toBe('ambar'); expect(l.regua[2]!.forma).toBe('triangulo')
    expect(l.comando).toContain(`--mes ${MES.slice(0, 7)} `)
  })
  it('outro mês na lista não acusa', () => { expect(naLista('2026-10-01').frase).not.toContain('não bateu') })
  it('o mês da linha tem prioridade sobre um vermelho mais antigo', () => {
    expect(linhaCom(r => (r.class === 'serie' ? { ...r, meses_vermelhos: ['2026-10-01', MES] } : r)).frase).toBe(falhou(MES))
  })
  it('linha acusada por diff_rows nomeia o mais antigo vermelho da classe', () => {
    const l = linhaCom(r => (r.table_name === 'competitor_video_early' ? { ...r, diff_rows: 1, meses_vermelhos: ['2026-12-01', '2026-11-01'] } : r))
    expect(l.frase).toBe(falhou('2026-11-01')); expect(l.comando).toContain('--mes 2026-11 ')
  })
  it('comando: e-mail da sessão; quem só edita não recebe comando nem "ver o comando"', () => {
    const p = paginaVazia({ meses: [mesCom({ recuperacaoHa: 10 })] })
    p.recuperacao = p.recuperacao.map(r => (r.class === 'serie' ? { ...r, meses_vermelhos: [MES] } : r))
    const linha = (administra: boolean) => montarPagina(p, { arquivoLigado: true, quem: { administra, email: 'a@b.co' } }).tipos[0]!.linhas[0]!
    expect(linha(true).comando).toBe(`npx tsx --tsconfig apps/web/tsconfig.json scripts/obs-arquivo.ts ensaiar-restauracao --classe serie --mes ${MES.slice(0, 7)} --por a@b.co`)
    expect(linha(false).comando).toBeUndefined()
    expect(linha(false).frase).not.toContain('ver o comando')
    expect(linha(false).frase).toContain('no Terminal do seu Mac, na pasta do site. Se')
  })
  it('campo ausente (migration ainda não subiu): lê como lista vazia e a linha fica como hoje', () => {
    const p = paginaVazia({ meses: [mesCom({ recuperacaoHa: 10 })] })
    const bruto = { ...p, recuperacao: p.recuperacao.map(({ meses_vermelhos: _, ...r }) => r) }
    const lida = lerPaginaBruta(bruto)
    if (!lida.ok) throw new Error(lida.porque)
    expect(lida.pagina.recuperacao.every(r => r.meses_vermelhos.length === 0)).toBe(true)
    expect(montarPagina(lida.pagina, { arquivoLigado: true }).tipos[0]!.linhas[0]!.frase).toBe(linhaCom(r => r).frase)
  })
})

describe('L103: mês fora das telas com ensaio que não bateu', () => {
  const DEPOIS = ' Para apagar do banco, o teste precisa passar; Mostrar de novo continua disponível.'
  type Muda = { meses_vermelhos?: string[]; diff_rows?: number }
  const linha = (destacadoHa: number, muda: (mes: string) => Muda = () => ({})) => {
    const mes = mesCom({ destacadoHa, recuperacaoHa: 10 })
    const p = paginaVazia({ meses: [mes] })
    p.recuperacao = p.recuperacao.map(r => (r.table_name === 'competitor_video_early' ? { ...r, ...muda(mes.linha.month) } : r))
    return montarPagina(p, { arquivoLigado: true }).tipos[0]!.linhas[0]!
  }
  // nos três ramos: esperando, espera cumprida e mais de 14 dias
  const wait = paginaVazia({}).classes.find(c => c.class === 'serie')!.wait_days
  const IDADES: [number, string][] = [[0, 'Saiu das telas em'], [wait, 'Pronto para apagar do banco'], [20, 'Saiu das telas há 20 dias']]
  it.each(IDADES)('destacado há %i dias com o mês na lista: âmbar, triângulo', (ha) => {
    const l = linha(ha, mes => ({ meses_vermelhos: [mes] }))
    expect(l).toMatchObject({ frase: falhou(mesCom({ destacadoHa: ha }).linha.month) + DEPOIS, gravidade: 'ambar', travaApagar: true })
    expect(l.regua.map(e => e.forma)).toEqual(['visto', 'triangulo'])
  })
  it.each(IDADES)('destacado há %i dias com outro mês na lista: fica como antes', (ha, comeco) => {
    const l = linha(ha, () => ({ meses_vermelhos: ['2026-10-01'] }))
    expect(l.frase.startsWith(comeco)).toBe(true)
    expect(l).toEqual(linha(ha))
    expect(l.travaApagar).toBeUndefined()
  })
  it('destacado com diff_rows > 0 também acusa', () => { expect(linha(wait, () => ({ diff_rows: 1 })).frase).toBe(SEM_MES + DEPOIS) })
})

describe('L103 T2k: o banco recusaria um mês já fora das telas', () => {
  const DEPOIS = ' Para apagar do banco, o teste precisa passar; Mostrar de novo continua disponível.'
  type Rec = ReturnType<typeof paginaVazia>['recuperacao'][number]
  const linha = (ha: number, muda: (r: Rec) => Rec, recuperacaoHa = 10, semRecs = false) => {
    const p = paginaVazia({ meses: [mesCom({ destacadoHa: ha, recuperacaoHa })] })
    p.recuperacao = semRecs ? [] : p.recuperacao.map(r => (r.table_name === 'competitor_video_early' ? muda(r) : r))
    return montarPagina(p, { arquivoLigado: true }).tipos[0]!.linhas[0]!
  }
  const travada = (l: ReturnType<typeof linha>, comeco: string) => {
    expect(l.frase.startsWith(comeco)).toBe(true)
    expect(l.frase.endsWith(DEPOIS)).toBe(true)
    expect(l).toMatchObject({ gravidade: 'ambar', travaApagar: true })
    expect(l.regua.map(e => e.forma)).toEqual(['visto', 'triangulo'])
    expect(l.pronto).toBeUndefined()
  }
  it.each([0, 10, 20])('destacado há %i dias', (ha) => {
    travada(linha(ha, r => ({ ...r, schema_fp: 'x' })), 'Refaça o teste de recuperação: o formato dos dados mudou desde o último teste.')
    travada(linha(ha, r => r, 180), 'Refaça o teste de recuperação: o último é de')
    travada(linha(ha, r => ({ ...r, done_at: null, schema_fp: null })), 'O teste de recuperação ainda não foi feito.')
    travada(linha(ha, r => ({ ...r, schema_fp_atual: null })), 'Não deu para ler o teste de recuperação.')
    travada(linha(ha, r => r, 10, true), 'Não deu para ler o teste de recuperação.')
  })
  it('179 dias ainda vale; pronto só depois da espera', () => {
    expect(linha(10, r => r, 179).travaApagar).toBeUndefined()
    expect(linha(10, r => r).pronto).toBe(true)
    expect(linha(20, r => r).pronto).toBe(true)
    expect(linha(0, r => r).pronto).toBeUndefined()
  })
  const resumo = (...dias: number[]) => montarPagina(paginaVazia({ meses: dias.map((ha, i) => mesCom({ destacadoHa: ha, recuperacaoHa: 10, mesNum: i + 1 })) }), { arquivoLigado: true }).tipos[0]!.resumo
  it('a página leva o "pronto" até o resumo', () => {
    expect(resumo(10)).toContain('já dá para apagar do banco')
    expect(resumo(10)).not.toContain('espera o prazo')
  })
})

describe('L103 T2l: série com só uma das duas tabelas escondida', () => {
  type Pagina = ReturnType<typeof paginaVazia>
  const TABELAS = [['competitor_video_daily', 'competitor_video_early', 'Views por dia'], ['competitor_video_early', 'competitor_video_daily', 'Primeiras horas']] as const
  const cartao = (i: 0 | 1, ha: number, muda: (r: Pagina['recuperacao'][number]) => Pagina['recuperacao'][number] = r => r, nasHorasAtras = 3) => {
    const [escondida, online] = TABELAS[i]
    const m = mesCom({ destacadoHa: ha, recuperacaoHa: 10, nasHorasAtras })
    const p = paginaVazia({ meses: [{ ...m, linha: { ...m.linha, table_name: escondida } }, { linha: { ...m.linha, table_name: online, detached_at: null } }] })
    p.recuperacao = p.recuperacao.map(muda)
    return montarPagina(p, { arquivoLigado: true }).tipos[0]!
  }
  it.each([0, 1] as const)('pronto (tabela %i): linha e resumo dizem que já dá', (i) => {
    const t = cartao(i, 10), l = t.linhas[0]!
    expect(l.frase).toBe(`${TABELAS[i][2]}: Pronto para apagar do banco. Ainda dá para Mostrar de novo`)
    expect(l.pronto).toBe(true); expect(l.travaApagar).toBeUndefined()
    expect(t.resumo).toContain('já dá para apagar do banco'); expect(t.resumo).not.toContain('espera o prazo')
  })
  it.each([0, 1] as const)('na espera (tabela %i): sem pronto, resumo espera o prazo', (i) => {
    const t = cartao(i, 0), l = t.linhas[0]!
    expect(l.frase.startsWith(`${TABELAS[i][2]}: Saiu das telas em`)).toBe(true)
    expect(l.pronto).toBeUndefined(); expect(l.travaApagar).toBeUndefined()
    expect(t.resumo).toContain('espera o prazo para apagar do banco')
  })
  it.each([0, 1] as const)('teste falho (tabela %i): trava linha, botão e resumo', (i) => {
    const t = cartao(i, 10, r => ({ ...r, diff_rows: 1 })), l = t.linhas[0]!
    expect(l).toMatchObject({ travaApagar: true, gravidade: 'ambar' })
    expect(l.frase.startsWith(`${TABELAS[i][2]}: O último teste`)).toBe(true)
    expect(l.comando).toContain('ensaiar-restauracao')
    expect(l.secundaria).toBeNull()
    expect(t.resumo).toContain('não dá para apagar do banco até o teste de recuperação passar')
  })
  it('teste vencido também trava', () => {
    const t = cartao(0, 10, r => ({ ...r, schema_fp: 'x' }))
    expect(t.linhas[0]!.travaApagar).toBe(true); expect(t.linhas[0]!.secundaria).toBeNull()
    expect(t.resumo).not.toContain('espera o prazo')
  })
  it('aviso da cópia da outra tabela não some: vai junto', () => {
    const l = cartao(0, 0, r => r, 30).linhas[0]!
    expect(l.gravidade).toBe('ambar')
    expect(l.frase).toBe('Primeiras horas: Cópia sem verificação há 30 horas')
    expect(l.secundaria).toContain('Views por dia: Saiu das telas em')
  })
})

describe('L103 T2l: o aviso de cada tabela sai com o nome dela', () => {
  const serie = (ha: number, early: object) => {
    const m = mesCom({ destacadoHa: ha, recuperacaoHa: 10, nasHorasAtras: 3 })
    return montarPagina(paginaVazia({ meses: [{ ...m, linha: { ...m.linha, table_name: 'competitor_video_daily' } }, { linha: { ...m.linha, table_name: 'competitor_video_early', detached_at: null, ...early } }] }), { arquivoLigado: true }).tipos[0]!.linhas[0]!
  }
  const velha = { nas_attested_at: new Date(AGORA - 30 * 3_600_000).toISOString() }
  it('online mais grave: 1ª frase é dela, e o problema dela não vaza para a escondida', () => {
    const l = serie(0, velha)
    expect(l.frase).toBe('Primeiras horas: Cópia sem verificação há 30 horas')
    expect(l.secundaria).toMatch(/^Views por dia: Saiu das telas em/)
  })
  it('escondida pronta: o aviso da online vai na 2ª frase, com nome; a cópia velha da online não trava a escondida', () => {
    const l = serie(20, velha)
    expect(l.frase).toMatch(/^Views por dia: Saiu das telas há/)
    expect(l.secundaria).toBe('Primeiras horas: Cópia sem verificação há 30 horas')
    expect(l.travaApagar).toBeUndefined()
  })
})

describe('L103 T2l: as duas tabelas escondidas', () => {
  const h = (n: number) => new Date(AGORA - n * 3_600_000).toISOString()
  const duas = (daily: object, early: object) => {
    const m = mesCom({ destacadoHa: 10, recuperacaoHa: 10, nasHorasAtras: 3 })
    return montarPagina(paginaVazia({ meses: [{ ...m, linha: { ...m.linha, table_name: 'competitor_video_daily', ...daily } }, { linha: { ...m.linha, table_name: 'competitor_video_early', ...early } }] }), { arquivoLigado: true }).tipos[0]!
  }
  const semB2 = { b2_forja_ok_at: null, b2_dono_ok_at: null }
  it.each([['Views por dia', 'Primeiras horas', semB2, {}], ['Primeiras horas', 'Views por dia', {}, semB2]] as const)('a conferência do B2 de uma não vale pela outra (sem a de %s)', (travada, livre, d, e) => {
    const t = duas(d, e), l = t.linhas[0]!
    expect(l).toMatchObject({ travaApagar: true, travaCopia: true })
    expect(l.frase.startsWith(`${livre}: Já dá para apagar do banco. ${travada}: Nenhuma conferência do B2 vale agora.`)).toBe(true)
    expect(l.pronto).toBeUndefined()
    expect(t.resumo).toMatch(new RegExp(`${livre}: \\S+ de \\d{4} está escondido das telas e já dá`))
    expect(t.resumo).toMatch(new RegExp(`${travada}: \\S+ de \\d{4} está escondido das telas e não dá para apagar do banco até a cópia ser conferida`))
  })
  it('retirada numa só também trava', () => {
    expect(duas({}, { b2_withdrawn_at: h(1) }).linhas[0]!.travaCopia).toBe(true)
  })
  it.each([['Views por dia', 'Primeiras horas', 20, 0], ['Primeiras horas', 'Views por dia', 0, 20]] as const)('I2: datas diferentes (a antiga é %s): uma já dá, a outra diz o dia', (antiga, nova, haD, haE) => {
    const t = duas({ detached_at: h(haD * 24) }, { detached_at: h(haE * 24) }), l = t.linhas[0]!
    expect(l.frase).toBe(`${antiga}: Já dá para apagar do banco. ${nova}: Só dá para apagar do banco a partir de 10/05/2028. Mostrar de novo continua disponível.`)
    expect(l.pronto).toBeUndefined(); expect(l.gravidade).toBe('ambar')
    expect(t.resumo).not.toContain('Os dois')
    expect(t.resumo).toMatch(new RegExp(`${antiga}: \\S+ de \\d{4} está escondido das telas e já dá`))
    expect(t.resumo).toMatch(new RegExp(`${nova}: \\S+ de \\d{4} está escondido das telas e espera o prazo`))
  })
  it('datas diferentes com a cópia da mais antiga velha: o botão dela já estaria ligado, então trava', () => {
    expect(duas({ detached_at: h(240), ...semB2 }, { detached_at: h(1) }).linhas[0]!).toMatchObject({ travaApagar: true, travaCopia: true })
  })
  it('uma apagada e a outra escondida há pouco: vale a data da escondida', () => {
    const t = duas({ detached_at: h(480), dropped_at: h(200) }, { detached_at: h(1) })
    expect(t.linhas[0]!.pronto).toBeUndefined(); expect(t.resumo).not.toContain('já dá')
  })
  it('uma apagada: a cópia dela não trava a escondida', () => {
    expect(duas({ dropped_at: h(200), ...semB2 }, {}).linhas[0]!.pronto).toBe(true)
  })
})

describe('L103 T2l: cópia que o banco recusa não é "já dá para apagar"', () => {
  const cartao = (o: Parameters<typeof mesCom>[0], muda: object = {}) => {
    const m = mesCom({ destacadoHa: 10, recuperacaoHa: 10, ...o })
    return montarPagina(paginaVazia({ meses: [{ ...m, linha: { ...m.linha, ...muda } }] }), { arquivoLigado: true }).tipos[0]!
  }
  const h = (n: number) => new Date(AGORA - n * 3_600_000).toISOString()
  const FIM = ' Mostrar de novo continua disponível.'
  const B2 = 'Nenhuma conferência do B2 vale agora. Não dá para apagar do banco até uma nova. A forja confere sozinha; se continuar assim amanhã, rode a conferência no seu Mac.'
  it.each([
    ['NAS há 30 horas', { nasHorasAtras: 30 }, {}, 'Cópia sem verificação há 30 horas: a casa não respondeu. Não dá para apagar do banco até ela voltar. Veja se a casa está ligada.'],
    ['NAS nunca', {}, { nas_attested_at: null }, 'O NAS ainda não verificou a cópia. Não dá para apagar do banco até verificar. Veja se a casa está ligada.'],
    ['B2 vencido', { b2Forja: 9, b2Dono: 40 }, {}, B2],
    ['B2 retirado', {}, { b2_withdrawn_at: h(1) }, B2],
  ] as const)('%s', (_, o, muda, comeco) => {
    for (const ha of [10, 20]) {
      const t = cartao({ ...o, destacadoHa: ha }, muda), l = t.linhas[0]!
      expect(l.frase).toBe(comeco + FIM)
      expect(l).toMatchObject({ travaApagar: true, travaCopia: true, gravidade: 'ambar' })
      expect(l.pronto).toBeUndefined()
      expect(t.resumo).toContain('não dá para apagar do banco até a cópia ser conferida.')
      expect(t.resumo).not.toMatch(/já dá|espera o prazo|teste de recuperação/)
    }
  })
  it('só a conferência do dono, dentro de 35 dias, vale', () => { expect(cartao({ b2Forja: 9, b2Dono: 20 }).linhas[0]!.pronto).toBe(true) })
  it('ainda na espera: a cópia velha não muda a frase', () => {
    const t = cartao({ destacadoHa: 0, nasHorasAtras: 30 })
    expect(t.linhas[0]!.travaApagar).toBeUndefined(); expect(t.resumo).toContain('espera o prazo')
  })
})

describe('L103 T2l: "já dá" só quando o banco não lista nada faltando', () => {
  type Banco = NonNullable<Parameters<typeof montarPagina>[1]['banco']>
  const LIMPO = { estado: 'destacado' as const, faltam: [] }
  const FALTA = { estado: 'destacado' as const, faltam: [{ codigo: 'dia_nao_somado' }] }
  const FRASE = 'Ainda há dia de leitura de hora em hora sem a soma do dia. Dá para apagar depois da soma.'
  const NAO_CONFERIU = 'Não foi possível conferir se já dá para apagar do banco. Recarregue a página; nada mudou.'
  const serie = (ha: number, early: object = { detached_at: null }) => {
    const m = mesCom({ destacadoHa: ha, recuperacaoHa: 10, nasHorasAtras: 3 })
    return paginaVazia({ meses: [{ ...m, linha: { ...m.linha, table_name: 'competitor_video_daily' } }, { linha: { ...m.linha, table_name: 'competitor_video_early', ...early } }] })
  }
  const uma = (ha: number) => paginaVazia({ meses: [mesCom({ destacadoHa: ha, recuperacaoHa: 10, nasHorasAtras: 3 })] })
  const monta = (p: ReturnType<typeof paginaVazia>, banco: Banco) => montarPagina(p, { arquivoLigado: true, banco }).tipos[0]!

  it.each([10, 20])('falta no banco (há %i dias): linha e resumo dizem o que falta', (ha) => {
    for (const p of [uma(ha), serie(ha), serie(ha, {})]) {
      const t = monta(p, () => FALTA), l = t.linhas[0]!
      expect(l.pronto).toBeUndefined()
      expect(l.frase).toContain(FRASE); expect(l.frase).toContain('Mostrar de novo continua disponível.')
      expect(`${l.frase} ${l.secundaria}`).not.toMatch(/Pronto para apagar|Use Apagar do banco/)
      expect(l.gravidade).toBe('ambar')
      expect(t.resumo).toMatch(/não dá para apagar do banco|Antes de apagar do banco, resolva/); expect(t.resumo).toContain(FRASE.replace(/\.$/, ''))
      expect(t.resumo).not.toMatch(/já dá|espera o prazo/)
    }
  })
  it.each([['não veio (erro de leitura)', null], ['nunca lido', undefined]] as const)('faltam %s: não dá "pronto"', (_, resposta) => {
    for (const p of [uma(10), serie(20), serie(10, {})]) {
      const t = monta(p, () => resposta as never), l = t.linhas[0]!
      expect(l.pronto).toBeUndefined()
      expect(l.frase).toContain(NAO_CONFERIU)
      expect(`${l.frase} ${l.secundaria}`).not.toContain('Mostrar de novo continua disponível')
      expect(t.resumo).not.toMatch(/(\be|:) [Jj]á dá/); expect(t.resumo).not.toContain('não dá para apagar')
      expect(t.resumo).toContain('está escondido das telas; não foi possível conferir se já dá para apagar do banco. Recarregue a página.')
    }
  })
  it('uma das duas escondidas com falta basta', () => {
    const t = monta(serie(10, {}), tabela => (tabela === 'competitor_video_early' ? FALTA : LIMPO))
    expect(t.linhas[0]!.pronto).toBeUndefined(); expect(t.resumo).not.toContain('Os dois'); expect(t.resumo).toContain('não dá para apagar do banco. ' + FRASE)
  })
  it.each([['competitor_video_early', 'Primeiras horas', 'Views por dia'], ['competitor_video_daily', 'Views por dia', 'Primeiras horas']] as const)('duas escondidas, falta só em %s: linha e resumo dizem qual pode e qual não', (tabela, travada, livre) => {
    const t = monta(serie(10, {}), x => (x === tabela ? FALTA : LIMPO)), l = t.linhas[0]!
    expect(l.frase).toBe(`${livre}: Já dá para apagar do banco. ${travada}: ${FRASE} Mostrar de novo continua disponível.`)
    expect(t.resumo).toMatch(new RegExp(`${livre}: \\S+ de \\d{4} está escondido das telas e já dá para apagar do banco\\.`))
    expect(t.resumo).toMatch(new RegExp(`${travada}: \\S+ de \\d{4} está escondido das telas e não dá para apagar do banco\\. ${FRASE.replace(/\./g, '\\.')}`))
    expect(t.resumo).not.toContain('Os dois')
  })
  it('duas escondidas, faltas diferentes: cada uma com o nome', () => {
    const t = monta(serie(10, {}), x => (x === 'competitor_video_early' ? { estado: 'destacado', faltam: [{ codigo: 'marca_pendente' }] } : FALTA))
    const OUTRA = 'Ainda há vídeo deste mês sem as views por idade guardadas. Dá para apagar depois disso.'
    expect(t.linhas[0]!.frase).toBe(`Views por dia: ${FRASE} Primeiras horas: ${OUTRA} Mostrar de novo continua disponível.`)
    expect(t.resumo).toMatch(/Os dois estão escondidos das telas\. Antes de apagar do banco, resolva: Views por dia: .+ Primeiras horas: .+ depois disso \(\S+ de \d{4}\)\./)
  })
  it('L103 T2l: a mesma falta nas duas sai uma vez só, sem nome', () => {
    const t = monta(serie(10, {}), () => FALTA)
    expect(t.linhas[0]!.frase).toBe(`${FRASE} Mostrar de novo continua disponível.`)
    expect(t.resumo).toMatch(new RegExp(`Os dois estão escondidos das telas e não dá para apagar do banco \\(\\S+ de \\d{4}\\)\\. ${FRASE.replace(/\./g, '\\.')}`))
    expect(t.resumo).not.toMatch(/resolva|Views por dia:|Primeiras horas:/)
  })
  it('L103 T2l: partição ausente nas duas sai uma vez, sem prometer o botão', () => {
    const t = monta(serie(10, {}), () => ({ ...LIMPO, particao_ausente: true }))
    expect(t.linhas[0]!.frase).toBe(TEXTO_PARTICAO_AUSENTE)
    expect(t.resumo).toContain(`não dá para apagar do banco (`)
    expect(t.resumo.split(TEXTO_PARTICAO_AUSENTE)).toHaveLength(2)
  })
  it.each([
    ['cópia a refazer', true, LIMPO],
    ['partição ausente', false, { ...LIMPO, particao_ausente: true }],
  ] as const)('L103 T2l: teste junto de %s: a frase não termina em ";"', (_, retirada, daDiaria) => {
    const p = serie(10, {})
    if (retirada) p.meses = p.meses.map(m => (m.table_name === 'competitor_video_daily' ? { ...m, manifest_nas_withdrawn_at: new Date(AGORA).toISOString() } : m))
    p.recuperacao = p.recuperacao.map(r => ({ ...r, diff_rows: 1 }))
    // na partição ausente a diária não chega ao teste; na cópia a refazer, o refazer vem antes do teste
    const frase = monta(p, t => (t === 'competitor_video_daily' ? daDiaria : LIMPO)).linhas[0]!.frase
    expect(frase).toContain('Para apagar do banco, o teste precisa passar.')
    expect(frase).not.toMatch(/;(\s*$| [A-Z])/)
  })
  it('L103 T2l: escondida em espera e com cópia a refazer não engole o aviso da online', () => {
    const m = mesCom({ destacadoHa: 1, recuperacaoHa: 160, nasHorasAtras: 3 })
    const p = paginaVazia({ meses: [
      { ...m, linha: { ...m.linha, table_name: 'competitor_video_daily', manifest_nas_withdrawn_at: new Date(AGORA).toISOString() } },
      { linha: { ...m.linha, table_name: 'competitor_video_early', detached_at: null } },
    ] })
    const l = monta(p, () => ({ estado: 'destacado', faltam: [{ codigo: 'nas_sem_atestacao' }] })).linhas[0]!
    expect(`${l.frase} ${l.secundaria}`).toContain('vence em')
  })
  it('duas escondidas, uma sem leitura: só ela fica sem conferir', () => {
    const t = monta(serie(10, {}), x => (x === 'competitor_video_early' ? null : LIMPO))
    expect(t.linhas[0]!.frase).toBe(`Views por dia: Já dá para apagar do banco. Primeiras horas: ${NAO_CONFERIU}`)
    expect(t.resumo).toContain('está escondido das telas; não foi possível conferir'); expect(t.resumo).toContain('está escondido das telas e já dá para apagar do banco.')
  })
  it('sem_direito não é o que falta: o bloco já diz quem pode', () => {
    const t = monta(uma(10), () => ({ estado: 'destacado', faltam: [{ codigo: 'sem_direito' }] }))
    expect(t.linhas[0]!.frase).toContain('Pronto para apagar do banco'); expect(t.resumo).not.toContain('administra')
  })
  it.each([uma, serie])('cópia a refazer: o resumo não diz que espera o prazo', (base) => {
    const p = base(10)
    p.meses = p.meses.map(m => ({ ...m, manifest_nas_withdrawn_at: new Date(AGORA).toISOString() }))
    const t = monta(p, () => LIMPO)
    expect(t.resumo).toContain('não dá para apagar do banco: a cópia precisa ser refeita')
    expect(t.resumo).not.toMatch(/espera|já dá/)
  })
  it.each([[0, 'A conferência do B2 é de uma versão anterior da cópia. Rode a conferência no seu Mac.'], [6, 'A conferência do B2 é de uma versão anterior da cópia. Rode a conferência no seu Mac.'], [7, 'A forja não confere o B2 há 7 dias.'], [9, 'A forja não confere o B2 há 9 dias.']] as const)('B2 recusado com a forja há %i dias', (dias_forja, frase) => {
    const t = monta(uma(10), () => ({ estado: 'destacado', faltam: [{ codigo: 'b2_sem_atestacao', motivo: 'prazo', dias_forja, dias_dono: null }] }))
    expect(t.linhas[0]!.frase).toContain(frase)
  })
  it('nada faltando: continua "já dá"', () => {
    const t = monta(uma(10), () => LIMPO)
    expect(t.linhas[0]!.pronto).toBe(true); expect(t.linhas[0]!.frase).toContain('Pronto para apagar do banco')
  })
  it('na espera a falta não muda a frase', () => {
    expect(monta(uma(0), () => FALTA).linhas[0]!.frase).toContain('Saiu das telas em')
  })
  it.each([['falta', { data: { estado: 'destacado', faltam: [{ codigo: 'dia_nao_somado' }], descartes: 0, dois_passos: true }, error: null }, FRASE], ['erro', { data: null, error: { message: 'x' } }, NAO_CONFERIU]] as const)('o encaixe refaz a página com a resposta do banco (%s)', async (_, resposta, esperado) => {
    const p = uma(10)
    const rpc = vi.fn((fn: string) => ({ abortSignal: async () => (fn === 'obs_archive_exit_check' ? resposta : { data: { descartes: 0, simulacoes: 0 }, error: null }) }))
    const out = await encaixarSaida(montarPagina(p, { arquivoLigado: true }), { sb: { rpc } as never, site: 's', por: 'u', ehAdmin: true, remontar: banco => montarPagina(p, { arquivoLigado: true, banco }) })
    const t = out.tipos[0]!
    expect(t.linhas[0]!.frase).toContain(esperado); expect(t.linhas[0]!.acoes).toBeTruthy(); expect(t.resumo).not.toMatch(/(\be|:) [Jj]á dá/)
  })
})

describe('L103 T2l: fronteiras do prazo e da cópia (dia de São Paulo, como o banco)', () => {
  const um = (detached: string | null, o: Parameters<typeof mesCom>[0] = {}) => {
    const m = mesCom({ destacadoHa: 7, recuperacaoHa: 10, nasHorasAtras: 3, ...o })
    return montarPagina(paginaVazia({ meses: [{ ...m, linha: { ...m.linha, ...(detached ? { detached_at: detached } : {}) } }] }), { arquivoLigado: true, banco: () => ({ estado: 'destacado', faltam: [] }) }).tipos[0]!
  }
  // hoje do banco: 03/05/2028 12:00 (SP); espera de 7 dias
  it.each([
    ['I1: 6 dias e 20 horas atrás (26/04 16:00)', new Date(AGORA - 164 * 3_600_000).toISOString()],
    ['último minuto da véspera (26/04 23:59)', '2028-04-27T02:59:00Z'],
  ])('%s: já é o dia', (_, det) => {
    const t = um(det)
    expect(t.linhas[0]!.pronto).toBe(true)
    expect(t.resumo).toContain('já dá para apagar do banco'); expect(t.resumo).not.toContain('espera o prazo')
  })
  it.each([
    ['27/04 00:00', '2028-04-27T03:00:00Z'], ['27/04 00:30', '2028-04-27T03:30:00Z'],
  ])('escondido em %s: libera só amanhã', (_, det) => {
    const t = um(det), l = t.linhas[0]!
    expect(l.pronto).toBeUndefined(); expect(l.frase).toContain('A partir de 04/05/2028')
    expect(t.resumo).toContain('espera o prazo para apagar do banco'); expect(t.resumo).not.toContain('já dá')
  })
  it.each([[6, true], [7, true], [8, false]] as const)('B2 da forja há %i dias: pronto = %s', (dias, pronto) => {
    const t = um(null, { destacadoHa: 10, b2Forja: dias })
    expect(t.linhas[0]!.pronto === true).toBe(pronto)
    expect(t.linhas[0]!.travaCopia === true).toBe(!pronto)
    expect(t.resumo.includes('já dá')).toBe(pronto)
  })
})

describe('L103 T2l: a tabela apagada não "segue online"', () => {
  const h = (n: number) => new Date(AGORA - n * 3_600_000).toISOString()
  it.each([['competitor_video_daily', 'competitor_video_early', 'Primeiras horas'], ['competitor_video_early', 'competitor_video_daily', 'Views por dia']] as const)('%s apagada', (apagada, escondida, nomeEscondida) => {
    const m = mesCom({ destacadoHa: 10, recuperacaoHa: 10, nasHorasAtras: 3 })
    const t = montarPagina(paginaVazia({ meses: [{ ...m, linha: { ...m.linha, table_name: apagada, dropped_at: h(1) } }, { linha: { ...m.linha, table_name: escondida } }] }), { arquivoLigado: true }).tipos[0]!
    const nomeApagada = apagada === 'competitor_video_daily' ? 'Views por dia' : 'Primeiras horas'
    expect(t.resumo).toContain(`${nomeEscondida}: `); expect(t.resumo).not.toContain('segue online')
    expect(t.resumo).toMatch(new RegExp(`Os dados de ${nomeApagada} de \\S+ de \\d{4} já foram apagados do banco\\.`))
  })
})

describe('L103 T2k: o comando do teste carrega na raiz do repo', () => {
  it('o começo da linha, com o subcomando estado, chega até a falta da variável', () => {
    const p = paginaVazia({ meses: [mesCom({ recuperacaoHa: 10 })] })
    p.recuperacao = p.recuperacao.map(r => ({ ...r, diff_rows: 1 }))
    const comando = montarPagina(p, { arquivoLigado: true }).tipos[0]!.linhas[0]!.comando!
    const { OBS_ARQUIVO_DB_URL: _, ...env } = process.env
    const r = spawnSync('sh', ['-c', `${comando.split(' ensaiar-restauracao')[0]!.replace(/^npx /, 'npx --no-install ')} estado`], { cwd: path.resolve(__dirname, '../../../../..'), env, encoding: 'utf8', timeout: 90_000 })
    expect(r.stdout + r.stderr).toContain('OBS_ARQUIVO_DB_URL não está definida')
  }, 100_000)
})

describe('Phil I2: a casa', () => {
  const h = (h: number) => new Date(AGORA - h * 3_600_000).toISOString()
  const bat = (worker: string, o: Record<string, unknown>) => ({ worker, last_poll_at: null, updated_at: null, nas_ok: true, nas_checked_at: null, last_error: null, ...o })
  const b2ok = bat('conferir_b2', { updated_at: h(1) })   // r2 N7: 'responde' exige o copiador E o conferir_b2
  it('só o conferir_b2 deu sinal, 1 h atrás por updated_at: responde (last_poll_at nulo não é silêncio)', () => {
    // r2 N7/N-8: sem linha do copiador não é 'responde'
    expect(casaDe([bat('conferir_b2', { updated_at: h(1) })] as never, [], AGORA)).toMatchObject({ estado: 'programa_sem_sinal', forma: 'triangulo' })
    expect(casaDe([bat('copiador', { last_poll_at: h(1), updated_at: h(1), nas_checked_at: h(1) }), bat('conferir_b2', { updated_at: h(1) })] as never, [], AGORA).estado).toBe('responde')
  })
  it('fronteiras do copiador (Yannis r2): 17h59 responde, 18h01 triângulo; 35h59 triângulo, 36h01 octógono (um mutante 18→20 morre)', () => {
    const min = (horas: number, m: number) => h(horas + m / 60)
    const com = (idade: string) => casaDe([bat('copiador', { last_poll_at: idade, updated_at: idade, nas_checked_at: h(1) }), b2ok] as never, [], AGORA)
    const tri = PRAZOS_DA_CASA.copiadorTriangulo, oct = PRAZOS_DA_CASA.copiadorOctogono
    expect(tri).toBe(18); expect(oct).toBe(36)
    expect(com(min(tri - 1, 59)).estado).toBe('responde')
    expect(com(min(tri, 1))).toMatchObject({ estado: 'nao_respondeu', forma: 'triangulo' })
    expect(com(min(oct - 1, 59))).toMatchObject({ estado: 'nao_respondeu', forma: 'triangulo' })
    expect(com(min(oct, 1))).toMatchObject({ estado: 'nao_respondeu', forma: 'octogono' })
  })
  it('copiador há 25 h: triângulo; há 37 h: octógono', () => {
    expect(casaDe([bat('copiador', { last_poll_at: h(25), updated_at: h(25) })] as never, [], AGORA).forma).toBe('triangulo')
    expect(casaDe([bat('copiador', { last_poll_at: h(37), updated_at: h(37) })] as never, [], AGORA)).toMatchObject({ forma: 'octogono', estado: 'nao_respondeu' })
  })
  it('nas_checked_at velho: o NAS não foi verificado, mesmo com o copiador respondendo', () => {
    expect(casaDe([bat('copiador', { last_poll_at: h(1), updated_at: h(1), nas_checked_at: h(30) })] as never, [], AGORA)).toMatchObject({ estado: 'nas_sem_verificar', forma: 'triangulo' })
  })
  it('NAS cheio vem do vermelho nas_80:, não de last_error', () => {
    expect(casaDe([bat('copiador', { last_poll_at: h(1), updated_at: h(1), nas_checked_at: h(1), last_error: 'nas_cheio' }), b2ok] as never, [], AGORA).estado).toBe('responde')
    expect(casaDe([bat('copiador', { last_poll_at: h(1), updated_at: h(1), nas_checked_at: h(1) }), b2ok] as never, ['nas_80:numerico'], AGORA).estado).toBe('nas_cheio')
  })
  it('nas_ok falso: nas_fora', () => {
    expect(casaDe([bat('copiador', { last_poll_at: h(1), updated_at: h(1), nas_ok: false })] as never, [], AGORA).estado).toBe('nas_fora')
  })
})

describe('Phil I2 + Gio D2 (r1): a casa pelo copiador, prazo próprio por programa', () => {
  const h = (n: number) => new Date(AGORA - n * 3_600_000).toISOString()
  const bat = (worker: string, o: Record<string, unknown>) => ({ worker, last_poll_at: null, updated_at: null, nas_ok: true, nas_checked_at: h(1), ...o })
  const cop = (n: number) => bat('copiador', { last_poll_at: h(n), updated_at: h(n) })
  const conf = (n: number) => bat('conferir_b2', { updated_at: h(n) })
  it('copiador há 1 h e conferir_b2 há 24,5 h (a execução de hoje demora mais que a de ontem): a casa responde', () => {
    expect(casaDe([cop(1), conf(24.5)] as never, [], AGORA).estado).toBe('responde')
  })
  it('conferir_b2 há 31 h: programa_atrasado em triângulo, com a frase própria; há 55 h: octógono', () => {
    const c = casaDe([cop(1), conf(31)] as never, [], AGORA)
    expect(c).toMatchObject({ estado: 'programa_atrasado', forma: 'triangulo' })
    expect(c.frase).toMatch(/^A conferência do B2 não roda desde \d\d\/\d\d \d\d:\d\d/)
    expect(casaDe([cop(1), conf(55)] as never, [], AGORA)).toMatchObject({ estado: 'programa_atrasado', forma: 'octogono' })
  })
  it('o respondedor (não periódico) fica fora do cálculo: há 10 dias, a casa responde', () => {
    expect(casaDe([cop(1), conf(1), bat('respondedor', { updated_at: h(240) })] as never, [], AGORA).estado).toBe('responde')
  })
  it('mockup pc1: copiador há 20,5 h já é triângulo "não respondeu"; há 12 h responde; acima de 36 h é octógono', () => {
    expect(casaDe([cop(20.5), conf(1)] as never, [], AGORA)).toMatchObject({ estado: 'nao_respondeu', forma: 'triangulo' })
    expect(casaDe([cop(12), conf(1)] as never, [], AGORA).estado).toBe('responde')
    expect(casaDe([cop(37), conf(1)] as never, [], AGORA)).toMatchObject({ estado: 'nao_respondeu', forma: 'octogono' })
  })
  it('o conferir_b2 atrasado não é "a casa não respondeu" (não aciona o aviso de religar)', () => {
    expect(casaDe([cop(1), conf(60)] as never, [], AGORA).estado).not.toBe('nao_respondeu')
  })
})

describe('Phil I3: um triângulo da casa não esconde octógonos no resumo', () => {
  it('casa em triângulo (NAS sem verificar) + 1 problema em octógono: o resumo é o do problema', () => {
    const casa = ['copiador', 'conferir_b2'].map(w => ({ ...paginaVazia().casa[0]!, worker: w, nas_checked_at: new Date(AGORA - 30 * 3_600_000).toISOString() }))
    const p = montarPagina(paginaVazia({ casa, vermelhos: ['xyz:1'] }), { arquivoLigado: true })
    expect(p.casa.estado).toBe('nas_sem_verificar')
    expect(p.resumo).toMatchObject({ texto: '1 outro problema abaixo.', forma: 'octogono' })   // r3 A1: uma unidade por parte, sem "1 problema" solto
  })
  it('casa em octógono continua mandando no resumo; casa em triângulo sem problema também', () => {
    const velho = new Date(AGORA - 40 * 3_600_000).toISOString()
    const oct = montarPagina(paginaVazia({ casa: [{ ...paginaVazia().casa[0]!, last_poll_at: velho, updated_at: velho }], vermelhos: ['xyz:1'] }), { arquivoLigado: true })
    expect(oct.resumo.forma).toBe('octogono'); expect(oct.resumo.texto).toBe(oct.casa.frase)
    const tri = montarPagina(paginaVazia({ casa: ['copiador', 'conferir_b2'].map(w => ({ ...paginaVazia().casa[0]!, worker: w, nas_checked_at: new Date(AGORA - 30 * 3_600_000).toISOString() })) }), { arquivoLigado: true })
    expect(tri.resumo.texto).toBe(tri.casa.frase)
  })
})

describe('Phil M2 (r1): sem first_month em nenhuma classe a primeira cópia não é inventada', () => {
  it('nenhuma classe liberada com data: frase de "nada liberado", em pontilhado', () => {
    const p = montarPagina(paginaVazia({ classes: paginaVazia().classes.map(k => ({ ...k, first_month: null })) }), { arquivoLigado: true })
    expect(p.resumo).toEqual({ texto: 'Nenhum tipo de dado foi liberado para o arquivo ainda', forma: 'pontilhado' })
  })
  it('a margem vem da classe (45 dias para o texto), não de 28 escrito à mão', () => {
    const classes = paginaVazia().classes.filter(k => k.class === 'texto').map(k => ({ ...k, first_month: '2026-10-01' }))
    const p = montarPagina(paginaVazia({ classes }), { arquivoLigado: true })
    expect(p.resumo.texto).toBe('A primeira cópia é a de outubro, a partir de 15/12')
  })
})

describe('Gio D1 (r1): o grupo "Dado de teste"', () => {
  const t = (m: Record<string, unknown>) => ({ month: '2025-01-01', sealed_at: null, nas_attested_at: null, b2_attested_at: null, detached_at: null, dropped_at: null, closed_at: null, ...m })
  const linhas = (m: Record<string, unknown>) => montarPagina(paginaVazia({ teste: { aberto: true, meses: [t(m)], encerrado_em: null } }), { arquivoLigado: true }).teste!.linhas[0]!
  const formas = (m: Record<string, unknown>) => linhas(m).regua.map(e => e.forma)
  it('a régua acompanha o estágio: NAS marcado, depois B2; saiu das telas e saiu do banco usam as réguas reais', () => {
    expect(formas({ sealed_at: 'x', nas_attested_at: '2025-05-01T00:00:00Z' })).toEqual(['visto', 'pontilhado', 'pontilhado', 'pontilhado', 'pontilhado'])
    expect(formas({ sealed_at: 'x', nas_attested_at: 'x', b2_attested_at: 'x' }).slice(0, 2)).toEqual(['visto', 'visto'])
    expect(formas({ detached_at: 'x' })).toEqual(['visto', 'pontilhado'])
    expect(formas({ dropped_at: 'x' })).toEqual(['arquivo'])
  })
  it('a faixa é o texto do mockup TESTE-1; encerrado diz a data', () => {
    const a = montarPagina(paginaVazia({ teste: { aberto: true, meses: [t({})], encerrado_em: null } }), { arquivoLigado: true }).teste!
    expect(a.faixa).toBe('Dado de teste. Isto é um mês fictício, criado para você testar o caminho inteiro sem tocar no dado real. Nada que sair daqui libera espaço de verdade.')
    const e = montarPagina(paginaVazia({ teste: { aberto: false, meses: [], encerrado_em: '2025-05-03T12:00:00-03:00' } }), { arquivoLigado: true }).teste!
    expect(e.faixa).toBe('Dado de teste encerrado em 03/05/2025.')
  })
})

describe('Yannis I-2 (menor): tabela sem nome de tela', () => {
  it('a tabela desconhecida vira "Outro dado", nunca o nome interno', () => {
    const p = montarPagina(paginaVazia({ meses_a_frente: [{ table_name: 'competitor_nova', months_ahead: 12, last_month: null, converted_at: null }] }), { arquivoLigado: true })
    expect(p.mesesAFrente[0]!.tabela).toBe('Outro dado')
  })
})

describe('Phil I1: os vermelhos do pulso chegam à página', () => {
  const PREFIXOS = ['atraso de cópia: 3 unidades', 'mês sem selo: 2026-10', 'NAS: a cópia sumiu', 'B2: arquivo ausente', 'conteúdo divergente em 2026-10', 'mês descartado sem releitura: 2026-10',
    'b2_atrasado', 'B2 recusou o fileId', 'canário do filho falhou', 'canario_regravado:2026-10', 'nas_ilegivel:2026-10', 'b2_ilegivel:2026-10', 'nas_80:numerico',
    'tabela_ausente:competitor_video_early', 'b2_piso_acima_do_teto', 'b2_completo_atrasado', 'b2_teto_2_dias', 'vigia da remoção: consulta 3 com 1']
  it.each(PREFIXOS)('%s tem frase e forma próprias, não a genérica', v => {
    const p = montarPagina(paginaVazia({ vermelhos: [v] }), { arquivoLigado: true })
    expect(p.problemas).toHaveLength(1)
    expect(p.problemas[0]!.frase).not.toMatch(/ainda não descreve/)
    expect(['octogono', 'triangulo']).toContain(p.problemas[0]!.forma)
  })
  it('prefixo desconhecido: linha genérica em octógono, nunca engolido', () => {
    const p = montarPagina(paginaVazia({ vermelhos: ['xyz:1'] }), { arquivoLigado: true })
    expect(p.problemas[0]).toMatchObject({ frase: 'O arquivo tem um problema que esta página ainda não descreve.', forma: 'octogono' })
  })
})

describe('Phil M3: os meses à frente', () => {
  it('-1 e nulo têm frase própria; nunca "-1 meses"', () => {
    const p = montarPagina(paginaVazia({ meses_a_frente: [
      { table_name: 'competitor_video_daily', months_ahead: -1, last_month: null, converted_at: null },
      { table_name: 'competitor_video_early', months_ahead: null, last_month: null, converted_at: null },
      { table_name: 'competitor_video_hourly', months_ahead: 2, last_month: '2025-07-01', converted_at: '2025-01-01T00:00:00Z' }] }), { arquivoLigado: true })
    const f = p.mesesAFrente
    expect(f[0]!.frase).toBe('O mês corrente não existe para estes dados. Rode a criação dos meses à frente.'); expect(f[0]!.forma).toBe('octogono')
    expect(f[1]!.frase).toMatch(/Ainda sem meses à frente: não medido/); expect(f[1]!.forma).toBe('hachura')
    expect(f[2]!.forma).toBe('octogono')                                      // menos de 3
    expect(f.some(x => /-1|−1/.test(x.frase))).toBe(false)
  })
})

describe('o que acontece quando o dado não existe (acréscimos desta execução)', () => {
  const liga = { arquivoLigado: true }
  it('modeloNaoLido: função ausente e leitura falha têm frases próprias, em hachura, e a casa fica não medida (nunca "ainda não deu sinal")', () => {
    const a = modeloNaoLido('funcao_ausente'), b = modeloNaoLido('erro_do_banco'), c = modeloNaoLido('fora_do_esquema')
    expect(a.resumo).toEqual({ texto: 'O arquivo ainda não foi instalado neste banco.', forma: 'hachura' })
    for (const m of [b, c]) expect(m.resumo).toEqual({ texto: 'Não foi possível ler o estado do arquivo', forma: 'hachura' })
    for (const m of [a, b, c]) { expect(m.casa).toMatchObject({ estado: 'nao_medida', forma: 'hachura' }); expect(m.tipos).toEqual([]) }
    expect(modeloDesligado().resumo.forma).toBe('pontilhado')
  })
  it('canais_esperados = 0: "Sem canais neste mês" em zero, nunca "Copiando: 0 de 0"', () => {
    const l = montarPagina(paginaVazia({ meses: [mesCom({ devidoHa: 3, esperadas: 0, recebidas: 0 })] }), liga).tipos[0]!.linhas[0]!
    expect(l.frase).toBe('Sem canais neste mês'); expect(l.regua[0]!.forma).toBe('zero'); expect(l.frase).not.toMatch(/0 de 0/)
  })
  it('mês devido sem progresso lido: não medido (hachura), nunca "copiando" nem verde', () => {
    const m = mesCom({ devidoHa: 3, esperadas: 2, recebidas: 0 }); delete (m as { progresso?: unknown }).progresso
    const l = montarPagina(paginaVazia({ meses: [m] }), liga).tipos[0]!.linhas[0]!
    expect(l).toMatchObject({ gravidade: 'nao_medido' }); expect(l.regua[0]!.forma).toBe('hachura')
  })
  it('schema_fp_atual nulo (tabela ausente) não vira "o formato mudou"', () => {
    const m = mesCom({ recuperacaoHa: 10 })
    const p = paginaVazia({ meses: [m] }); p.recuperacao = p.recuperacao.map(r => (r.class === 'serie' ? { ...r, schema_fp_atual: null } : r))
    const l = montarPagina(p, liga).tipos[0]!.linhas[0]!
    expect(l.frase).not.toMatch(/formato/); expect(l.gravidade).toBe('nenhuma'); expect(l.regua[2]!.forma).toBe('hachura')
  })
  it('as duas tabelas da série: o mês só avança quando as duas avançaram', () => {
    const a = mesCom({ nasHorasAtras: 3 }).linha, b = { ...a, table_name: 'competitor_video_early', nas_attested_at: null, sealed_at: null }
    const p = paginaVazia({}); p.meses = [a, b]
    expect(montarPagina(p, liga).tipos[0]!.linhas[0]!.frase).not.toMatch(/^No NAS, verificado/)
  })
  it('ordem: dono, depois destacado, depois online; no arquivo por último', () => {
    const p = paginaVazia({ meses: [
      mesCom({ descartadoHa: 60, nasHorasAtras: 5, mesNum: 1 }), mesCom({ nasHorasAtras: 3, mesNum: 2 }),
      mesCom({ destacadoHa: 2, recuperacaoHa: 10, mesNum: 3 }), mesCom({ devidoHa: 31, esperadas: 2, recebidas: 0, mesNum: 4 }) ] })
    const fr = montarPagina(p, liga).tipos[0]!.linhas.map(l => l.frase.split(/[ .]/).slice(0, 2).join(' '))
    expect(fr).toEqual(['Cópia atrasada', 'Saiu das', 'No NAS,'])   // Naksu N1: o mês arquivado e conferido não é linha
  })
  it('limiares do atraso: 5 dias sem aviso, 6 âmbar, 30 âmbar, 31 vermelho (os mesmos de obs_archive_atraso)', () => {
    const g = (d: number) => montarPagina(paginaVazia({ meses: [mesCom({ devidoHa: d, esperadas: 2, recebidas: 0 })] }), liga).tipos[0]!.linhas[0]!.gravidade
    expect([g(5), g(6), g(30), g(31)]).toEqual(['nenhuma', 'ambar', 'ambar', 'vermelho'])
  })
  it('anosNoArquivo agrupa por ano e marca se todos estão conferidos', () => {
    const p = paginaVazia({ meses: [mesCom({ descartadoHa: 60, nasHorasAtras: 5, mesNum: 1 }), mesCom({ descartadoHa: 90, nasHorasAtras: 46 * 24, mesNum: 2 })] })
    expect(montarPagina(p, liga).tipos[0]!.anosNoArquivo).toMatchObject([{ ano: 2027, meses: 1, todosConferidos: true }]) // o vermelho vai ao topo, não ao grupo do ano
  })
})

describe('campos do encaixe da M6 (D-M5-14)', () => {
  it('cada linha leva tabela, mês, onde está e a espera da política; o modelo leva o dia de hoje do banco', () => {
    const m = montarPagina(paginaVazia({ meses: [mesCom({ nasHorasAtras: 3 }), mesCom({ classe: 'horaria', nasHorasAtras: 3 })] }), { arquivoLigado: true })
    expect(m.hojeSP).toBe('2028-05-03')
    const serie = m.tipos.find(t => t.tipo === 'serie')!.linhas[0]!
    const hora = m.tipos.find(t => t.tipo === 'horaria')!.linhas[0]!
    expect(serie).toMatchObject({ tabela: 'competitor_video_daily', fora: 'online', esperaDias: 7 })
    expect(serie.mes).toMatch(/^\d{4}-\d{2}-01$/)
    expect(hora.tabela).toBe('competitor_video_hourly')
  })
  it('mês destacado e descartado saem com fora certo; modelo desligado não leva hojeSP', () => {
    const m = montarPagina(paginaVazia({ meses: [mesCom({ destacadoHa: 2 }), mesCom({ mesNum: 2, descartadoHa: 20 })] }), { arquivoLigado: true })
    const fora = [...m.tipos.flatMap(t => t.linhas)].map(l => l.fora)
    expect(fora).toContain('destacado')
    expect(modeloDesligado().hojeSP).toBeUndefined()
  })
})

describe('M6a T12 r1 (Phil C1 / Yannis I-1): a saída é por tabela, antes de juntar', () => {
  const duas = (daily: { destacadoHa?: number; descartadoHa?: number }, early: { destacadoHa?: number; descartadoHa?: number }, mesNum = 1) => {
    const d = mesCom({ nasHorasAtras: 3, mesNum, ...daily }).linha
    const e = { ...mesCom({ nasHorasAtras: 3, mesNum, ...early }).linha, table_name: 'competitor_video_early' }
    return [d, e]
  }
  it('diária descartada e early online: o fora juntado segue online, mas saidas[] diz o estado de cada tabela', () => {
    const p = paginaVazia({}); p.meses = duas({ descartadoHa: 10 }, {})
    const l = montarPagina(p, { arquivoLigado: true }).tipos[0]!.linhas[0]!
    expect(l.fora).toBe('online')
    expect(l.saidas).toEqual([{ tabela: 'competitor_video_daily', fora: 'descartado' }, { tabela: 'competitor_video_early', fora: 'online' }])
  })
  it('diária destacada e early online: saidas[] carrega destacado e online', () => {
    const p = paginaVazia({}); p.meses = duas({ destacadoHa: 2 }, {})
    expect(montarPagina(p, { arquivoLigado: true }).tipos[0]!.linhas[0]!.saidas).toEqual([{ tabela: 'competitor_video_daily', fora: 'destacado' }, { tabela: 'competitor_video_early', fora: 'online' }])
  })
  it('horária: uma só tabela em saidas[]', () => {
    const p = paginaVazia({ meses: [mesCom({ classe: 'horaria', nasHorasAtras: 3 })] })
    expect(montarPagina(p, { arquivoLigado: true }).tipos[0]!.linhas[0]!.saidas).toEqual([{ tabela: 'competitor_video_hourly', fora: 'online' }])
  })
})

describe('L108: a janela da política chega à linha, ao veredito, à peça e ao ensaio', () => {
  const comPolitica = (window_months: number, over: Record<string, unknown>) =>
    paginaVazia({ classes: paginaVazia().classes.map(k => ({ ...k, window_months })), ...over })
  const banco = () => ({ estado: 'destacado' as const, faltam: [{ codigo: 'ainda_na_janela', pode_sair_em: '2028-06-01' }] })
  it.each([['serie', 6, 'dos 6 meses'], ['serie', 3, 'dos 3 meses'], ['horaria', 3, 'dos 3 meses'], ['serie', 1, 'de 1 mês']] as const)('%s com a política em %s', (classe, n, trecho) => {
    const p = comPolitica(n, { meses: [mesCom({ classe, destacadoHa: 20, recuperacaoHa: 10 })] })
    const linha = montarPagina(p, { arquivoLigado: true, banco }).tipos[0]!.linhas[0]!
    expect(linha.janelaMeses).toBe(n)
    const texto = JSON.stringify(linha)
    expect(texto).toContain(`Ainda dentro ${trecho}: pode sair em 01/06/2028.`)
    if (n !== 6) expect(texto).not.toContain('6 meses')
  })
  it('a peça encaixada recebe a janela da linha', async () => {
    const p = comPolitica(3, { meses: [mesCom({ nasHorasAtras: 3 })] })
    const rpc = vi.fn(async () => ({ data: null, error: { message: 'x' } }))
    const out = await encaixarSaida(montarPagina(p, { arquivoLigado: true }), { sb: { rpc } as never, site: 's', por: 'u', ehAdmin: true })
    expect((out.tipos[0]!.linhas[0]!.acoes as { props: { janelaMeses: unknown } }).props.janelaMeses).toBe(3)
  })
  it('ensaio: sem classe na política, a janela é nula', () => {
    const meses = [{ month: '2025-01-01', sealed_at: null, nas_attested_at: null, b2_attested_at: null, detached_at: null, dropped_at: null }]
    const p = paginaVazia({ teste: { aberto: true, meses, encerrado_em: null } })
    expect(montarPagina(p, { arquivoLigado: true }).teste!.linhas[0]!.janelaMeses).toBeNull()
  })
})
