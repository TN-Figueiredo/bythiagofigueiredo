// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import { CoverImage } from '../../../src/components/blog/cover-image'

describe('blog CoverImage (página do post): substituto', () => {
  it('renderiza a imagem com o alt', () => {
    const { container } = render(<CoverImage src="https://b/x.webp" alt="Título do post" />)
    expect(container.querySelector('img')?.getAttribute('alt')).toBe('Título do post')
  })

  it('onError esconde a imagem quebrada e mantém o quadro (fundo à mostra)', () => {
    const { container } = render(<CoverImage src="https://b/404.webp" alt="Título do post" />)
    fireEvent.error(container.querySelector('img') as HTMLImageElement)
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('.bg-\\[--pb-paper\\]')).not.toBeNull()
    expect(container.textContent).not.toContain('Título do post')
  })
})
