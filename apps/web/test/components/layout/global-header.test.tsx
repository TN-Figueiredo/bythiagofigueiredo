import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { GlobalHeader } from '../../../src/components/layout/global-header'

vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response())))

const defaultT: Record<string, string> = {
  'nav.home': 'Início',
  'nav.writing': 'Escritos',
  'nav.youtube': 'YouTube',
  'nav.newsletters': 'Newsletters',
  'nav.about': 'Sobre',
  'nav.contact': 'Contato',
  'header.subscribe': 'Inscrever no YouTube',
  'header.newsletter': 'Receber newsletter',
}

const defaultProps = {
  locale: 'pt-BR' as const,
  currentTheme: 'dark' as const,
  current: 'home' as const,
  variant: 'full' as const,
  ctas: 'home' as const,
  t: defaultT,
}

describe('GlobalHeader', () => {
  it('renders a header element', () => {
    render(<GlobalHeader {...defaultProps} />)
    expect(document.querySelector('header')).toBeTruthy()
  })

  it('is sticky and positioned below the top strip (top: 44px)', () => {
    const { container } = render(<GlobalHeader {...defaultProps} />)
    const header = container.querySelector('header')!
    expect(header.style.position).toBe('sticky')
    expect(header.style.top).toBe('44px')
  })

  it('mantém o cabeçalho numa linha a 320 px: padding vertical 8 e gap 12/24', () => {
    const { container } = render(<GlobalHeader {...defaultProps} />)
    const inner = container.querySelector('header')!.firstElementChild as HTMLElement
    expect(inner.style.paddingTop).toBe('8px')
    expect(inner.style.paddingBottom).toBe('8px')
    expect(inner.style.gap).toBe('')
    expect(inner.className).toContain('min-[360px]:gap-3')
    expect(inner.className).toContain('md:gap-6')
  })

  it('a 768 px o cabeçalho segue em modo celular (uma linha, 61 px): desktop só a partir de 1120 px', () => {
    const { container } = render(<GlobalHeader {...defaultProps} />)
    const html = container.innerHTML
    expect(html).not.toMatch(/\bmd:(flex|inline-block|hidden)\b/)
    expect(screen.getByLabelText('Main navigation').className).toContain('min-[1120px]:flex')
    expect(screen.getByText('— blog + canal —').className).toContain('min-[1120px]:inline-block')
    expect(container.querySelector('.min-\\[1120px\\]\\:hidden')).toBeTruthy()
    expect(html).not.toMatch(/\blg:/)
    expect(container.querySelector('div.min-\\[1120px\\]\\:flex')).toBeTruthy()
  })

  it('renders the brand wordmark', () => {
    const { container } = render(<GlobalHeader {...defaultProps} />)
    const brand = container.querySelector('[data-testid="brand-wordmark"]')
    expect(brand).toBeTruthy()
  })

  it('wraps brand in a link to home', () => {
    const { container } = render(<GlobalHeader {...defaultProps} />)
    const brandLink = container.querySelector('a[aria-label="by Thiago Figueiredo"]')
    expect(brandLink).toBeTruthy()
    expect(brandLink!.getAttribute('href')).toBe('/pt')
  })

  it('shows tagline', () => {
    render(<GlobalHeader {...defaultProps} />)
    expect(screen.getByText('— blog + canal —')).toBeTruthy()
  })

  it('renders desktop nav with main navigation label', () => {
    render(<GlobalHeader {...defaultProps} />)
    const nav = screen.getByLabelText('Main navigation')
    expect(nav).toBeTruthy()
  })

  it('renders 6 nav items in full variant', () => {
    render(<GlobalHeader {...defaultProps} />)
    const nav = screen.getByLabelText('Main navigation')
    const links = nav.querySelectorAll('a')
    expect(links).toHaveLength(6)
  })

  it('renders 5 nav items in reduced variant', () => {
    render(<GlobalHeader {...defaultProps} variant="reduced" />)
    const nav = screen.getByLabelText('Main navigation')
    const links = nav.querySelectorAll('a')
    expect(links).toHaveLength(5)
  })

  it('marks active nav item with data-active', () => {
    const { container } = render(<GlobalHeader {...defaultProps} current="home" />)
    const activeLink = container.querySelector('nav a[data-active="true"]')
    expect(activeLink).toBeTruthy()
    expect(activeLink!.textContent).toBe('Início')
  })

  it('youtube nav link is internal (no external arrow)', () => {
    render(<GlobalHeader {...defaultProps} />)
    const nav = screen.getByLabelText('Main navigation')
    const youtubeLink = Array.from(nav.querySelectorAll('a')).find(a =>
      a.textContent?.includes('YouTube'),
    )
    expect(youtubeLink).toBeTruthy()
    expect(youtubeLink!.getAttribute('target')).not.toBe('_blank')
  })

  it('renders theme toggle', () => {
    render(<GlobalHeader {...defaultProps} />)
    const toggles = screen.getAllByLabelText('Switch to light mode')
    expect(toggles.length).toBeGreaterThanOrEqual(1)
  })

  it('has dashed bottom border', () => {
    const { container } = render(<GlobalHeader {...defaultProps} />)
    const header = container.querySelector('header')!
    const styleAttr = header.getAttribute('style') ?? ''
    expect(styleAttr).toContain('border-bottom')
  })

  it('renders en locale brand link to /', () => {
    const { container } = render(<GlobalHeader {...defaultProps} locale="en" />)
    const brandLink = container.querySelector('a[aria-label="by Thiago Figueiredo"]')
    expect(brandLink!.getAttribute('href')).toBe('/')
  })

  it('link da marca tem alvo mínimo de 44 px', () => {
    render(<GlobalHeader {...defaultProps} />)
    const brand = document.querySelector('header a[aria-label="by Thiago Figueiredo"]')!
    expect(brand.className).toContain('min-h-[44px]')
    expect(brand.className).toContain('inline-flex')
  })

  it('abaixo de 360 px encurta o espaço à direita, sem padding lateral inline', () => {
    const { container } = render(<GlobalHeader {...defaultProps} />)
    const inner = container.querySelector('header')!.firstElementChild as HTMLElement
    expect(inner.style.padding).toBe('')
    expect(inner.style.paddingLeft).toBe('')
    expect(inner.style.paddingRight).toBe('')
    expect(inner.className.split(' ')).toEqual([
      'pl-[18px]', 'pr-1.5', 'gap-2', 'min-[360px]:pr-[18px]', 'min-[360px]:gap-3', 'md:px-7', 'md:gap-6',
    ])
  })
})
