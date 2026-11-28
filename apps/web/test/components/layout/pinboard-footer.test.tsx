import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { PinboardFooter } from '../../../src/app/(public)/components/PinboardFooter'

const t = {
  'footer.tagline': 'tag',
  'footer.blog': 'Blog',
  'footer.newsletters': 'Newsletters',
  'footer.contact': 'Contato',
  'footer.copyright': '© {year}',
  'footer.madeIn': 'feito',
}

describe('PinboardFooter', () => {
  it('todos os links têm alvo mínimo de 44 px', () => {
    const { container } = render(<PinboardFooter locale="pt-BR" t={t} />)
    const links = container.querySelectorAll('nav a')
    expect(links.length).toBe(8)
    links.forEach((a) => {
      expect(a.className).toContain('min-h-[44px]')
      expect(a.className).toContain('inline-flex')
      expect(a.className).toContain('items-center')
      expect(a.className).toContain('min-w-[44px]')
      expect(a.className).toContain('justify-center')
    })
  })

  it('sem espaço vertical extra entre linhas de links', () => {
    const { container } = render(<PinboardFooter locale="pt-BR" t={t} />)
    const nav = container.querySelector('nav')!
    expect(nav.className).toContain('gap-y-0')
    expect(nav.className).not.toContain('gap-y-2')
  })

  it('não traz Anuncie nem Também em inglês', () => {
    const { container } = render(<PinboardFooter locale="pt-BR" t={t} />)
    expect(container.textContent).not.toMatch(/Anuncie|Também em inglês/)
  })
})
