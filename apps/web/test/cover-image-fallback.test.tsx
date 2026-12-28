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

  const shown = (c: HTMLElement) => {
    const src = c.querySelector('img')?.getAttribute('src')
    return src ? decodeURIComponent(src) : null
  }

  it('src falha: mostra o fallbackSrc', () => {
    const { container } = render(<CoverImage src="https://b/404.webp" fallbackSrc="https://b/ok.webp" sizes="100vw" />)
    fireEvent.error(container.querySelector('img')!)
    expect(shown(container)).toContain('https://b/ok.webp')
  })

  it('src e fallbackSrc falham: não desenha nada', () => {
    const { container } = render(<CoverImage src="https://b/404.webp" fallbackSrc="https://b/405.webp" sizes="100vw" />)
    fireEvent.error(container.querySelector('img')!)
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toBe('')
  })

  it('src nulo: vai direto no fallbackSrc', () => {
    const { container } = render(<CoverImage src={null} fallbackSrc="https://b/ok.webp" sizes="100vw" />)
    expect(shown(container)).toContain('https://b/ok.webp')
  })

  it('fallbackSrc igual ao src não é tentado de novo', () => {
    const { container } = render(<CoverImage src="https://b/404.webp" fallbackSrc="https://b/404.webp" sizes="100vw" />)
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toBeNull()
  })

  it('src que muda recomeça do zero', () => {
    const { container, rerender } = render(<CoverImage src="https://b/404.webp" sizes="100vw" />)
    fireEvent.error(container.querySelector('img')!)
    rerender(<CoverImage src="https://b/novo.webp" sizes="100vw" />)
    expect(shown(container)).toContain('https://b/novo.webp')
    rerender(<CoverImage src="https://b/404.webp" sizes="100vw" />)
    expect(shown(container)).toContain('https://b/404.webp')
  })
})
