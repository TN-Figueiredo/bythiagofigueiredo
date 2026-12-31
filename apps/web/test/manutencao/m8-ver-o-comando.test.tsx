// @vitest-environment jsdom
// L103 T2g: "Ver o comando" numa linha própria, e o ponto antes da frase dos escondidos.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { render, fireEvent, waitFor } from '@testing-library/react'
import { CartaoDoTipoView } from '@/app/cms/(authed)/youtube/competitors/_arquivo/cartao-do-tipo'
import { montarPagina } from '@/lib/youtube/observatorio/arquivo-mensal/estado-do-mes'
import { paginaVazia, mesCom, type MesSemeado, type OpcoesMes } from '../youtube/observatorio/fixtures/arquivo-pagina'

const css = readFileSync('src/app/cms/(authed)/youtube/competitors/_arquivo/arquivo.css', 'utf8')
/** As duas tabelas da série. */
const mes = (o: OpcoesMes): MesSemeado[] => {
  const m = mesCom({ recuperacaoHa: 10, ...o })
  return [m, { linha: { ...m.linha, table_name: 'competitor_video_early' } }]
}
const serie = (meses: MesSemeado[], vermelhos: string[] = [], email: string | null = 'a@b.co') => {
  const p = paginaVazia({ meses })
  p.recuperacao = p.recuperacao.map(r => (r.class === 'serie' ? { ...r, meses_vermelhos: vermelhos } : r))
  return montarPagina(p, { arquivoLigado: true, quem: { administra: true, email } }).tipos.find(t => t.tipo === 'serie')!
}

describe('item 1: o comando ocupa uma linha própria', () => {
  it('o details é irmão da frase, depois dela e antes da régua; a linha sem comando não muda', () => {
    const OUT = mesCom({}).linha.month
    const { container } = render(<CartaoDoTipoView cartao={serie([...mes({}), ...mes({ mesNum: 2 })], [OUT])} />)
    const dets = container.querySelectorAll('.arq-cmdt')
    expect(dets.length).toBeGreaterThan(0)
    dets.forEach(d => {
      expect(d.parentElement!.classList.contains('arq-mes')).toBe(true)
      expect(d.previousElementSibling!.classList.contains('arq-fr')).toBe(true)
      expect(d.nextElementSibling!.classList.contains('arq-reg')).toBe(true)
    })
    expect(container.querySelector('.arq-fr .arq-cmdt')).toBeNull()
    expect(css).toMatch(/\.arq-mes>\.arq-cmdt\{grid-column:2\/-1/)
    expect(css).toMatch(/\.arq-mes>\.arq-cmdt\{grid-column:1\/-1;order:2\}/)
  })
  it('cada palavra do comando é um bloco e o texto continua o mesmo', () => {
    const OUT = mesCom({}).linha.month
    const cartao = serie(mes({}), [OUT])
    const { container } = render(<CartaoDoTipoView cartao={cartao} />)
    const comando = cartao.linhas.find(l => l.comando)!.comando!
    expect(container.querySelector('.arq-cmdt code')!.textContent).toBe(comando)
    expect([...container.querySelectorAll('.arq-tk')].map(e => e.textContent)).toEqual(comando.split(' '))
  })
  it('o botão Copiar tem o mesmo estilo dos outros da aba, com 44 px em toque', () => {
    expect(css).toMatch(/\.arq-mdl \.btn,\.arq-cmdt \.btn\{min-height:36px/)
    expect(css).toMatch(/\.arq-cmdt \.btn\.small,\.arq-removidos \.btn\.small\{min-height:44px\}/)
  })
})

describe('item 4: ponto antes da frase dos escondidos', () => {
  it('a contagem não termina em ponto: ganha um', () => {
    const r = serie(mes({ destacadoHa: 10 })).resumo
    expect(r).toMatch(/no arquivo(, \d+ pedem? atenção)?\. \S/)
    expect(r).toContain('escondid')
  })
  it('a frase do próximo já termina em ponto: não duplica', () => {
    const r = serie([...mes({ destacadoHa: 10 }), ...mes({ mesNum: 2 })]).resumo
    expect(r).toMatch(/pode sair (agora|em [\d/]+)\. \S/)
    expect(r).not.toContain('..')
    expect(r).toContain('escondid')
  })
})

describe('T2h: comando com lacuna e anúncio do Copiar', () => {
  const OUT = mesCom({}).linha.month
  const NOTA = 'Troque o que está entre < e > antes de rodar.'
  it.each([['e-mail desconhecido', () => serie(mes({}), [OUT], null)], ['mês desconhecido', () => {
    const p = paginaVazia({ meses: mes({}) })
    p.recuperacao = p.recuperacao.map(r => (r.class === 'serie' ? { ...r, diff_rows: 1 } : r))
    return montarPagina(p, { arquivoLigado: true, quem: { administra: true, email: 'a@b.co' } }).tipos.find(t => t.tipo === 'serie')!
  }]])('%s: sem Copiar e com a nota', (_, cartao) => {
    const { container } = render(<CartaoDoTipoView cartao={cartao()} />)
    const d = container.querySelector('.arq-cmdt')!
    expect(d.querySelector('code')!.textContent).toContain('<')
    expect(d.querySelector('button')).toBeNull()
    expect(d.textContent).toContain(NOTA)
  })
  it('comando completo: Copiar, sem nota, e o resultado é anunciado', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.resolve() } })
    const { container } = render(<CartaoDoTipoView cartao={serie(mes({}), [OUT])} />)
    const d = container.querySelector('.arq-cmdt')!
    expect(d.textContent).not.toContain(NOTA)
    const status = d.querySelector('[role="status"]')!
    expect(status.textContent).toBe('')
    fireEvent.click(d.querySelector('button')!)
    await waitFor(() => expect(status.textContent).toBe('Copiado'))
  })
})
