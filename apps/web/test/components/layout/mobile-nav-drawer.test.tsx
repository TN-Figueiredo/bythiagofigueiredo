// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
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

  it('os links do menu ficam legíveis, sem opacidade reduzida em nenhum nível', () => {
    render(<MobileNavDrawer {...defaultProps} />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    const nav = screen.getByRole('navigation', { name: 'Mobile navigation' })
    const links = nav.querySelectorAll('a')
    expect(links.length).toBe(6)
    for (const a of links) {
      for (let el: HTMLElement | null = a; el && el !== nav; el = el.parentElement) expect(el.style.opacity).toBe('')
    }
  })
})
