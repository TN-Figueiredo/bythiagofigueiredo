// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('../../src/app/cms/reset/actions', () => ({ resetPassword: vi.fn() }))

describe('reset com o componente real do pacote', () => {
  it('o link de pedir novo aparece junto do formulário', async () => {
    const { ResetForm } = await import('../../src/app/cms/reset/reset-form')
    const { container } = render(<ResetForm canReset />)
    expect(container.querySelector('input[type="password"]')).toBeTruthy()
    expect(screen.getByText('Pedir novo link').getAttribute('href')).toBe('/cms/forgot')
  })
})
