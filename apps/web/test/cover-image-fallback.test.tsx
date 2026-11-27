// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import { CoverImage } from '../src/app/(public)/components/CoverImage'

describe('CoverImage', () => {
  it('imagem nula não desenha nada (gradiente do pai fica à mostra)', () => {
    const { container } = render(<CoverImage src={null} sizes="100vw" />)
    expect(container.querySelector('img')).toBeNull()
  })

  it('renderiza a imagem com alt vazio', () => {
    const { container } = render(<CoverImage src="https://b/x.webp" sizes="100vw" />)
    const img = container.querySelector('img')
    expect(img).not.toBeNull()
    expect(img?.getAttribute('alt')).toBe('')
  })

  it('onError remove a imagem quebrada (sem texto alt sobreposto)', () => {
    const { container } = render(<CoverImage src="https://b/404.webp" sizes="100vw" />)
    const img = container.querySelector('img') as HTMLImageElement
    fireEvent.error(img)
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toBe('')
  })
})
