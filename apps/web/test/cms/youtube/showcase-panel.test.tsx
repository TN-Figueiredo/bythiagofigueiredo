// @vitest-environment jsdom
// T18: o bloco "Canal no site público" (mockup 01-bloco-vitrine, r2.1). A action chega por prop; nada é importado do servidor.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'

vi.mock('next/link', () => ({ default: ({ children, href, ...r }: { children: React.ReactNode; href: string }) => <a href={href} {...r}>{children}</a> }))

import { SiteAdminProvider } from '@/lib/cms/site-admin-context'
import { ShowcasePanel, ShowcaseLoadError, type ShowcaseChannel } from '@/app/cms/(authed)/youtube/_components/showcase-panel'

afterEach(cleanup)

const ch = (o: Partial<ShowcaseChannel> & { id: string }): ShowcaseChannel => ({
  locale: 'pt', handle: '@x', name: 'X', thumbnailUrl: null, subscriberCount: 12_400, publicVideoCount: 87, synced: true,
  syncEnabled: true, oauthConnected: true, showcase: false, ...o,
})
const PT_A = ch({ id: 'pt-a', handle: '@tnfigueiredotv', name: 'TF', showcase: true })
const PT_B = ch({ id: 'pt-b', handle: '@canalnovo', name: 'Novo', publicVideoCount: 12, oauthConnected: false })
const EN_A = ch({ id: 'en-a', locale: 'en', handle: '@bythiagofigueiredo', name: 'BT', subscriberCount: 3100, publicVideoCount: 24, showcase: true })

type Props = Partial<React.ComponentProps<typeof ShowcasePanel>>
function setup(channels: ShowcaseChannel[], p: Props = {}, admin = true) {
  const onSet = p.onSetShowcase ?? vi.fn(async () => ({ ok: true as const }))
  const onChanged = p.onChanged ?? vi.fn()
  render(
    <SiteAdminProvider value={admin}>
      <ShowcasePanel channels={channels} onSetShowcase={onSet} onChanged={onChanged} onAddChannel={p.onAddChannel ?? vi.fn()} />
    </SiteAdminProvider>,
  )
  return { onSet, onChanged }
}
const rowOf = (lang: string) => screen.getByTestId(`showcase-row-${lang}`)
const open = (lang: string, name: RegExp = /^(Trocar|Escolher)$/) => fireEvent.click(within(rowOf(lang)).getByRole('button', { name }))
const pick = (re: RegExp) => fireEvent.click(screen.getByRole('radio', { name: re }))

describe('ShowcasePanel', () => {
  it('idioma sem vitrine mostra o aviso e Escolher', () => {
    setup([PT_B, EN_A])
    expect(within(rowOf('pt')).getByText('Nenhum canal escolhido: a home em português fica sem vídeos.')).toBeTruthy()
    expect(within(rowOf('pt')).getByRole('button', { name: 'Escolher' })).toBeTruthy()
    expect(screen.getByText('1 de 2 idiomas com vitrine')).toBeTruthy()
  })

  it('lista só canais do idioma + Nenhum (Nenhum só quando há vitrine atual)', () => {
    setup([PT_A, PT_B, EN_A])
    open('pt')
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(3)
    expect(screen.getByRole('radio', { name: /@tnfigueiredotv/ })).toBeTruthy()
    expect(screen.getByRole('radio', { name: /@canalnovo/ })).toBeTruthy()
    expect(screen.queryByRole('radio', { name: /@bythiagofigueiredo/ })).toBeNull()
    expect(screen.getByRole('radio', { name: /Nenhum/ })).toBeTruthy()
  })

  it('sem vitrine atual a lista não traz Nenhum', () => {
    setup([ch({ id: 'pt-b', handle: '@canalnovo' })])
    open('pt')
    expect(screen.queryByRole('radio', { name: /Nenhum/ })).toBeNull()
  })

  it('rótulo Atual na opção atual e Confirmar desabilitado com o motivo quando a escolha é a atual', () => {
    setup([PT_A, PT_B])
    open('pt')
    expect(within(screen.getByRole('radio', { name: /@tnfigueiredotv/ }).closest('label')!).getByText('Atual')).toBeTruthy()
    const confirmar = screen.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement
    expect(confirmar.disabled).toBe(true)
    expect(screen.getByText('Escolha outro canal para trocar.')).toBeTruthy()
  })

  it('confirmação com @novo e @antigo; Confirmar chama a action com idioma e canal', async () => {
    const { onSet, onChanged } = setup([PT_A, PT_B])
    open('pt'); pick(/@canalnovo/)
    expect(screen.getByText('A home em português passa a mostrar @canalnovo no lugar de @tnfigueiredotv.')).toBeTruthy()
    expect(screen.getByText(/Os vídeos de @tnfigueiredotv saem do site, mas continuam no CMS\./)).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })) })
    expect(onSet).toHaveBeenCalledWith({ locale: 'pt', channelId: 'pt-b' })
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('Escolher (sem vitrine antes): frase sem @antigo', () => {
    setup([PT_B])
    open('pt'); pick(/@canalnovo/)
    expect(screen.getByText('A home em português passa a mostrar @canalnovo.')).toBeTruthy()
  })

  it('Nenhum: passa channelId null e a frase de saída', async () => {
    const { onSet } = setup([PT_A, PT_B])
    open('pt'); pick(/Nenhum/)
    expect(screen.getByText('A home em português fica sem vídeos.')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })) })
    expect(onSet).toHaveBeenCalledWith({ locale: 'pt', channelId: null })
  })

  it('canal com 0 público mostra o aviso na linha e dentro da confirmação', () => {
    setup([ch({ ...EN_A, publicVideoCount: 0 }), PT_A])
    expect(within(rowOf('en')).getByText('A home em EN vai ficar vazia até o primeiro vídeo público.')).toBeTruthy()
    cleanup()
    setup([PT_A, ch({ id: 'pt-z', handle: '@vazio', publicVideoCount: 0 })])
    open('pt'); pick(/@vazio/)
    expect(screen.getByText('A home em PT vai ficar vazia até o primeiro vídeo público.')).toBeTruthy()
  })

  it('canal nunca sincronizado mostra "ainda não sincronizado", nunca "0 vídeos públicos"', () => {
    setup([PT_A, ch({ id: 'pt-n', handle: '@virgem', synced: false, publicVideoCount: 0 })])
    open('pt')
    const opt = screen.getByRole('radio', { name: /@virgem/ }).closest('label')!
    expect(within(opt).getByText('ainda não sincronizado')).toBeTruthy()
    expect(within(opt).queryByText(/vídeos públicos/)).toBeNull()
    pick(/@virgem/)
    expect(screen.queryByText(/vai ficar vazia/)).toBeNull()
  })

  it('sync_enabled=false: opção com o rótulo, Confirmar desabilitado, frase exata e dica', () => {
    setup([PT_A, ch({ id: 'pt-off', handle: '@parado', syncEnabled: false })])
    open('pt'); pick(/@parado/)
    expect(screen.getByText('Sincronização desligada')).toBeTruthy()
    expect(screen.getByText('Ligue a sincronização do canal antes de torná-lo vitrine.')).toBeTruthy()
    expect(screen.getByText('Confirmar fica disponível com a sincronização ligada.')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('vitrine atual com sync desligado: aviso persistente na linha', () => {
    setup([ch({ ...PT_A, syncEnabled: false }), EN_A])
    expect(within(rowOf('pt')).getByText('Canal vitrine com sincronização desligada: os vídeos não são atualizados.')).toBeTruthy()
    expect(within(rowOf('pt')).getByRole('link', { name: 'Ligar a sincronização em Configurar' })).toBeTruthy()
  })

  it('sem canal no idioma mostra o link de adicionar', () => {
    const onAddChannel = vi.fn()
    setup([EN_A], { onAddChannel })
    expect(within(rowOf('pt')).getByText('Nenhum canal em PT.')).toBeTruthy()
    fireEvent.click(within(rowOf('pt')).getByText('Adicione um canal'))
    expect(onAddChannel).toHaveBeenCalledTimes(1)
  })

  it('erros da action: frase no cartão, Recarregar a página no 23505; picker fecha', async () => {
    const onSet = vi.fn(async () => ({ ok: false as const, error: 'Outra troca aconteceu agora; recarregue a página.' }))
    setup([PT_A, PT_B], { onSetShowcase: onSet })
    open('pt'); pick(/@canalnovo/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })) })
    const alert = screen.getByRole('alert')
    expect(within(alert).getByText('Outra troca aconteceu agora; recarregue a página.')).toBeTruthy()
    expect(within(alert).getByRole('button', { name: 'Recarregar a página' })).toBeTruthy()
    expect(screen.queryByRole('radio')).toBeNull()
  })

  it('erro de sync recusado pela action traz o link Configurar', async () => {
    const onSet = vi.fn(async () => ({ ok: false as const, error: 'Ligue a sincronização do canal antes de torná-lo vitrine.' }))
    setup([PT_A, PT_B], { onSetShowcase: onSet })
    open('pt'); pick(/@canalnovo/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })) })
    expect(within(screen.getByRole('alert')).getByRole('link', { name: 'Configurar' })).toBeTruthy()
  })

  it('action que lança: nada mudou, a escolha fica marcada e vira Tentar de novo', async () => {
    const onSet = vi.fn(async () => { throw new Error('rede') })
    const { onChanged } = setup([PT_A, PT_B], { onSetShowcase: onSet })
    open('pt'); pick(/@canalnovo/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })) })
    expect(screen.getByText('Não deu para trocar o canal. Nada mudou. Tente de novo.')).toBeTruthy()
    expect((screen.getByRole('radio', { name: /@canalnovo/ }) as HTMLInputElement).checked).toBe(true)
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy()
    expect(onChanged).not.toHaveBeenCalled()
  })

  it('depois do erro de rede o foco vai à mensagem de erro (tabIndex -1), não ao body', async () => {
    const onSet = vi.fn(async () => { throw new Error('rede') })
    setup([PT_A, PT_B], { onSetShowcase: onSet })
    open('pt'); pick(/@canalnovo/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })) })
    const alert = screen.getByRole('alert')
    expect(alert.getAttribute('tabindex')).toBe('-1')
    expect(document.activeElement).toBe(alert)
    expect(document.activeElement).not.toBe(document.body)
  })

  it('salvando: Confirmar vira "Salvando @canalnovo…" e Trocar fica desabilitado', async () => {
    let done: (v: { ok: true }) => void = () => {}
    const onSet = vi.fn(() => new Promise<{ ok: true }>(r => { done = r }))
    setup([PT_A, PT_B], { onSetShowcase: onSet })
    open('pt'); pick(/@canalnovo/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })) })
    expect(screen.getByText('Salvando @canalnovo…')).toBeTruthy()
    expect((within(rowOf('pt')).getByRole('button', { name: 'Trocar' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { done({ ok: true }) })
  })

  it('sucesso de canal nunca sincronizado: frase com os 30 minutos e foco volta ao Trocar', async () => {
    setup([PT_A, ch({ id: 'pt-n', handle: '@canalnovo', synced: false, publicVideoCount: 0 })])
    open('pt'); pick(/@canalnovo/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })) })
    expect(screen.getByText(/A home em português mostra @canalnovo\. Os vídeos dele chegam à home em até 30 minutos\./)).toBeTruthy()
    expect(document.activeElement).toBe(within(rowOf('pt')).getByRole('button', { name: 'Trocar' }))
  })

  it('sucesso de canal já sincronizado: só a 1ª frase', async () => {
    setup([PT_A, PT_B])
    open('pt'); pick(/@canalnovo/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })) })
    expect(screen.queryByText(/30 minutos/)).toBeNull()
    expect(screen.getByText(/A home em português mostra @canalnovo\./)).toBeTruthy()
  })

  it('Cancelar fecha a lista e devolve o foco ao botão', () => {
    setup([PT_A, PT_B])
    open('pt')
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('radio')).toBeNull()
    expect(document.activeElement).toBe(within(rowOf('pt')).getByRole('button', { name: 'Trocar' }))
  })

  it('quem não administra: sem botões e com a nota', () => {
    setup([PT_A, EN_A], {}, false)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByRole('note').textContent).toBe('Só quem administra o site pode trocar o canal do site público.')
  })

  it('handle longo: nome completo no title', () => {
    const longo = '@um-nome-de-canal-muito-muito-comprido-que-nao-cabe-na-linha-do-cartao-nem-em-360px'
    setup([ch({ ...PT_A, handle: longo }), EN_A])
    expect(within(rowOf('pt')).getByTitle(longo)).toBeTruthy()
  })

  it('o chip de idioma não usa a classe .chip (colide com o filtro)', () => {
    setup([PT_A, EN_A])
    expect(document.querySelector('.chip')).toBeNull()
  })
})

describe('estados de carga', () => {
  it('erro de carga com Tentar de novo', () => {
    const onRetry = vi.fn()
    render(<ShowcaseLoadError onRetry={onRetry} />)
    expect(screen.getByRole('alert').textContent).toContain('Não deu para carregar os canais. Tente de novo.')
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})

describe('T18: consertos da revisão (I-1, M-1, M-2, plural, Esc, sync off)', () => {
  function mount(channels: ShowcaseChannel[], onSet = vi.fn(async () => ({ ok: true as const }))) {
    const tree = (c: ShowcaseChannel[]) => (
      <SiteAdminProvider value>
        <ShowcasePanel channels={c} onSetShowcase={onSet} onChanged={vi.fn()} onAddChannel={vi.fn()} />
      </SiteAdminProvider>
    )
    const r = render(tree(channels))
    return { ...r, again: (c: ShowcaseChannel[]) => r.rerender(tree(c)), onSet }
  }

  it('I-1: re-render do pai com array novo de conteúdo velho mantém a troca confirmada', async () => {
    const m = mount([PT_A, PT_B, EN_A])
    open('pt'); pick(/@canalnovo/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })) })
    expect(within(rowOf('pt')).getByText('@canalnovo')).toBeTruthy()
    m.again([{ ...PT_A }, { ...PT_B }, { ...EN_A }])
    expect(within(rowOf('pt')).getByText('@canalnovo')).toBeTruthy()
  })

  it('I-1: quando o servidor já devolve a troca, a linha segue certa e o override cai', async () => {
    const m = mount([PT_A, PT_B, EN_A])
    open('pt'); pick(/@canalnovo/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })) })
    m.again([{ ...PT_A, showcase: false }, { ...PT_B, showcase: true }, EN_A])
    expect(within(rowOf('pt')).getByText('@canalnovo')).toBeTruthy()
    // sem override: uma nova leitura do servidor com outra vitrine passa a valer
    m.again([{ ...PT_A, showcase: true }, { ...PT_B, showcase: false }, EN_A])
    expect(within(rowOf('pt')).getByText('@tnfigueiredotv')).toBeTruthy()
  })

  it('plural: "1 vídeo público" no singular, também na lista', () => {
    setup([PT_A, ch({ id: 'pt-um', handle: '@umsó', publicVideoCount: 1 })])
    open('pt')
    const opt = screen.getByRole('radio', { name: /@umsó/ }).closest('label')!
    expect(opt.textContent).toContain('1 vídeo público')
    expect(opt.textContent).not.toContain('vídeos públicos')
  })

  it('sync off: ao marcar a opção aparece a frase e o link Configurar com a âncora do canal', () => {
    setup([PT_A, ch({ id: 'pt-off', handle: '@parado', syncEnabled: false })])
    open('pt'); pick(/@parado/)
    const msg = screen.getByText('Ligue a sincronização do canal antes de torná-lo vitrine.').closest('.sc-msg') as HTMLElement
    expect(within(msg).getByRole('link', { name: 'Configurar' }).getAttribute('href')).toBe('/cms/youtube#channel-pt-off')
  })

  it('Esc com o foco num rádio fecha a lista e devolve o foco ao Trocar', () => {
    setup([PT_A, PT_B])
    open('pt')
    const radio = screen.getByRole('radio', { name: /@canalnovo/ })
    radio.focus()
    fireEvent.keyDown(radio, { key: 'Escape' })
    expect(screen.queryByRole('radio')).toBeNull()
    expect(document.activeElement).toBe(within(rowOf('pt')).getByRole('button', { name: 'Trocar' }))
  })

  it('M-1: com o PT salvando, o Trocar do EN fica desabilitado', async () => {
    let done: (v: { ok: true }) => void = () => {}
    const onSet = vi.fn(() => new Promise<{ ok: true }>(r => { done = r }))
    setup([PT_A, PT_B, EN_A, ch({ id: 'en-b', locale: 'en', handle: '@outro' })], { onSetShowcase: onSet })
    open('pt'); pick(/@canalnovo/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })) })
    expect((within(rowOf('en')).getByRole('button', { name: 'Trocar' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { done({ ok: true }) })
  })

  it('M-2: o Configurar do erro devolvido pela action leva à âncora do canal', async () => {
    const onSet = vi.fn(async () => ({ ok: false as const, error: 'Ligue a sincronização do canal antes de torná-lo vitrine.' }))
    setup([PT_A, PT_B], { onSetShowcase: onSet })
    open('pt'); pick(/@canalnovo/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar' })) })
    expect(within(screen.getByRole('alert')).getByRole('link', { name: 'Configurar' }).getAttribute('href')).toBe('/cms/youtube#channel-pt-b')
  })
})
