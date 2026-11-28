// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { HomeSubscribeForm } from '../../../src/app/(public)/components/home/home-subscribe-form'
import type { InlineState } from '../../../src/app/(public)/actions/newsletter-inline'
import ptBr from '../../../src/locales/pt-BR.json'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh }),
}))

const t = Object.fromEntries(
  Object.entries(ptBr as Record<string, string>)
    .filter(([k]) => k.startsWith('home.v2.form.'))
    .map(([k, v]) => [k.replace('home.v2.form.', ''), v]),
) as Record<string, string>

type Action = (prev: InlineState | undefined, fd: FormData) => Promise<InlineState>
const mk = (fn: Action = async () => ({ success: true })) => vi.fn<Action>(fn)

type Over = Partial<Parameters<typeof HomeSubscribeForm>[0]>
function ui(action: Action, over: Over = {}) {
  return (
    <HomeSubscribeForm
      variant="hero"
      locale="pt-BR"
      newsletterId="n1"
      status="ready"
      hasSentLetter={false}
      action={action}
      t={t}
      {...over}
    />
  )
}
const field = () => screen.getByLabelText('E-mail') as HTMLInputElement
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0) })

async function typeAndSubmit(email = 'ana@exemplo.com') {
  fireEvent.change(field(), { target: { value: email } })
  await act(async () => {
    fireEvent.submit(field().closest('form')!)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.unstubAllEnvs()
  refresh.mockReset()
  document.head.querySelectorAll('script').forEach((s) => s.remove())
  delete (window as { turnstile?: unknown }).turnstile
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('HomeSubscribeForm: SSR e rótulo', () => {
  it('pré-hidratação: botão disabled + aria-disabled, noscript, form sem action', () => {
    const html = renderToString(ui(mk()))
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>/)
    expect(html).toMatch(/<button[^>]*aria-disabled="true"/)
    expect(html).toContain('<noscript>')
    expect(html).toContain(t.noscript)
    expect(html).not.toMatch(/<form[^>]*\saction=/)
  })

  it('hasSentLetter troca o rótulo', () => {
    render(ui(mk(), { hasSentLetter: true }))
    expect(screen.getByRole('button', { name: t.submitNext })).toBeTruthy()
    cleanup()
    render(ui(mk()))
    expect(screen.getByRole('button', { name: t.submit })).toBeTruthy()
  })
})

describe('HomeSubscribeForm: envio', () => {
  it('toque duplo no mesmo tick: 1 chamada; durante o envio botão desabilitado e campo readOnly', async () => {
    let release!: (s: InlineState) => void
    const action = mk(() => new Promise<InlineState>((r) => { release = r }))
    render(ui(action))
    await flush()
    fireEvent.change(field(), { target: { value: 'ana@exemplo.com' } })
    const form = field().closest('form')!
    act(() => {
      fireEvent.submit(form)
      fireEvent.submit(form)
    })
    expect(action).toHaveBeenCalledTimes(1)
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true)
    expect(field().readOnly).toBe(true)
    expect(screen.getByText(t.sending)).toBeTruthy()
    await act(async () => release({ success: true }))
  })

  it('sempre manda turnstile_token (vazio sem chave) e os campos do CTA', async () => {
    const action = mk()
    render(ui(action))
    await flush()
    await typeAndSubmit()
    const fd = action.mock.calls[0][1]
    expect(fd.get('email')).toBe('ana@exemplo.com')
    expect(fd.get('newsletter_id')).toBe('n1')
    expect(fd.get('locale')).toBe('pt-BR')
    expect(fd.has('turnstile_token')).toBe(true)
    expect(fd.get('turnstile_token')).toBe('')
  })

  it('invalid_email: aria-invalid, alert, foco no campo, e-mail mantido', async () => {
    render(ui(mk(async () => ({ error: 'x', code: 'invalid_email' }))))
    await flush()
    await typeAndSubmit('ana@exemplo')
    expect(field().getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByRole('alert').textContent).toContain(t.invalidEmail)
    expect(document.activeElement).toBe(field())
    expect(field().value).toBe('ana@exemplo')
  })

  it('rede (rejeita) → networkError, e-mail mantido', async () => {
    render(ui(mk(async () => { throw new Error('boom') })))
    await flush()
    await typeAndSubmit()
    expect(screen.getByRole('alert').textContent).toContain(t.networkError)
    expect(field().value).toBe('ana@exemplo.com')
  })

  it('code desconhecido ou internal → networkError (nunca compara error)', async () => {
    render(ui(mk(async () => ({ error: 'qualquer', code: 'internal' }))))
    await flush()
    await typeAndSubmit()
    expect(screen.getByRole('alert').textContent).toContain(t.networkError)
  })

  it('rate_limited → rateLimited', async () => {
    render(ui(mk(async () => ({ error: 'x', code: 'rate_limited' }))))
    await flush()
    await typeAndSubmit()
    expect(screen.getByRole('alert').textContent).toContain(t.rateLimited)
  })

  it('verification → texto e botão com retry', async () => {
    render(ui(mk(async () => ({ error: 'x', code: 'verification' }))))
    await flush()
    await typeAndSubmit()
    expect(screen.getByRole('alert').textContent).toContain(t.verification)
    expect(screen.getByRole('button', { name: t.retry })).toBeTruthy()
  })

  it('sucesso → status com success, foco nele, botão resend', async () => {
    render(ui(mk()))
    await flush()
    await typeAndSubmit()
    const st = screen.getByRole('status')
    expect(st.textContent).toContain(t.success)
    expect(document.activeElement).toBe(st)
    expect(screen.getByRole('button', { name: t.resend })).toBeTruthy()
  })

  it('já inscrito (mesmo corpo) mostra o mesmo texto', async () => {
    render(ui(mk(async () => ({ success: true }))))
    await flush()
    await typeAndSubmit('ja@exemplo.com')
    expect(screen.getByRole('status').textContent).toContain(t.success)
  })
})

describe('HomeSubscribeForm: Reenviar', () => {
  async function toSuccess(action: Action) {
    render(ui(action))
    await flush()
    await typeAndSubmit()
  }

  it('1 chamada com o e-mail guardado; depois aria-disabled sem disabled e contagem; volta aos 30 s', async () => {
    const action = mk()
    await toSuccess(action)
    const btn = screen.getByRole('button', { name: t.resend }) as HTMLButtonElement
    await act(async () => {
      fireEvent.click(btn)
      fireEvent.click(btn)
    })
    expect(action).toHaveBeenCalledTimes(2)
    expect(action.mock.calls[1][1].get('email')).toBe('ana@exemplo.com')
    expect(btn.getAttribute('aria-disabled')).toBe('true')
    expect(btn.disabled).toBe(false)
    expect(btn.textContent).toBe(t.resendIn.replace('{s}', '30'))
    expect(screen.getByRole('status').textContent).toContain(t.resent)
    await act(async () => { await vi.advanceTimersByTimeAsync(6000) })
    expect(btn.textContent).toBe(t.resendIn.replace('{s}', '24'))
    await act(async () => { fireEvent.click(btn) })
    expect(action).toHaveBeenCalledTimes(2)
    await act(async () => { await vi.advanceTimersByTimeAsync(24000) })
    expect(btn.textContent).toBe(t.resend)
    expect(btn.getAttribute('aria-disabled')).toBeNull()
    expect(screen.getByRole('status').textContent).toContain(t.success)
  })

  it('falha do Reenviar: alert resendFailed, sucesso mantido, contagem segue', async () => {
    const action = mk()
    await toSuccess(action)
    action.mockImplementationOnce(async () => { throw new Error('x') })
    const btn = screen.getByRole('button', { name: t.resend })
    await act(async () => { fireEvent.click(btn) })
    expect(screen.getByRole('alert').textContent).toContain(t.resendFailed)
    expect(screen.getByRole('status').textContent).toContain(t.success)
    await act(async () => { await vi.advanceTimersByTimeAsync(12000) })
    expect(btn.textContent).toBe(t.resendIn.replace('{s}', '18'))
  })

  it('unmount limpa o setInterval do contador', async () => {
    const clear = vi.spyOn(globalThis, 'clearInterval')
    await toSuccess(mk())
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: t.resend })) })
    clear.mockClear()
    cleanup()
    expect(clear).toHaveBeenCalled()
    clear.mockRestore()
  })
})

describe('HomeSubscribeForm: Turnstile', () => {
  function installWidget() {
    let n = 0
    let cb: (tok: string) => void = () => {}
    const render = vi.fn((_el: HTMLElement, o: { sitekey: string; callback: (t: string) => void }) => {
      cb = o.callback
      queueMicrotask(() => cb(`tok-${++n}`))
      return 'w1'
    })
    const reset = vi.fn(() => { queueMicrotask(() => cb(`tok-${++n}`)) })
    window.turnstile = { render, reset }
    return { render, reset }
  }

  it('script só no foco, uma vez só', () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'sk')
    render(ui(mk()))
    expect(document.head.querySelectorAll('script[src*="turnstile"]').length).toBe(0)
    fireEvent.focus(field())
    fireEvent.focus(field())
    expect(document.head.querySelectorAll('script[src*="turnstile"]').length).toBe(1)
  })

  it('Reenviar usa token novo (reset) e só chama a action depois dele', async () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'sk')
    const w = installWidget()
    const action = mk()
    render(ui(action))
    await flush()
    fireEvent.focus(field())
    await flush()
    await typeAndSubmit()
    await flush()
    expect(action).toHaveBeenCalledTimes(1)
    const first = action.mock.calls[0][1].get('turnstile_token')
    expect(first).toBeTruthy()
    const resetsBefore = w.reset.mock.calls.length
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: t.resend })) })
    await flush()
    expect(w.reset.mock.calls.length).toBeGreaterThan(resetsBefore)
    // o reset do Reenviar vem ANTES da chamada da action (token novo, não o sobrante do envio)
    expect(w.reset.mock.invocationCallOrder[resetsBefore]).toBeLessThan(action.mock.invocationCallOrder[1])
    expect(action).toHaveBeenCalledTimes(2)
    const second = action.mock.calls[1][1].get('turnstile_token')
    expect(second).toBeTruthy()
    expect(second).not.toBe(first)
  })

  it('sem token em 10 s o Reenviar falha com resendFailed e não chama a action', async () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'sk')
    let cb: (tok: string) => void = () => {}
    window.turnstile = {
      render: vi.fn((_e, o) => { cb = o.callback; queueMicrotask(() => cb('tok-1')); return 'w' }),
      reset: vi.fn(),
    }
    const action = mk()
    render(ui(action))
    await flush()
    fireEvent.focus(field())
    await flush()
    await typeAndSubmit()
    await flush()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: t.resend })) })
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(action).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('alert').textContent).toContain(t.resendFailed)
  })
})

describe('HomeSubscribeForm: status do leitor (null × [])', () => {
  it('paused ([]): campo e botão disabled, texto paused, sem botão novo, sem erro', () => {
    render(ui(mk(), { status: 'paused' }))
    expect(field().disabled).toBe(true)
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(t.paused)).toBeTruthy()
    expect(screen.getAllByRole('button').length).toBe(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('load_failed (null): inativo, erro, retry → router.refresh + loading; nunca paused', async () => {
    render(ui(mk(), { status: 'load_failed' }))
    await flush()
    expect(field().disabled).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain(t.loadFailed)
    expect(screen.queryByText(t.paused)).toBeNull()
    const retry = screen.getByRole('button', { name: t.retry })
    await act(async () => { fireEvent.click(retry); fireEvent.click(retry) })
    expect(refresh).toHaveBeenCalledTimes(1)
    const busy = screen.getByRole('button', { name: t.loading })
    expect(busy.getAttribute('aria-busy')).toBe('true')
    await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
    expect(screen.getByRole('button', { name: t.retry })).toBeTruthy()
  })
})

describe('HomeSubscribeForm: variant close', () => {
  it('mensagens usam on-band, sem classes de ok/err', async () => {
    render(ui(mk(async () => ({ error: 'x', code: 'rate_limited' })), { variant: 'close' }))
    await flush()
    await typeAndSubmit()
    const alert = screen.getByRole('alert')
    expect(alert.className).toContain('on-band')
    expect(alert.className).not.toMatch(/--(ok|err)/)
  })

  it('hero usa as classes de err', async () => {
    render(ui(mk(async () => ({ error: 'x', code: 'rate_limited' }))))
    await flush()
    await typeAndSubmit()
    expect(screen.getByRole('alert').className).toContain('hm-msg--err')
  })
})
