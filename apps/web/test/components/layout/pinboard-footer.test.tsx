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
    })
  })

  it('não traz Anuncie nem Também em inglês', () => {
    const { container } = render(<PinboardFooter locale="pt-BR" t={t} />)
    expect(container.textContent).not.toMatch(/Anuncie|Também em inglês/)
  })
})
