// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('@tn-figueiredo/cms/login', () => ({
  CmsResetPassword: (p: { redirectTo: string; footer?: React.ReactNode }) => (
    <div>
      <div data-destino={p.redirectTo}>cms-form</div>
      {p.footer}
    </div>
  ),
}))
vi.mock('../../src/app/cms/reset/actions', () => ({ resetPassword: vi.fn() }))
vi.mock('../../src/app/admin/reset/actions', () => ({ resetPassword: vi.fn() }))

afterEach(cleanup)

describe('reset sem sessão (Logan A2)', () => {
  it('CMS: link vencido com ação de pedir novo e voltar', async () => {
    const { ResetForm } = await import('../../src/app/cms/reset/reset-form')
    render(<ResetForm canReset={false} />)
    expect(screen.getByText('Este link não vale mais')).toBeTruthy()
    expect(screen.getByText('Pedir novo link').getAttribute('href')).toBe('/cms/forgot')
    expect(screen.getByText('Voltar para o login').getAttribute('href')).toBe('/cms/login')
  })
  it('admin: idem, apontando para o admin', async () => {
    const { ResetForm } = await import('../../src/app/admin/reset/reset-form')
    render(<ResetForm canReset={false} />)
    expect(screen.getByText('Pedir novo link').getAttribute('href')).toBe('/admin/forgot')
    expect(screen.getByText('Voltar para o login').getAttribute('href')).toBe('/admin/login')
  })
  it('com sessão mostra o formulário', async () => {
    const { ResetForm } = await import('../../src/app/cms/reset/reset-form')
    render(<ResetForm canReset />)
    expect(screen.getByText('cms-form')).toBeTruthy()
  })
  it('admin usa o mesmo formulário, com destino do admin', async () => {
    const { ResetForm } = await import('../../src/app/admin/reset/reset-form')
    render(<ResetForm canReset />)
    expect(screen.getByText('cms-form').getAttribute('data-destino')).toBe('/admin?senha=alterada')
  })
  it.each(['cms', 'admin'])('%s: o formulário oferece pedir outro link', async (area) => {
    const { ResetForm } = await import(`../../src/app/${area}/reset/reset-form`)
    render(<ResetForm canReset />)
    const link = screen.getByText('Pedir novo link')
    expect(link.getAttribute('href')).toBe(`/${area}/forgot`)
    expect(link.style.minHeight).toBe('44px')
    expect(link.style.color).toBe('var(--theme-cms-text)')
  })
  it('link vencido explica que precisa ser o mesmo navegador', async () => {
    const { ResetForm } = await import('../../src/app/cms/reset/reset-form')
    render(<ResetForm canReset={false} />)
    expect(screen.getByText(/Abra o link no mesmo navegador em que você fez o pedido\./)).toBeTruthy()
  })
  it.each(['cms', 'admin'])('%s: sem conexão não diz que o link venceu e mantém pedir outro', async (area) => {
    const { ResetForm } = await import(`../../src/app/${area}/reset/reset-form`)
    render(<ResetForm canReset={null} />)
    expect(screen.getByText('Sem conexão. Tente de novo.')).toBeTruthy()
    expect(screen.queryByText(/não vale mais|valem por tempo limitado/)).toBeNull()
    expect(screen.getByText('Pedir novo link').getAttribute('href')).toBe(`/${area}/forgot`)
    expect(screen.getByText('Voltar para o login').getAttribute('href')).toBe(`/${area}/login`)
  })
  // React não foca <a> no cliente; o foco vem do atributo no HTML do servidor.
  const focados = (area: string, canReset: boolean | null, Form: React.ComponentType<{ canReset: boolean | null }>) => {
    const caixa = document.createElement('div')
    caixa.innerHTML = renderToStaticMarkup(<Form canReset={canReset} />)
    return Array.from(caixa.querySelectorAll('a[autofocus]'), (a) => `${a.textContent} ${a.getAttribute('href')}`)
  }
  it.each(['cms', 'admin'])('%s: sem conexão, a ação em destaque é tentar de novo', async (area) => {
    const { ResetForm } = await import(`../../src/app/${area}/reset/reset-form`)
    expect(focados(area, null, ResetForm)).toEqual(['Tentar de novo '])
    render(<ResetForm canReset={null} />)
    expect(screen.getByText('Tentar de novo').style.background).not.toBe('')
    expect(screen.getByText('Pedir novo link').style.background).toBe('')
  })
  it('link vencido não oferece tentar de novo e foca pedir outro', async () => {
    const { ResetForm } = await import('../../src/app/cms/reset/reset-form')
    expect(focados('cms', false, ResetForm)).toEqual(['Pedir novo link /cms/forgot'])
    render(<ResetForm canReset={false} />)
    expect(screen.queryByText('Tentar de novo')).toBeNull()
  })
  it('aviso de envio do link explica que precisa ser o mesmo navegador', async () => {
    const { FORGOT_STRINGS } = await import('../../src/app/_auth/strings')
    expect(FORGOT_STRINGS.successBody).toContain('Abra o link no mesmo navegador em que você fez o pedido.')
  })
  it.each(['cms', 'admin'])('%s: a página relida depois da troca não derruba o formulário', async (area) => {
    const { ResetForm } = await import(`../../src/app/${area}/reset/reset-form`)
    const { rerender } = render(<ResetForm canReset />)
    rerender(<ResetForm canReset={false} />)
    expect(screen.getByText('cms-form')).toBeTruthy()
  })
})
