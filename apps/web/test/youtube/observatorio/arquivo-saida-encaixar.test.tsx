// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import type { ModeloPagina, LinhaDoMes } from '@/lib/youtube/observatorio/arquivo-mensal/estado-do-mes'

vi.mock('server-only', () => ({}))
vi.mock('@/app/cms/(authed)/youtube/competitors/_arquivo-saida/acoes', () => ({ simularSaida: vi.fn(), tirarMes: vi.fn(), liberarEspaco: vi.fn(), trazerDeVolta: vi.fn() }))
import { montarPagina } from '@/lib/youtube/observatorio/arquivo-mensal/estado-do-mes'
import { paginaVazia, mesCom } from './fixtures/arquivo-pagina'
import { encaixarSaida } from '@/app/cms/(authed)/youtube/competitors/_arquivo-saida/encaixar'
import * as acoesMock from '@/app/cms/(authed)/youtube/competitors/_arquivo-saida/acoes'

const linha = (tabela: string, mes: string, fora: 'online' | 'destacado' | 'descartado', extra: Partial<LinhaDoMes> = {}): LinhaDoMes =>
  ({ chave: `${tabela}|${mes}`, tabela, mes, fora, mesNome: mes, regua: [], frase: 'x', secundaria: null, gravidade: 'nenhuma', sobeAoTopo: false, ...extra })
const mes12 = (tabela: string): LinhaDoMes[] => Array.from({ length: 12 }, (_, i) => linha(tabela, `2027-${String(i + 1).padStart(2, '0')}-01`, 'online'))
const modelo = (extra: LinhaDoMes[] = []): ModeloPagina => ({ hojeSP: '2028-05-02', resumo: { texto: 'r', forma: 'visto' }, casa: { estado: 'responde', desde: null, forma: 'visto', frase: '' }, problemas: [], mesesAFrente: [], teste: null, ligado: true,
  tipos: [{ tipo: 'serie', titulo: 'Views por dia', resumo: '', anosNoArquivo: [], linhas: [...mes12('competitor_video_daily'), ...extra] }, { tipo: 'horaria', titulo: 'Hora em hora', resumo: '', anosNoArquivo: [], linhas: mes12('competitor_video_hourly') }] })
function sb() {
  const rpc = vi.fn(async (fn: string) => fn === 'obs_archive_exit_check'
    ? { data: { estado: 'online', faltam: [], descartes: 0, dois_passos: true }, error: null }
    : { data: { descartes: 1, simulacoes: 0 }, error: null })
  return { rpc, client: { rpc } as never }
}
type PropsDaPeca = { estado: unknown; ehAdmin: boolean; acoes: Record<string, unknown>; esperaDias: number | null; contado: unknown; tabela: string; mes: string }
const propsDe = (l: LinhaDoMes): PropsDaPeca => (l.acoes as { props: PropsDaPeca }).props

describe('encaixarSaida (D-M5-14)', () => {
  it('12 meses por tabela: só o mais antigo online ganha a peça 3; chamadas = T + destacados + 2', async () => {
    const { rpc, client } = sb()
    const out = await encaixarSaida(modelo(), { sb: client, site: 's', por: 'u', ehAdmin: true })
    expect(out.tipos[0]!.linhas.filter(l => l.acoes).map(l => l.mes)).toEqual(['2027-01-01'])
    expect(rpc).toHaveBeenCalledTimes(2 + 0 + 2)
  })
  it('com 24 meses por tabela e 1 destacado a conta segue a regra, sem passar de T + destacados + 2', async () => {
    const { rpc, client } = sb()
    const m = modelo(); m.tipos[0]!.linhas = [linha('competitor_video_daily', '2026-12-01', 'destacado'), ...m.tipos[0]!.linhas, ...mes12('competitor_video_daily').map(l => ({ ...l, mes: l.mes!.replace('2027', '2028'), chave: l.chave + 'b' }))]
    await encaixarSaida(m, { sb: client, site: 's', por: 'u', ehAdmin: true })
    expect(rpc.mock.calls.length).toBeLessThanOrEqual(2 + 1 + 2)
  })
  it('leitura nula: a peça recebe estado null; quem não administra não recebe ação (ehAdmin false)', async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { message: 'x' } }))
    const out = await encaixarSaida(modelo(), { sb: { rpc } as never, site: 's', por: 'u', ehAdmin: false })
    const p = propsDe(out.tipos[0]!.linhas[0]!)
    expect(p.estado).toBeNull(); expect(p.ehAdmin).toBe(false)
  })
  it('a ação certa vai para a peça certa: as quatro funções do servidor, cada uma na sua chave', async () => {
    const { client } = sb()
    const out = await encaixarSaida(modelo(), { sb: client, site: 's', por: 'u', ehAdmin: true })
    const a = propsDe(out.tipos[0]!.linhas[0]!).acoes
    expect(a.simular).toBe(acoesMock.simularSaida); expect(a.tirar).toBe(acoesMock.tirarMes)
    expect(a.liberar).toBe(acoesMock.liberarEspaco); expect(a.trazer).toBe(acoesMock.trazerDeVolta)
    expect(propsDe(out.tipos[1]!.linhas[0]!).tabela).toBe('competitor_video_hourly')
  })
  it('a espera da política vem da linha (nunca constante) e a contagem sem dado é nula, não 0', async () => {
    const { client } = sb()
    const m = modelo(); m.tipos[0]!.linhas[0] = { ...m.tipos[0]!.linhas[0]!, esperaDias: 9 }
    const out = await encaixarSaida(m, { sb: client, site: 's', por: 'u', ehAdmin: true })
    expect(propsDe(out.tipos[0]!.linhas[0]!).esperaDias).toBe(9)
    expect(propsDe(out.tipos[0]!.linhas[0]!).contado).toBeNull()
    expect(propsDe(out.tipos[1]!.linhas[0]!).esperaDias).toBeNull()
  })
  it('a frase da linha destacada da M5 fica; o encaixe só acrescenta o bloco de ação', async () => {
    const { client } = sb()
    const m = modelo(); m.tipos[0]!.linhas[0] = { ...m.tipos[0]!.linhas[0]!, fora: 'destacado', frase: 'FRASE DA M5' }
    const out = await encaixarSaida(m, { sb: client, site: 's', por: 'u', ehAdmin: true })
    expect(out.tipos[0]!.linhas[0]!.frase).toBe('FRASE DA M5'); expect(out.tipos[0]!.linhas[0]!.acoes).toBeTruthy()
  })
  it('L103: travaApagar da linha chega à peça como travado; sem ele, não trava', async () => {
    const { client } = sb()
    const m = modelo(); m.tipos[0]!.linhas[0] = { ...m.tipos[0]!.linhas[0]!, fora: 'destacado', travaApagar: true }
    const com = await encaixarSaida(m, { sb: client, site: 's', por: 'u', ehAdmin: true })
    expect(propsDe(com.tipos[0]!.linhas[0]!)).toMatchObject({ travado: true })
    expect((propsDe(com.tipos[1]!.linhas[0]!) as { travado?: boolean }).travado).toBeFalsy()
  })
  it('L103: travaCopia da linha chega à peça como travadoPelaCopia; sem ele, não', async () => {
    const { client } = sb()
    const m = modelo(); m.tipos[0]!.linhas[0] = { ...m.tipos[0]!.linhas[0]!, fora: 'destacado', travaApagar: true, travaCopia: true }
    const out = await encaixarSaida(m, { sb: client, site: 's', por: 'u', ehAdmin: true })
    expect(propsDe(out.tipos[0]!.linhas[0]!)).toMatchObject({ travadoPelaCopia: true })
    expect((propsDe(out.tipos[1]!.linhas[0]!) as { travadoPelaCopia?: boolean }).travadoPelaCopia).toBeFalsy()
  })
  it('mês descartado e linha sem tabela/mes (M5 antiga) não ganham ação; modelo sem hojeSP volta igual', async () => {
    const { rpc, client } = sb()
    const m = modelo([linha('competitor_video_daily', '2026-01-01', 'descartado'), { chave: 'x', mesNome: 'x', regua: [], frase: 'x', secundaria: null, gravidade: 'nenhuma', sobeAoTopo: false }])
    const out = await encaixarSaida(m, { sb: client, site: 's', por: 'u', ehAdmin: true })
    expect(out.tipos[0]!.linhas.filter(l => l.acoes).length).toBe(1)
    const sem = { ...modelo(), hojeSP: undefined }
    expect(await encaixarSaida(sem, { sb: client, site: 's', por: 'u', ehAdmin: true })).toBe(sem)
    expect(rpc).toHaveBeenCalledTimes(4)   // só a primeira chamada leu
  })
  it('grupo de teste: a tabela do ensaio entra com o mês online mais antigo', async () => {
    const { client } = sb()
    const m = modelo(); m.teste = { faixa: 'f', encerradoEm: null, linhas: [linha('obs_archive_rehearsal', '2027-02-01', 'online'), linha('obs_archive_rehearsal', '2027-01-01', 'online')] }
    const out = await encaixarSaida(m, { sb: client, site: 's', por: 'u', ehAdmin: true })
    expect(out.teste!.linhas.map(l => !!l.acoes)).toEqual([false, true])
  })
  it('não muta o modelo da M5', async () => {
    const { client } = sb(); const m = modelo()
    await encaixarSaida(m, { sb: client, site: 's', por: 'u', ehAdmin: true })
    expect(m.tipos[0]!.linhas.every(l => l.acoes === undefined)).toBe(true); expect(m.tipos[0]!.acoes).toBeUndefined()
  })
})

describe('encaixarSaida: série por tabela (Phil C1 / Yannis I-1, decisão do dono: um bloco por tabela)', () => {
  const D = 'competitor_video_daily', E = 'competitor_video_early'
  const serie = (mesNum: number, d: 'online' | 'destacado' | 'descartado', e: 'online' | 'destacado' | 'descartado'): LinhaDoMes =>
    linha(D, `2027-${String(mesNum).padStart(2, '0')}-01`, d === e ? d : 'online', { chave: `serie:${mesNum}`, saidas: [{ tabela: D, fora: d }, { tabela: E, fora: e }] })
  const modeloSerie = (linhas: LinhaDoMes[]): ModeloPagina => ({ hojeSP: '2028-05-02', resumo: { texto: 'r', forma: 'visto' }, casa: { estado: 'responde', desde: null, forma: 'visto', frase: '' }, problemas: [], mesesAFrente: [], teste: null, ligado: true,
    tipos: [{ tipo: 'serie', titulo: 'Views por dia', resumo: '', anosNoArquivo: [], linhas }] })
  const blocos = (l: LinhaDoMes): { tabela: string; mes: string }[] => {
    const achar = (n: unknown): { tabela: string; mes: string }[] => {
      if (Array.isArray(n)) return n.flatMap(achar)
      if (!n || typeof n !== 'object') return []
      const pr = (n as { props?: { tabela?: string; mes?: string; children?: unknown } }).props
      if (!pr) return []
      return pr.tabela ? [{ tabela: pr.tabela, mes: pr.mes! }] : achar(pr.children)
    }
    return achar(l.acoes)
  }
  it('(a) M com diária descartada e early online; M+1 online nas duas: early de M tem botão, diária de M+1 tem botão, diária de M não tem', async () => {
    const { client } = sb()
    const out = await encaixarSaida(modeloSerie([serie(1, 'descartado', 'online'), serie(2, 'online', 'online')]), { sb: client, site: 's', por: 'u', ehAdmin: true })
    const [m, m1] = out.tipos[0]!.linhas
    expect(blocos(m!)).toEqual([{ tabela: E, mes: '2027-01-01' }])
    expect(blocos(m1!)).toEqual([{ tabela: D, mes: '2027-02-01' }])
  })
  it('(b) M totalmente online: dois blocos na linha M, um por tabela, e o banco é lido para a early', async () => {
    const { rpc, client } = sb()
    const out = await encaixarSaida(modeloSerie([serie(1, 'online', 'online'), serie(2, 'online', 'online')]), { sb: client, site: 's', por: 'u', ehAdmin: true })
    expect(blocos(out.tipos[0]!.linhas[0]!)).toEqual([{ tabela: D, mes: '2027-01-01' }, { tabela: E, mes: '2027-01-01' }])
    expect(blocos(out.tipos[0]!.linhas[1]!)).toEqual([])
    expect(rpc.mock.calls.some(c => (c[1] as { p_table?: string }).p_table === E)).toBe(true)
  })
  it('(d) r5: diária escondida em M; M+1 online nas duas: M+1 não ganha bloco da diária (só o escondido), a early de M tem o dela', async () => {
    const { client } = sb()
    const out = await encaixarSaida(modeloSerie([serie(1, 'destacado', 'online'), serie(2, 'online', 'online')]), { sb: client, site: 's', por: 'u', ehAdmin: true })
    const [m, m1] = out.tipos[0]!.linhas
    expect(blocos(m!).map(b => b.tabela)).toEqual([D, E])
    expect(blocos(m1!)).toEqual([])
  })
  it('(c) chamadas = 3 tabelas + destacados + 2, menos o online que segue o escondido (r5: a tabela com mês escondido não ganha bloco no mês seguinte)', async () => {
    const { rpc, client } = sb()
    const m = modeloSerie([serie(1, 'destacado', 'online'), serie(2, 'online', 'online')]); m.tipos.push({ tipo: 'horaria', titulo: 'h', resumo: '', anosNoArquivo: [], linhas: mes12('competitor_video_hourly') })
    await encaixarSaida(m, { sb: client, site: 's', por: 'u', ehAdmin: true })
    expect(rpc).toHaveBeenCalledTimes(3 + 1 + 2 - 1)
  })
  it('tabela destacada mostra o estado dela e a outra, "Tirar"; descartada não vira bloco vazio', async () => {
    const { client } = sb()
    const out = await encaixarSaida(modeloSerie([serie(1, 'destacado', 'online'), serie(2, 'descartado', 'descartado')]), { sb: client, site: 's', por: 'u', ehAdmin: true })
    expect(blocos(out.tipos[0]!.linhas[0]!).map(b => b.tabela)).toEqual([D, E])
    expect(out.tipos[0]!.linhas[1]!.acoes).toBeUndefined()
  })
  it('layout r4: na série cada bloco recebe o nome da sua tabela; na horária o bloco não leva cabeçalho', async () => {
    const { client } = sb()
    const out = await encaixarSaida(modeloSerie([serie(1, 'online', 'online')]), { sb: client, site: 's', por: 'u', ehAdmin: true })
    const nomes = ((out.tipos[0]!.linhas[0]!.acoes as { props: { children: { props: { nome?: string } }[] } }).props.children).map(c => c.props.nome)
    expect(nomes).toEqual(['Views por dia', 'Primeiras horas'])
    const h = await encaixarSaida(modelo(), { sb: client, site: 's', por: 'u', ehAdmin: true })
    expect(propsDe(h.tipos[1]!.linhas[0]!)).not.toHaveProperty('nome')
  })
})

import { fraseDosEscondidos } from '@/lib/youtube/observatorio/arquivo-mensal/estado-do-mes'
describe('resumo do cartão da série: simétrico (mockup 19 B r4)', () => {
  const sd = (d: 'online' | 'destacado', e: 'online' | 'destacado') => [{ mes: '2028-02-01', saidas: [{ tabela: 'competitor_video_daily', fora: d }] }, { mes: '2028-01-01', saidas: [{ tabela: 'competitor_video_early', fora: e }] }]
  it('diária fora, early fora, as duas; nenhuma = vazio', () => {
    expect(fraseDosEscondidos(sd('destacado', 'online'))).toBe(' Views por dia: fevereiro de 2028 está escondido das telas e espera o prazo para apagar do banco. Primeiras horas segue online.')
    expect(fraseDosEscondidos(sd('online', 'destacado'))).toBe(' Primeiras horas: janeiro de 2028 está escondido das telas e espera o prazo para apagar do banco. Views por dia segue online.')
    expect(fraseDosEscondidos(sd('destacado', 'destacado'))).toBe(' Os dois estão escondidos das telas e esperam o prazo para apagar do banco: Views por dia (fevereiro de 2028) e Primeiras horas (janeiro de 2028).')
    expect(fraseDosEscondidos(sd('online', 'online'))).toBe('')
  })
  it('L103: com trava não fala em prazo; diz que espera o teste passar (uma tabela ou as duas)', () => {
    const trava = (l: ReturnType<typeof sd>, i: number) => l.map((x, n) => (n === i ? { ...x, travaApagar: true } : x))
    const sem = 'não dá para apagar do banco até o teste de recuperação passar'
    expect(fraseDosEscondidos(trava(sd('destacado', 'online'), 0))).toBe(` Views por dia: fevereiro de 2028 está escondido das telas e ${sem}. Primeiras horas segue online.`)
    expect(fraseDosEscondidos(trava(sd('online', 'destacado'), 1))).toBe(` Primeiras horas: janeiro de 2028 está escondido das telas e ${sem}. Views por dia segue online.`)
    for (const i of [0, 1]) expect(fraseDosEscondidos(trava(sd('destacado', 'destacado'), i))).toBe(` Os dois estão escondidos das telas e ${sem}: Views por dia (fevereiro de 2028) e Primeiras horas (janeiro de 2028).`)
    // trava num mês que o resumo não cita: nada muda
    expect(fraseDosEscondidos(trava(sd('destacado', 'online'), 1))).toContain('espera o prazo')
  })
})

describe('L103 T2k: resumo de quem já pode apagar do banco', () => {
  const sd = (d: boolean | null, e: boolean | null, trava = false) => [
    { mes: '2028-02-01', saidas: [{ tabela: 'competitor_video_daily', fora: d === null ? 'online' as const : 'destacado' as const }], ...(d ? { pronto: true } : {}), ...(trava ? { travaApagar: true } : {}) },
    { mes: '2028-01-01', saidas: [{ tabela: 'competitor_video_early', fora: e === null ? 'online' as const : 'destacado' as const }], ...(e ? { pronto: true } : {}) },
  ]
  const DIA = 'Views por dia: fevereiro de 2028 está escondido das telas'
  const HORAS = 'Primeiras horas: janeiro de 2028 está escondido das telas'
  it('os dois prontos, um só, e um de cada', () => {
    expect(fraseDosEscondidos(sd(true, true))).toBe(' Os dois estão escondidos das telas e já dá para apagar do banco: Views por dia (fevereiro de 2028) e Primeiras horas (janeiro de 2028).')
    expect(fraseDosEscondidos(sd(true, null))).toBe(` ${DIA} e já dá para apagar do banco. Primeiras horas segue online.`)
    expect(fraseDosEscondidos(sd(null, true))).toBe(` ${HORAS} e já dá para apagar do banco. Views por dia segue online.`)
    expect(fraseDosEscondidos(sd(true, false))).toBe(` ${DIA} e já dá para apagar do banco. ${HORAS} e espera o prazo para apagar do banco.`)
    expect(fraseDosEscondidos(sd(false, true))).toBe(` ${DIA} e espera o prazo para apagar do banco. ${HORAS} e já dá para apagar do banco.`)
  })
  it('travado vence o pronto', () => {
    expect(fraseDosEscondidos(sd(true, true, true))).toContain('não dá para apagar do banco até o teste de recuperação passar')
    expect(fraseDosEscondidos(sd(true, true, true))).not.toContain('já dá')
  })
})

describe('L103: com 2 ou mais meses vermelhos, a linha nomeia o mês que o bloco nomeia', () => {
  // o mês da linha é verde; a linha mais recente (diff_rows) é a de dezembro, e é o que o portão devolve
  const VERMELHOS = ['2024-11-01', '2024-12-01']
  const pagina = (meses = [mesCom({ recuperacaoHa: 10 })]) => {
    const mes = meses[0]!
    const p = paginaVazia({ meses: meses.flatMap(x => [x, { linha: { ...x.linha, table_name: 'competitor_video_early' } }]) })
    p.recuperacao = p.recuperacao.map(r => (r.table_name === 'competitor_video_early' ? { ...r, diff_rows: 1, meses_vermelhos: VERMELHOS } : r))
    return { m: montarPagina(p, { arquivoLigado: true, quem: { administra: true, email: 'a@b.co' } }), mes: mes.linha.month }
  }
  const linhaCom = async (faltam: (tabela: string) => unknown[], meses = [mesCom({ recuperacaoHa: 10 })]) => (await linhasCom(faltam, meses))[0]!
  const linhasCom = async (faltam: (tabela: string) => unknown[], meses: ReturnType<typeof mesCom>[]) => {
    // a leitura do estado encerra a chamada com `.abortSignal`: sem ele o estado vem nulo
    const rpc = vi.fn((fn: string, a: { p_table?: string }) => ({ abortSignal: async () => (fn === 'obs_archive_exit_check'
      ? { data: { estado: 'online', faltam: faltam(a.p_table!), descartes: 0, dois_passos: true }, error: null }
      : { data: { descartes: 1, simulacoes: 0 }, error: null }) }))
    const { m } = pagina(meses)
    const out = await encaixarSaida(m, { sb: { rpc } as never, site: 's', por: 'u', ehAdmin: true })
    return out.tipos.find(t => t.tipo === 'serie')!.linhas
  }
  const falhou = (mes: string | null) => (t: string) => (t === 'competitor_video_early' ? [{ codigo: 'restauracao_falhou', classe: 'serie', tabela: t, mes }] : [])
  it('antes do bloco: o mais antigo', () => { expect(pagina().m.tipos.find(t => t.tipo === 'serie')!.linhas[0]!.frase).toContain('de novembro de 2024 não bateu') })
  it('o portão devolve dezembro: frase e comando seguem', async () => {
    const l = await linhaCom(falhou('2024-12-01'))
    expect(l.frase).toContain('de dezembro de 2024 não bateu'); expect(l.frase).not.toContain('novembro')
    expect(l.comando).toContain('--mes 2024-12 ')
  })
  it('o mês da própria linha, devolvido por uma das tabelas, vence', async () => {
    const { mes } = pagina()
    const l = await linhaCom(t => [{ codigo: 'restauracao_falhou', classe: 'serie', tabela: t, mes: t === 'competitor_video_early' ? mes : '2024-12-01' }])
    expect(l.comando).toContain(`--mes ${mes.slice(0, 7)} `)
  })
  it('o portão não nomeia mês: a linha também não', async () => {
    const l = await linhaCom(falhou(null))
    expect(l.frase).toContain('O último teste de recuperação deste tipo de dado não bateu')
    expect(l.comando).toContain('--mes <AAAA-MM do mês que falhou> ')
  })
  it('dois meses online e dois vermelhos: a linha sem bloco cita o mesmo --mes da que tem bloco', async () => {
    const linhas = await linhasCom(falhou('2024-12-01'), [mesCom({ recuperacaoHa: 10 }), mesCom({ recuperacaoHa: 10, mesNum: 2 })])
    expect(linhas).toHaveLength(2)
    expect(linhas.filter(l => l.acoes !== undefined)).toHaveLength(1)
    for (const l of linhas) {
      expect(l.comando).toContain('--mes 2024-12 ')
      expect(l.frase).toContain('de dezembro de 2024 não bateu'); expect(l.frase).not.toContain('novembro')
    }
  })
  it('diária sem mês e early com dezembro: a linha cita dezembro', async () => {
    const l = await linhaCom(t => [{ codigo: 'restauracao_falhou', classe: 'serie', tabela: t, mes: t === 'competitor_video_early' ? '2024-12-01' : null }])
    expect(l.comando).toContain('--mes 2024-12 ')
    expect(l.frase).toContain('de dezembro de 2024 não bateu')
  })
  it('sem a falta no bloco: a linha fica como a página montou', async () => {
    expect((await linhaCom(() => [])).comando).toContain('--mes 2024-11 ')
  })
})
