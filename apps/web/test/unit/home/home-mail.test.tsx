// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { HomeMail } from '../../../src/app/(public)/components/home/home-mail'

const t: Record<string, string> = {
  'home.v2.mail.title': '{name}, no seu e-mail',
  'home.v2.mail.titleNoName': 'A carta, no seu e-mail',
  'home.v2.mail.fine': 'Grátis, sem spam, sai com um clique.',
}
const form = <form data-testid="f"><input type="email" /></form>

describe('HomeMail', () => {
  it('seção #carta com o nome literal, a linha fina e o formulário recebido', () => {
    const { container, getByTestId } = render(<HomeMail newsletterName="Diário $& do Thiago" form={form} t={t} />)
    const sec = container.querySelector('section#carta')!
    expect(sec.querySelector('h2')!.textContent).toBe('Diário $& do Thiago, no seu e-mail')
    expect(sec.textContent).toContain('Grátis, sem spam, sai com um clique.')
    expect(sec.contains(getByTestId('f'))).toBe(true)
  })
  it('sem nome usa titleNoName', () => {
    const { container } = render(<HomeMail newsletterName={null} form={form} t={t} />)
    expect(container.querySelector('h2')!.textContent).toBe('A carta, no seu e-mail')
  })
})
