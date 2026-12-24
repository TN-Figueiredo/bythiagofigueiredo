// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MobileNavDrawer } from '../../../src/components/layout/mobile-nav-drawer'

vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response())))

const defaultProps = {
  locale: 'pt-BR' as const,
  currentTheme: 'dark' as const,
  current: 'home' as const,
  variant: 'full' as const,
  ctas: 'home' as const,
  t: {
    'nav.home': 'Início',
    'nav.blog': 'Escritos',
    'nav.youtube': 'YouTube',
    'nav.newsletters': 'Newsletters',
    'nav.about': 'Sobre',
    'nav.contact': 'Contato',
    'header.subscribe': 'Inscrever no YouTube',
    'header.newsletter': 'Receber newsletter',
  },
}

describe('MobileNavDrawer', () => {
  it('não move o foco no primeiro render', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    expect(document.activeElement).toBe(document.body)
  })

  it('agrupa toggle e menu sem gap (cabe em 320 px)', () => {
    const { container } = render(<MobileNavDrawer {...defaultProps} />)
    const group = container.querySelector('div.min-\\[1120px\\]\\:hidden') as HTMLElement
    expect(group.className).toContain('gap-0')
    expect(group.className).not.toContain('gap-2')
  })

  it('renders hamburger button', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    const btn = screen.getByLabelText('Open menu')
    expect(btn).toBeTruthy()
  })

  it('hamburger button has aria-expanded=false initially', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    const btn = screen.getByLabelText('Open menu')
    expect(btn.getAttribute('aria-expanded')).toBe('false')
  })

  it('opens drawer on hamburger click', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    expect(screen.getByLabelText('Close menu')).toBeTruthy()
  })

  it('shows all full nav items when open', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    expect(screen.getByText('Início')).toBeTruthy()
    expect(screen.getByText('Escritos')).toBeTruthy()
    expect(screen.getByText('Sobre')).toBeTruthy()
    expect(screen.getByText('Contato')).toBeTruthy()
  })

  it('shows reduced nav items in reduced variant', () => {
    render(<MobileNavDrawer {...defaultProps} variant="reduced" />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    expect(screen.getByText('Início')).toBeTruthy()
    expect(screen.queryByText('Contato')).toBeNull()
  })

  it('marks active item with data-active', () => {
    const { container } = render(<MobileNavDrawer {...defaultProps} />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    const activeItem = container.querySelector('[data-active="true"]')
    expect(activeItem).toBeTruthy()
    expect(activeItem!.textContent).toBe('Início')
  })

  it('shows tagline in drawer', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    expect(screen.getByText('— blog + canal —')).toBeTruthy()
  })

  it('closes on close button click', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    fireEvent.click(screen.getByLabelText('Close menu'))
    expect(screen.getByLabelText('Open menu')).toBeTruthy()
  })

  it('botão do menu aponta para o painel via aria-controls', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    const btn = screen.getByLabelText('Open menu')
    const id = btn.getAttribute('aria-controls')
    expect(id).toBeTruthy()
    fireEvent.click(btn)
    expect(screen.getByRole('dialog').id).toBe(id)
    expect(screen.getByLabelText('Open menu').getAttribute('aria-expanded')).toBe('true')
  })

  it('Esc fecha o painel e devolve o foco ao botão', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    const btn = screen.getByLabelText('Open menu')
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(btn)
  })

  it('fechar pelo botão devolve o foco ao botão do menu', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    fireEvent.click(screen.getByLabelText('Close menu'))
    expect(document.activeElement).toBe(screen.getByLabelText('Open menu'))
  })

  it('alvos de 44 px: menu, fechar e tema', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    const open = screen.getByLabelText('Open menu')
    expect(open.style.width).toBe('44px')
    expect(open.style.height).toBe('44px')
    expect(screen.getByLabelText('Switch to light mode').style.width).toBe('44px')
    fireEvent.click(open)
    const close = screen.getByLabelText('Close menu')
    expect(close.style.width).toBe('44px')
    expect(close.style.height).toBe('44px')
  })

  it('linha do botão fechar: padding só por classe, para o de 320 px valer', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    const row = screen.getByLabelText('Close menu').parentElement as HTMLElement
    expect(row.style.padding).toBe('')
    expect(row.style.paddingLeft).toBe('')
    expect(row.style.paddingRight).toBe('')
    expect(row.style.marginTop).toBe('44px')
    expect(row.className.split(' ')).toEqual(['pl-7', 'pr-1.5', 'min-[360px]:pr-7'])
  })

  it('ao abrir, o foco entra na gaveta (botão fechar)', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    const btn = screen.getByLabelText('Open menu')
    btn.focus()
    fireEvent.click(btn)
    expect(document.activeElement).toBe(screen.getByLabelText('Close menu'))
  })

  it('Tab e Shift+Tab não saem da gaveta', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    const focusable = screen.getByRole('dialog').querySelectorAll<HTMLElement>('a[href], button')
    const first = focusable[0]!
    const last = focusable[focusable.length - 1]!
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(first)
  })

  it('fechar por link interno fecha a gaveta e devolve o foco ao botão do menu', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    const btn = screen.getByLabelText('Open menu')
    fireEvent.click(btn)
    const link = screen.getByRole('dialog').querySelector<HTMLAnchorElement>('nav a:not([target])')!
    link.focus()
    fireEvent.click(link)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(btn)
  })

  it('nenhum link do menu herda opacidade reduzida', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    const links = screen.getByRole('dialog').querySelectorAll<HTMLElement>('nav a')
    expect(links.length).toBeGreaterThan(0)
    for (const link of links) {
      for (let el: HTMLElement | null = link; el; el = el.parentElement) {
        expect(el.style.opacity).toBe('')
      }
    }
  })

  it('a divisória de cada item continua discreta e fora da leitura', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    for (const link of screen.getByRole('dialog').querySelectorAll('nav a')) {
      const line = link.nextElementSibling as HTMLElement
      expect(line.getAttribute('aria-hidden')).toBe('true')
      expect(line.style.height).toBe('1px')
      expect(line.style.background).toBe('var(--pb-line)')
      expect(line.style.opacity).toBe('0.15')
    }
  })

  it('voltar no navegador fecha a gaveta e libera a rolagem', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    expect(document.body.style.overflow).toBe('hidden')
    fireEvent.popState(window)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.body.style.overflow).toBe('')
  })

  it('passar para a largura do menu do computador fecha a gaveta e libera a rolagem', () => {
    let onChange: ((e: { matches: boolean }) => void) | undefined
    const removeEventListener = vi.fn()
    const matchMedia = vi.fn(() => ({
      addEventListener: (_: string, fn: (e: { matches: boolean }) => void) => { onChange = fn },
      removeEventListener,
    }))
    vi.stubGlobal('matchMedia', matchMedia)
    render(<MobileNavDrawer {...defaultProps} />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    expect(matchMedia).toHaveBeenCalledWith('(min-width: 1120px)')

    act(() => onChange!({ matches: false }))
    expect(screen.getByRole('dialog')).toBeTruthy()

    act(() => onChange!({ matches: true }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.body.style.overflow).toBe('')
    expect(removeEventListener).toHaveBeenCalledWith('change', onChange)
  })

  it('fechar por largura põe o foco no link da marca, não no botão escondido', () => {
    let onChange: ((e: { matches: boolean }) => void) | undefined
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      matches: true,
      addEventListener: (_: string, fn: (e: { matches: boolean }) => void) => { onChange = fn },
      removeEventListener: vi.fn(),
    })))
    render(<header><a href="/">marca</a><MobileNavDrawer {...defaultProps} /></header>)
    fireEvent.click(screen.getByLabelText('Open menu'))
    act(() => onChange!({ matches: true }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByText('marca'))
    vi.stubGlobal('matchMedia', undefined)
  })

  it('voltar pelo bfcache fecha a gaveta e libera a rolagem', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    const e = new Event('pageshow'); Object.defineProperty(e, 'persisted', { value: true }); act(() => { window.dispatchEvent(e) })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.body.style.overflow).toBe('')
  })

  it('desmontar aberta remove o ouvinte e libera a rolagem', () => {
    const spy = vi.spyOn(window, 'removeEventListener')
    const { unmount } = render(<MobileNavDrawer {...defaultProps} />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    unmount()
    expect(spy).toHaveBeenCalledWith('popstate', expect.any(Function))
    expect(document.body.style.overflow).toBe('')
    spy.mockRestore()
  })
})
