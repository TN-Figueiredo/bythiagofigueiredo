// @vitest-environment jsdom
/** L103: linha, resumo e botão de apagar têm de concordar, por tabela, em todos os estados. O esperado é escrito à mão, caso a caso. */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'

vi.mock('server-only', () => ({}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/app/cms/(authed)/youtube/competitors/_arquivo-saida/acoes', () => ({ simularSaida: vi.fn(), tirarMes: vi.fn(), liberarEspaco: vi.fn(), trazerDeVolta: vi.fn() }))
import { montarPagina } from '@/lib/youtube/observatorio/arquivo-mensal/estado-do-mes'
import { FRASE_NAO_LEU_O_MES } from '@/lib/youtube/observatorio/arquivo-mensal/frases-saida'
import { encaixarSaida } from '@/app/cms/(authed)/youtube/competitors/_arquivo-saida/encaixar'
import { AGORA, paginaVazia, mesCom } from './fixtures/arquivo-pagina'

const DIARIA = 'competitor_video_daily', EARLY = 'competitor_video_early'
const NOME: Record<string, string> = { [DIARIA]: 'Views por dia', [EARLY]: 'Primeiras horas' }
const DIA = 24 * 3_600_000
const ha = (dias: number): string => new Date(AGORA - dias * DIA).toISOString()

type Semente = ReturnType<typeof mesCom>
type Linha = Semente['linha']
type Rec = NonNullable<Semente['recuperacao']>[number]
type Resposta = { data: unknown; error: unknown }
interface Caso {
  nome: string
  /** escrito à mão: dá para apagar? */
  espera: { diaria: boolean; early: boolean }
  diaria?: Partial<Linha>
  early?: Partial<Linha>
  recEarly?: Partial<Rec>
  banco?: Partial<Record<string, Resposta>>
}

const destacado = (extra: Record<string, unknown> = {}): Resposta =>
  ({ data: { estado: 'destacado', faltam: [], descartes: 0, dois_passos: true, ...extra }, error: null })
const NULO: Resposta = { data: null, error: null }
const ERRO: Resposta = { data: null, error: { message: 'x', code: '57014' } }
const SEM_B2: Partial<Linha> = { b2_attested_at: null, b2_attested_via: null, b2_forja_ok_at: null, b2_dono_ok_at: null }

const CASOS: Caso[] = [
  { nome: 'limpo', espera: { diaria: true, early: true } },
  { nome: 'diária em espera, early pronta', espera: { diaria: false, early: true }, diaria: { detached_at: ha(1) } },
  { nome: 'o teste de recuperação da early não bateu (trava as duas)', espera: { diaria: false, early: false }, recEarly: { diff_rows: 3 } },
  { nome: 'sem B2 só na diária', espera: { diaria: false, early: true }, diaria: SEM_B2 },
  { nome: 'I3: manifesto do NAS retirado na diária', espera: { diaria: false, early: true }, diaria: { manifest_nas_withdrawn_at: ha(0) } },
  { nome: 'I3: B2 divergente na diária, com a conferência do dono válida', espera: { diaria: false, early: true }, diaria: { b2_last_attempt_result: 'divergente', b2_last_attempt_at: ha(1), b2_dono_ok_at: ha(1) } },
  { nome: 'o banco lista falta só na early', espera: { diaria: true, early: false }, banco: { [EARLY]: destacado({ faltam: [{ codigo: 'nas_sem_atestacao' }] }) } },
  { nome: 'leitura nula na early', espera: { diaria: true, early: false }, banco: { [EARLY]: NULO } },
  { nome: 'erro de leitura na early', espera: { diaria: true, early: false }, banco: { [EARLY]: ERRO } },
  { nome: 'leitura nula na diária', espera: { diaria: false, early: true }, banco: { [DIARIA]: NULO } },
  { nome: 'erro de leitura nas duas', espera: { diaria: false, early: false }, banco: { [DIARIA]: ERRO, [EARLY]: ERRO } },
  { nome: 'I4: proteção não instalada na early', espera: { diaria: true, early: false }, banco: { [EARLY]: destacado({ protecao_faltam: ['x'] }) } },
  { nome: 'I4: partição ausente na early, sem nada em faltam', espera: { diaria: true, early: false }, banco: { [EARLY]: destacado({ particao_ausente: true }) } },
]

async function montar(c: Caso) {
  const base = mesCom({ destacadoHa: 10, recuperacaoHa: 10, nasHorasAtras: 3 })
  const recuperacao = base.recuperacao!.map(r => (r.table_name === EARLY ? { ...r, ...c.recEarly } : r))
  const p = paginaVazia({ meses: [
    { linha: { ...base.linha, table_name: DIARIA, ...c.diaria }, recuperacao },
    { linha: { ...base.linha, table_name: EARLY, ...c.early } },
  ] })
  const sb = { rpc: (fn: string, args: Record<string, unknown>) => ({ abortSignal: async (): Promise<Resposta> =>
    (fn === 'obs_archive_exit_check' ? c.banco?.[String(args.p_table)] ?? destacado() : { data: { descartes: 0, simulacoes: 0 }, error: null }) }) }
  const m = montarPagina(p, { arquivoLigado: true })
  const out = await encaixarSaida(m, { sb: sb as never, site: 's', por: 'u', ehAdmin: true, remontar: banco => montarPagina(p, { arquivoLigado: true, banco }) })
  const cartao = out.tipos.find(t => t.tipo === 'serie')!
  return { cartao, linha: cartao.linhas.find(l => l.mes === base.linha.month)! }
}

/** Sem bloco da tabela (leitura que não veio, partição ausente) ou sem o botão = desligado. */
function botaoLigado(nome: string): boolean {
  const titulo = screen.queryByRole('heading', { name: nome })
  if (!titulo) return false
  const botao = within(titulo.closest('article')!).queryByRole('button', { name: 'Apagar do banco' })
  return botao !== null && botao.getAttribute('aria-disabled') === null
}

/** O pedaço da frase da linha que fala desta tabela; frase sem nome vale para as duas. */
function trechoDe(frase: string, nome: string): string {
  const inicio = frase.indexOf(`${nome}: `)
  if (inicio < 0) return frase
  const resto = frase.slice(inicio + nome.length + 2)
  const fim = Object.values(NOME).map(n => resto.indexOf(`${n}: `)).filter(i => i >= 0)
  return fim.length ? resto.slice(0, Math.min(...fim)) : resto
}

describe('L103: linha, resumo e botão concordam, por tabela', () => {
  afterEach(cleanup)

  it.each(CASOS)('$nome', async c => {
    const { cartao, linha } = await montar(c)
    render(<>{linha.acoes}</>)
    const porTabela = [[DIARIA, c.espera.diaria], [EARLY, c.espera.early]] as const
    const asDuas = c.espera.diaria && c.espera.early

    for (const [tabela, pode] of porTabela) {
      const nome = NOME[tabela]!
      expect(linha.vereditos?.[tabela]?.pode, `veredito de ${nome}`).toBe(pode)
      expect(botaoLigado(nome), `botão de ${nome}`).toBe(pode)
      // "não foi possível conferir se já dá" não é promessa; qualquer outro "já dá" é
      if (!pode) expect(trechoDe(linha.frase, nome), `linha de ${nome}`).not.toMatch(/(?<!\bse )já dá|pronto/i)
      else if (!asDuas) expect(trechoDe(linha.frase, nome), `linha de ${nome}`).toContain('Já dá para apagar do banco.')
      const resposta = c.banco?.[tabela]
      if (resposta === NULO || resposta === ERRO) expect(trechoDe(linha.frase, nome), `sem leitura de ${nome}`).toContain('ão foi possível conferir se já dá para apagar do banco')
      if (!asDuas) {
        const jaDa = new RegExp(`${nome}: \\S+ de \\d{4} está escondido das telas e já dá`)
        if (pode) expect(cartao.resumo).toMatch(jaDa)
        else expect(cartao.resumo).not.toMatch(jaDa)
      }
    }
    expect(linha.pronto === true, 'linha pronta').toBe(asDuas)
    expect(cartao.resumo.includes('Os dois estão escondidos das telas e já dá'), 'resumo das duas').toBe(asDuas)
  })

  it('a leitura que não veio diz isso no bloco, sem botão de apagar', async () => {
    const { linha } = await montar(CASOS.find(c => c.nome === 'erro de leitura nas duas')!)
    render(<>{linha.acoes}</>)
    expect(screen.getAllByText(FRASE_NAO_LEU_O_MES)).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Apagar do banco' })).toBeNull()
  })
})
