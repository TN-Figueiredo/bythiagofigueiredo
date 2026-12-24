import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

let mockPathname = '/'
vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
}))

import { TopStrip } from '../../../src/components/layout/top-strip'

describe('TopStrip', () => {
  it('renders language pill with PT and EN buttons', () => {
    mockPathname = '/'
    render(<TopStrip />)
    expect(screen.getByText('PT')).toBeTruthy()
    expect(screen.getByText('EN')).toBeTruthy()
  })

  it('marks PT active when pathname starts with /pt', () => {
    mockPathname = '/pt/privacy'
    const { container } = render(<TopStrip />)
    const activeBtn = container.querySelector('[data-active="true"]')
    expect(activeBtn).toBeTruthy()
    expect(activeBtn!.textContent).toBe('PT')
  })

  it('marks EN active when pathname has no /pt prefix', () => {
    mockPathname = '/privacy'
    const { container } = render(<TopStrip />)
    const activeBtn = container.querySelector('[data-active="true"]')
    expect(activeBtn).toBeTruthy()
    expect(activeBtn!.textContent).toBe('EN')
  })

  it('preserves path for static pages (privacy, contact, etc.)', () => {
    mockPathname = '/privacy'
    render(<TopStrip />)
    const ptLink = screen.getByText('PT').closest('a')
    expect(ptLink!.getAttribute('href')).toBe('/pt/privacy')
  })

  it('EN link preserves path for static pages', () => {
    mockPathname = '/pt/contact'
    render(<TopStrip />)
    const enLink = screen.getByText('EN').closest('a')
    expect(enLink!.getAttribute('href')).toBe('/contact')
  })

  it('falls back to home for content paths (blog posts)', () => {
    mockPathname = '/blog/my-post'
    render(<TopStrip />)
    const ptLink = screen.getByText('PT').closest('a')
    expect(ptLink!.getAttribute('href')).toBe('/pt')
  })

  it('falls back to home for PT content paths', () => {
    mockPathname = '/pt/blog/meu-post'
    render(<TopStrip />)
    const enLink = screen.getByText('EN').closest('a')
    expect(enLink!.getAttribute('href')).toBe('/')
  })

  it('falls back to home for campaign paths', () => {
    mockPathname = '/pt/campaigns/minha-campanha'
    render(<TopStrip />)
    const enLink = screen.getByText('EN').closest('a')
    expect(enLink!.getAttribute('href')).toBe('/')
  })

  it('EN link goes to / when stripping /pt from root', () => {
    mockPathname = '/pt'
    render(<TopStrip />)
    const enLink = screen.getByText('EN').closest('a')
    expect(enLink!.getAttribute('href')).toBe('/')
  })

  it('PT link from home goes to /pt', () => {
    mockPathname = '/'
    render(<TopStrip />)
    const ptLink = screen.getByText('PT').closest('a')
    expect(ptLink!.getAttribute('href')).toBe('/pt')
  })

  it('has fixed positioning', () => {
    mockPathname = '/'
    const { container } = render(<TopStrip />)
    const strip = container.firstElementChild as HTMLElement
    expect(strip.style.position).toBe('fixed')
  })

  it('has lang-pill testid', () => {
    mockPathname = '/'
    const { container } = render(<TopStrip />)
    const pill = container.querySelector('[data-testid="lang-pill"]')
    expect(pill).toBeTruthy()
  })

  it('a faixa deixa o padding lateral para as classes (inline venceria o breakpoint)', () => {
    mockPathname = '/'
    const { container } = render(<TopStrip />)
    const strip = container.firstElementChild as HTMLElement
    expect(strip.style.padding).toBe('')
    expect(strip.style.paddingLeft).toBe('')
    expect(strip.style.paddingRight).toBe('')
    expect(strip.className.split(' ')).toEqual(
      expect.arrayContaining(['top-strip-bar', 'pl-7', 'pr-[18px]', 'min-[360px]:pr-7']),
    )
  })

  it('faixa e pílula usam as variáveis próprias', () => {
    mockPathname = '/'
    const { container } = render(<TopStrip />)
    const strip = container.firstElementChild as HTMLElement
    expect(strip.style.background).toBe('var(--pb-strip)')
    expect(screen.getByTestId('lang-pill').style.background).toBe('var(--pb-pill)')
  })

  it.each([
    ['/', 'PT', 'pt', 'EN'],
    ['/pt', 'EN', 'en', 'PT'],
  ])('em %s a troca se chama %s e o idioma atual não é link', (path, other, lang, current) => {
    mockPathname = path
    const { container } = render(<TopStrip />)
    const link = screen.getByRole('link', { name: other })
    expect(link.getAttribute('hreflang')).toBe(lang)
    expect(screen.queryByRole('link', { name: current })).toBeNull()
    expect(container.querySelector('[data-active="true"]')!.textContent).toBe(current)
  })

  it.each(['/', '/pt'])('em %s o link inativo tem área de toque ampliada, sem raio', (path) => {
    mockPathname = path
    render(<TopStrip />)
    const { style } = screen.getByRole('link')
    expect(style.borderRadius).toBe('')
    expect(style.opacity).toBe('0.7')
    expect(style.display).toBe('flex')
    expect(style.alignItems).toBe('center')
    expect(style.justifyContent).toBe('center')
    expect(style.minWidth).toBe('44px')
    expect(style.position).toBe('relative')
    expect(style.padding).toBe('13.25px 14.5px 14.25px')
    expect(style.margin).toBe('-9.25px -4.5px -10.25px')
  })

  it('o link de troca recebe foco', () => {
    mockPathname = '/'
    render(<TopStrip />)
    const link = screen.getByRole('link', { name: 'PT' })
    link.focus()
    expect(document.activeElement).toBe(link)
  })
})
