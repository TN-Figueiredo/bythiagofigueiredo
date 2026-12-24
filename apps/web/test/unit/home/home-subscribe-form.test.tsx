// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { HomeSubscribeForm, type FormKey } from '../../../src/app/(public)/components/home/home-subscribe-form'
import type { InlineState } from '../../../src/app/(public)/actions/newsletter-inline'
import ptBr from '../../../src/locales/pt-BR.json'
import en from '../../../src/locales/en.json'

const refresh = vi.fn()
const captureMessage = vi.fn()
vi.mock('@sentry/nextjs', () => ({ captureMessage: (...a: unknown[]) => captureMessage(...a) }))
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh }),
}))

const t = Object.fromEntries(
  Object.entries(ptBr as Record<string, string>)
    .filter(([k]) => k.startsWith('home.v2.form.'))
    .map(([k, v]) => [k.replace('home.v2.form.', ''), v]),
) as Record<FormKey, string>

type Action = (prev: InlineState | undefined, fd: FormData) => Promise<InlineState>
const mk = (fn: Action = async () => ({ success: true })) => vi.fn<Action>(fn)

const consentOf = (d: Record<string, string>, href: string) => ({
  text: d['newsletter.consent']!,
  linkLabel: d['newsletter.landing.privacy']!,
  href,
})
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
      consent={consentOf(ptBr, '/pt/privacy')}
      {...over}
    />
  )
}
const field = () => screen.getByLabelText('E-mail') as HTMLInputElement
const setTs = (api: unknown) => { (window as unknown as { turnstile?: unknown }).turnstile = api }
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0) })

async function typeAndSubmit(email = 'ana@exemplo.com') {
  fireEvent.change(field(), { target: { value: email } })
  await act(async () => {
    fireEvent.submit(field().closest('form')!)
  })
}

// o jsdom não tem matchMedia; `narrow` decide de que lado dos 760 px o teste está
let narrow = true
let listeners: Array<() => void> = []
const original = window.matchMedia
beforeEach(() => {
  narrow = true
  listeners = []
  window.matchMedia = ((query: string) => ({
    get matches() { return query === '(max-width: 760px)' && narrow },
    addEventListener: (_: string, fn: () => void) => { listeners.push(fn) },
    removeEventListener: (_: string, fn: () => void) => { listeners = listeners.filter((l) => l !== fn) },
  })) as unknown as typeof window.matchMedia
})
afterEach(() => { window.matchMedia = original })

beforeEach(() => {
  vi.useFakeTimers()
  vi.unstubAllEnvs()
  refresh.mockReset()
  captureMessage.mockReset()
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

  it('Reenviar lento (>30 s): botão segue aria-disabled; ao chegar, mostra resent e a contagem recomeça', async () => {
    const action = mk()
    await toSuccess(action)
    let release!: (s: InlineState) => void
    action.mockImplementationOnce(() => new Promise<InlineState>((r) => { release = r }))
    const btn = screen.getByRole('button', { name: t.resend })
    await act(async () => { fireEvent.click(btn) })
    await act(async () => { await vi.advanceTimersByTimeAsync(31_000) })
    expect(btn.getAttribute('aria-disabled')).toBe('true')
    await act(async () => release({ success: true }))
    expect(screen.getByRole('status').textContent).toContain(t.resent)
    expect(btn.textContent).toBe(t.resendIn.replace('{s}', '30'))
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000) })
    expect(screen.getByRole('status').textContent).toContain(t.success)
    expect(btn.textContent).toBe(t.resend)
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
    const remove = vi.fn()
    setTs({ render, reset, remove })
    return { render, reset, remove }
  }

  it('script só no foco, uma vez só', () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'sk')
    render(ui(mk()))
    expect(document.head.querySelectorAll('script[src*="turnstile"]').length).toBe(0)
    fireEvent.focus(field())
    fireEvent.focus(field())
    expect(document.head.querySelectorAll('script[src*="turnstile"]').length).toBe(1)
  })

  async function readyWith(action: Action, over: Over = {}) {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'sk')
    const w = installWidget()
    render(ui(action, over))
    await flush()
    fireEvent.focus(field())
    await flush()
    return w
  }
  const submitAgain = async () => {
    await act(async () => { fireEvent.submit(field().closest('form')!) })
    await flush()
  }

  it('verification → o retry manda token novo (reset depois da resposta)', async () => {
    const action = mk(async () => ({ error: 'x', code: 'verification' }))
    await readyWith(action)
    await typeAndSubmit()
    await flush()
    await submitAgain()
    expect(action).toHaveBeenCalledTimes(2)
    expect(action.mock.calls[1][1].get('turnstile_token')).not.toBe(action.mock.calls[0][1].get('turnstile_token'))
  })

  it('rede → o retry manda token novo (reset no catch)', async () => {
    const action = mk(async () => { throw new Error('boom') })
    await readyWith(action)
    await typeAndSubmit()
    await flush()
    await submitAgain()
    expect(action).toHaveBeenCalledTimes(2)
    expect(action.mock.calls[1][1].get('turnstile_token')).not.toBe(action.mock.calls[0][1].get('turnstile_token'))
  })

  it('widget mudo: em 10 s vira verification, sem chamar a action, com reset; depois o envio segue', async () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'sk')
    let cb: (tok: string) => void = () => {}
    const reset = vi.fn()
    setTs({ render: vi.fn((_e: HTMLElement, o: { callback: (t: string) => void }) => { cb = o.callback; return 'w1' }), reset, remove: vi.fn() })
    const action = mk()
    render(ui(action))
    await flush()
    fireEvent.focus(field())
    await flush()
    await typeAndSubmit()
    expect(action).not.toHaveBeenCalled()
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(action).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toContain(t.verification)
    expect(reset).toHaveBeenCalled()
    act(() => cb('tok-novo'))
    await submitAgain()
    expect(action).toHaveBeenCalledTimes(1)
    expect(action.mock.calls[0][1].get('turnstile_token')).toBe('tok-novo')
  })

  it.each([[0, 'compact'], [248, 'compact'], [299, 'compact'], [300, 'normal'], [400, 'normal']])(
    'largura medida %i px → size %s',
    async (w, size) => {
      vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'sk')
      const spy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(w)
      try {
        const api = installWidget()
        render(ui(mk()))
        await flush()
        fireEvent.focus(field())
        await flush()
        expect(api.render).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ size }))
        expect((api.render.mock.calls[0][0] as HTMLElement).dataset.size).toBe(size)
      } finally {
        spy.mockRestore()
      }
    },
  )

  it('load do script renderiza o widget 1 vez', async () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'sk')
    render(ui(mk()))
    await flush()
    fireEvent.focus(field())
    fireEvent.focus(field())
    const script = document.head.querySelector('script[src*="turnstile"]')!
    const w = installWidget()
    script.dispatchEvent(new Event('load'))
    await flush()
    expect(w.render).toHaveBeenCalledTimes(1)
  })

  it('erro do script: verification na hora, script removido, aviso no Sentry, próximo foco injeta de novo', async () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'sk')
    const action = mk()
    render(ui(action))
    await flush()
    fireEvent.focus(field())
    await typeAndSubmit()
    document.head.querySelector('script[src*="turnstile"]')!.dispatchEvent(new Event('error'))
    await flush()
    expect(screen.getByRole('alert').textContent).toContain(t.verification)
    expect(action).not.toHaveBeenCalled()
    expect(document.head.querySelectorAll('script[src*="turnstile"]').length).toBe(0)
    expect(captureMessage).toHaveBeenCalledTimes(1)
    fireEvent.focus(field())
    expect(document.head.querySelectorAll('script[src*="turnstile"]').length).toBe(1)
  })

  it('dois formulários focados antes do load: 1 script, 1 render por formulário', async () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'sk')
    render(<>{ui(mk())}{ui(mk(), { variant: 'close' })}</>)
    await flush()
    screen.getAllByLabelText('E-mail').forEach((f) => fireEvent.focus(f))
    expect(document.head.querySelectorAll('script[src*="turnstile"]').length).toBe(1)
    const w = installWidget()
    document.head.querySelector('script[src*="turnstile"]')!.dispatchEvent(new Event('load'))
    await flush()
    expect(w.render).toHaveBeenCalledTimes(2)
  })

  it('token vencido (expired-callback) não é reenviado: espera o novo', async () => {
    const action = mk()
    const w = await readyWith(action)
    const opts = w.render.mock.calls[0][1] as { 'expired-callback': () => void }
    act(() => opts['expired-callback']())
    await typeAndSubmit()
    expect(action).not.toHaveBeenCalled()
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(screen.getByRole('alert').textContent).toContain(t.verification)
  })

  it('error-callback do widget resolve a espera na hora', async () => {
    const action = mk()
    const w = await readyWith(action)
    const opts = w.render.mock.calls[0][1] as { 'expired-callback': () => void; 'error-callback': () => void }
    act(() => opts['expired-callback']())
    await typeAndSubmit()
    act(() => opts['error-callback']())
    await flush()
    expect(screen.getByRole('alert').textContent).toContain(t.verification)
  })

  it('unmount remove o widget', async () => {
    const w = await readyWith(mk())
    cleanup()
    expect(w.remove).toHaveBeenCalledWith('w1')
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
    setTs({
      render: vi.fn((_e: HTMLElement, o: { callback: (t: string) => void }) => { cb = o.callback; queueMicrotask(() => cb('tok-1')); return 'w' }),
      reset: vi.fn(),
      remove: vi.fn(),
    })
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

describe('HomeSubscribeForm: guardas', () => {
  it('status paused: submit não chama a action', async () => {
    const action = mk()
    render(ui(action, { status: 'paused' }))
    await flush()
    await act(async () => { fireEvent.submit(field().closest('form')!) })
    expect(action).not.toHaveBeenCalled()
  })

  it('e-mail inválido no navegador: invalidEmail na hora, sem token nem action', async () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'sk')
    setTs({ render: vi.fn(() => 'w'), reset: vi.fn(), remove: vi.fn() })
    const action = mk()
    render(ui(action))
    await flush()
    await typeAndSubmit('ana')
    expect(screen.getByRole('alert').textContent).toContain(t.invalidEmail)
    expect(action).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(field())
  })

  it('prop t só aceita a chave curta (tipo)', () => {
    // @ts-expect-error falta chave: erro de tipo, não botão vazio
    const bad = <HomeSubscribeForm variant="hero" locale="pt-BR" newsletterId="n" status="ready" hasSentLetter={false} action={mk()} t={{ label: 'x' }} />
    expect(bad).toBeTruthy()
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

describe('HomeSubscribeForm: frase de consentimento', () => {
  const phrases = () => Array.from(document.querySelectorAll('.hm-consent'))
  const resize = (isNarrow: boolean) => act(() => { narrow = isNarrow; listeners.forEach((l) => l()) })
  const follows = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

  it.each([
    ['pt-BR', ptBr, '/pt/privacy', 'Ao se inscrever você concorda com nossa Política de Privacidade.', 'Política de Privacidade'],
    ['en', en, '/privacy', 'By subscribing you agree to our Privacy Policy.', 'Privacy Policy'],
  ] as const)('%s: texto exato, link para a política em aba nova', async (locale, dict, href, text, label) => {
    render(ui(mk(), { locale, consent: consentOf(dict, href) }))
    await flush()
    expect(phrases()).toHaveLength(1)
    expect(phrases()[0]!.textContent).toBe(text)
    const link = screen.getByRole('link', { name: label })
    expect(link.getAttribute('href')).toBe(href)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
  })

  it('o campo é descrito pela frase', async () => {
    render(ui(mk()))
    await flush()
    expect(phrases()[0]!.id).not.toBe('')
    expect(field().getAttribute('aria-describedby')).toContain(phrases()[0]!.id)
  })

  it('HTML do servidor: a frase está dentro do form, entre campo e botão', () => {
    narrow = false // o servidor não pode consultar matchMedia
    const doc = new DOMParser().parseFromString(renderToString(ui(mk())), 'text/html')
    const p = doc.querySelector('form .hm-consent')!
    expect(p).not.toBeNull()
    expect(follows(doc.querySelector('input[type="email"]')!, p)).toBe(true)
    expect(follows(p, doc.querySelector('form button')!)).toBe(true)
  })

  it('até 760 px fica entre campo e botão; acima vai para depois do form, sem duplicar', async () => {
    render(ui(mk()))
    await flush()
    const button = () => screen.getByRole('button')
    expect(phrases()[0]!.closest('form')).not.toBeNull()
    expect(follows(field(), phrases()[0]!)).toBe(true)
    expect(follows(phrases()[0]!, button())).toBe(true)
    resize(false)
    expect(phrases()).toHaveLength(1)
    expect(phrases()[0]!.closest('form')).toBeNull()
    expect(follows(button(), phrases()[0]!)).toBe(true)
    resize(true)
    expect(phrases()).toHaveLength(1)
    expect(phrases()[0]!.closest('form')).not.toBeNull()
  })

  it('foco no link da frase sobrevive ao cruzar os 760 px', async () => {
    render(ui(mk()))
    await flush()
    const link = () => screen.getByRole('link', { name: 'Política de Privacidade' })
    link().focus()
    resize(false)
    expect(document.activeElement).toBe(link())
    resize(true)
    expect(document.activeElement).toBe(link())
  })

  it('continua no erro; some no sucesso, pausado e falha de leitura', async () => {
    render(ui(mk(async () => ({ error: 'x', code: 'rate_limited' }))))
    await flush()
    await typeAndSubmit()
    expect(phrases()).toHaveLength(1)
    cleanup()
    render(ui(mk()))
    await flush()
    await typeAndSubmit()
    expect(phrases()).toHaveLength(0)
    cleanup()
    render(ui(mk(), { status: 'paused' }))
    expect(phrases()).toHaveLength(0)
    cleanup()
    render(ui(mk(), { status: 'load_failed' }))
    expect(phrases()).toHaveLength(0)
  })
})
