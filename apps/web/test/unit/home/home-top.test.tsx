// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { HomeTop } from '../../../src/app/(public)/components/home/home-top'

const t: Record<string, string> = {
  'home.v2.hero.title1': 'Construindo em público.',
  'home.v2.hero.title2': 'Aprendendo em voz alta.',
  'home.v2.top.lead': 'Viagem, idiomas e IA.',
  'home.v2.portrait.name': 'Thiago Figueiredo',
}

describe('HomeTop', () => {
  it('um h1 com duas frases em span, parágrafo, foto e nenhum formulário', () => {
    const { container } = render(<HomeTop t={t} />)
    expect(container.querySelectorAll('h1')).toHaveLength(1)
    const spans = container.querySelectorAll('h1 > span')
    expect(Array.from(spans).map((s) => s.textContent)).toEqual(['Construindo em público.', 'Aprendendo em voz alta.'])
    expect(container.querySelector('p')?.textContent).toBe('Viagem, idiomas e IA.')
    const img = container.querySelector('img')!
    expect(img.getAttribute('alt')).toBe('Thiago Figueiredo')
    expect(img.getAttribute('src')).toContain('profile.png')
    expect(container.querySelector('form')).toBeNull()
  })
})
