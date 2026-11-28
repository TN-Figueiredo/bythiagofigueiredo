// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ThemeToggle } from '../../../src/components/layout/theme-toggle'

vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response())))

describe('ThemeToggle', () => {
  it('renders sun icon in dark mode', () => {
    render(<ThemeToggle currentTheme="dark" />)
    expect(screen.getByText('☀')).toBeTruthy()
  })

  it('renders moon icon in light mode', () => {
    render(<ThemeToggle currentTheme="light" />)
    expect(screen.getByText('☾')).toBeTruthy()
  })

  it('has correct aria-label for dark mode', () => {
    render(<ThemeToggle currentTheme="dark" />)
    const btn = screen.getByRole('button')
    expect(btn.getAttribute('aria-label')).toBe('Switch to light mode')
  })

  it('has correct aria-label for light mode', () => {
    render(<ThemeToggle currentTheme="light" />)
    const btn = screen.getByRole('button')
    expect(btn.getAttribute('aria-label')).toBe('Switch to dark mode')
  })

  it('has dashed border styling', () => {
    const { container } = render(<ThemeToggle currentTheme="dark" />)
    const btn = container.querySelector('button')
    expect(btn!.style.border).toContain('dashed')
  })

  it('toggles theme on click', () => {
    render(<ThemeToggle currentTheme="dark" />)
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByText('☾')).toBeTruthy()
  })

  it('accepts optional size prop', () => {
    const { container } = render(<ThemeToggle currentTheme="dark" size={28} />)
    const btn = container.querySelector('button')
    expect(btn!.style.width).toBe('28px')
  })

  it('limita o ícone a 16 px (só acessibilidade, sem mudar o visual)', () => {
    const a = render(<ThemeToggle currentTheme="dark" />).container.querySelector('button')!
    expect(a.style.fontSize).toBe('16px')
    const b = render(<ThemeToggle currentTheme="dark" size={28} />).container.querySelector('button')!
    expect(b.style.fontSize).toBe('14px')
  })

  it('tem 44x44 por padrão', () => {
    const { container } = render(<ThemeToggle currentTheme="dark" />)
    const btn = container.querySelector('button')
    expect(btn!.style.width).toBe('44px')
    expect(btn!.style.height).toBe('44px')
  })
})
