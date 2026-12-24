'use client'

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useTransition } from 'react'
import type { ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import * as Sentry from '@sentry/nextjs'
import type { InlineState } from '@/app/(public)/actions/newsletter-inline'
import { UtmHiddenFields } from '@/components/newsletter/utm-hidden-fields'

// Outros formulários já declaram `window.turnstile` (global); aqui um tipo local, só do que este usa.
type TurnstileApi = {
  render(
    el: HTMLElement,
    opts: {
      sitekey: string
      size?: 'normal' | 'compact' | 'flexible'
      callback: (tok: string) => void
      'expired-callback'?: () => void
      'error-callback'?: () => void
    },
  ): string
  reset(id?: string): void
  remove(id: string): void
}
const ts = (): TurnstileApi | undefined => Reflect.get(window, 'turnstile') as TurnstileApi | undefined

export type FormKey =
  | 'label'
  | 'placeholder'
  | 'submit'
  | 'submitNext'
  | 'sending'
  | 'retry'
  | 'loading'
  | 'noscript'
  | 'success'
  | 'resend'
  | 'resendIn'
  | 'resent'
  | 'resendFailed'
  | 'invalidEmail'
  | 'networkError'
  | 'verification'
  | 'rateLimited'
  | 'paused'
  | 'loadFailed'

type Props = {
  variant: 'hero' | 'close'
  locale: 'en' | 'pt-BR'
  newsletterId: string | null
  status: 'ready' | 'paused' | 'load_failed'
  hasSentLetter: boolean
  action: (prev: InlineState | undefined, fd: FormData) => Promise<InlineState>
  /** Textos de `home.v2.form.*` com o prefixo cortado. */
  t: Record<FormKey, string>
  consent: { text: string; linkLabel: string; href: string }
}

type Phase =
  | { k: 'idle' }
  | { k: 'sending' }
  | {
      k: 'error'
      code: 'invalid_email' | 'network' | 'rate_limited' | 'verification'
    }
  | { k: 'done' }

const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js'
const TOKEN_WAIT_MS = 10_000
const COOLDOWN_S = 30
const REFRESH_MIN_MS = 1500

const ICONS: Record<string, ReactNode> = {
  ck: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  alert: (
    <>
      <path d="M12 3l10 18H2z" />
      <path d="M12 10v5M12 18h.01" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
}

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg
      className="hm-ico"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  )
}

function Spinner() {
  return <span className="hm-spin" aria-hidden="true" />
}

export function HomeSubscribeForm({
  variant,
  locale,
  newsletterId,
  status,
  hasSentLetter,
  action,
  t,
  consent,
}: Props) {
  const tx = (k: FormKey): string => t[k]
  const uid = useId()
  const router = useRouter()
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY

  const [hydrated, setHydrated] = useState(false)
  // começa empilhado (servidor): acima de 760 px o CSS desenha a frase embaixo até o efeito movê-la
  const [stacked, setStacked] = useState(true)
  const rootRef = useRef<HTMLDivElement>(null)
  const refocus = useRef(false)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 760px)')
    const sync = () => {
      // a frase muda de lugar e remonta: guarda se o foco estava no link dela
      refocus.current = !!rootRef.current?.querySelector('.hm-consent a')?.matches(':focus')
      setStacked(mq.matches)
    }
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])
  useLayoutEffect(() => {
    if (refocus.current) rootRef.current?.querySelector<HTMLElement>('.hm-consent a')?.focus()
    refocus.current = false
  }, [stacked])
  const [email, setEmail] = useState('')
  const [phase, setPhase] = useState<Phase>({ k: 'idle' })
  const [cooldown, setCooldown] = useState(0)
  const [resent, setResent] = useState(false)
  const [resendError, setResendError] = useState(false)
  const [clicked, setClicked] = useState(false)
  const [minDone, setMinDone] = useState(false)
  const [refreshPending, startRefresh] = useTransition()

  const inFlight = useRef(false)
  const resendLock = useRef(false)
  const reloadLock = useRef(false)
  const mounted = useRef(true)
  const baseFd = useRef<FormData | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const statusRef = useRef<HTMLParagraphElement>(null)
  const widgetEl = useRef<HTMLDivElement>(null)
  const widgetId = useRef<string | null>(null)
  const token = useRef<string | null>(null)
  const waiters = useRef<Array<(tok: string | null) => void>>([])
  const timers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())
  const interval = useRef<ReturnType<typeof setInterval> | null>(null)
  const boundScript = useRef<HTMLScriptElement | null>(null)
  const [resendBusy, setResendBusy] = useState(false)

  useEffect(() => {
    setHydrated(true)
    mounted.current = true
    const pending = timers.current
    return () => {
      mounted.current = false
      pending.forEach(clearTimeout)
      pending.clear()
      if (interval.current) clearInterval(interval.current)
      waiters.current.forEach((w) => w(null))
      waiters.current = []
      if (widgetId.current) ts()?.remove(widgetId.current)
      widgetId.current = null
    }
  }, [])

  const later = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.current.delete(id)
      fn()
    }, ms)
    timers.current.add(id)
    return id
  }, [])

  // ─── Turnstile: só no foco do campo ────────────────────────────────────────
  const flushWaiters = useCallback((v: string | null) => {
    const ws = waiters.current
    waiters.current = []
    ws.forEach((w) => w(v))
  }, [])

  const renderWidget = useCallback(() => {
    const api = ts()
    if (!siteKey || !api || !widgetEl.current || widgetId.current) return
    const size = widgetEl.current.clientWidth >= 300 ? 'normal' : 'compact'
    widgetEl.current.dataset.size = size
    widgetId.current = api.render(widgetEl.current, {
      sitekey: siteKey,
      size,
      callback: (tok) => {
        token.current = tok
        flushWaiters(tok)
      },
      'expired-callback': () => {
        token.current = null
      },
      'error-callback': () => {
        token.current = null
        flushWaiters(null)
      },
    })
  }, [siteKey, flushWaiters])

  const ensureTurnstile = useCallback(() => {
    if (!siteKey) return
    if (ts()) {
      renderWidget()
      return
    }
    let script = document.querySelector<HTMLScriptElement>('script[src*="turnstile"]')
    if (!script) {
      script = document.createElement('script')
      script.src = TURNSTILE_SRC
      script.async = true
      script.defer = true
      document.head.appendChild(script)
    }
    if (boundScript.current === script) return
    boundScript.current = script
    const el = script
    el.addEventListener('load', renderWidget, { once: true })
    el.addEventListener(
      'error',
      () => {
        // script que falhou fica no head e travaria todas as tentativas: sai de lá e a próxima o injeta de novo
        if (el.isConnected) {
          el.remove()
          Sentry.captureMessage('turnstile script failed to load', {
            level: 'warning',
            tags: { component: 'home-subscribe-form' },
          })
        }
        if (boundScript.current === el) boundScript.current = null
        flushWaiters(null)
      },
      { once: true },
    )
  }, [siteKey, renderWidget, flushWaiters])

  const waitToken = useCallback((): Promise<string | null> => {
    if (token.current) return Promise.resolve(token.current)
    return new Promise((resolve) => {
      let done = false
      const finish = (v: string | null) => {
        if (done) return
        done = true
        waiters.current = waiters.current.filter((w) => w !== finish)
        resolve(v)
      }
      waiters.current.push(finish)
      later(() => finish(null), TOKEN_WAIT_MS)
    })
  }, [later])

  const resetWidget = useCallback(() => {
    token.current = null
    if (widgetId.current) ts()?.reset(widgetId.current)
  }, [])

  // ─── Envio ────────────────────────────────────────────────────────────────
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (status !== 'ready' || inFlight.current) return
    if (inputRef.current && !inputRef.current.validity.valid) {
      setPhase({ k: 'error', code: 'invalid_email' })
      return
    }
    inFlight.current = true
    setPhase({ k: 'sending' })
    const form = e.currentTarget
    try {
      let tok = ''
      if (siteKey) {
        ensureTurnstile()
        const got = await waitToken()
        if (!got) {
          if (mounted.current) setPhase({ k: 'error', code: 'verification' })
          resetWidget()
          return
        }
        tok = got
      }
      const fd = new FormData(form)
      fd.set('turnstile_token', tok)
      baseFd.current = fd
      let res: InlineState
      try {
        res = await action(undefined, fd)
      } catch {
        if (mounted.current) setPhase({ k: 'error', code: 'network' })
        resetWidget()
        return
      }
      resetWidget()
      if (!mounted.current) return
      if (res?.success) {
        setPhase({ k: 'done' })
      } else if (res?.code === 'invalid_email') {
        setPhase({ k: 'error', code: 'invalid_email' })
      } else if (res?.code === 'rate_limited') {
        setPhase({ k: 'error', code: 'rate_limited' })
      } else if (res?.code === 'verification') {
        setPhase({ k: 'error', code: 'verification' })
      } else {
        setPhase({ k: 'error', code: 'network' })
      }
    } finally {
      inFlight.current = false
    }
  }

  useEffect(() => {
    if (phase.k === 'error' && phase.code === 'invalid_email') inputRef.current?.focus()
    if (phase.k === 'done') statusRef.current?.focus()
  }, [phase])

  // ─── Reenviar ─────────────────────────────────────────────────────────────
  function startCooldown() {
    setCooldown(COOLDOWN_S)
    if (interval.current) clearInterval(interval.current)
    interval.current = setInterval(() => {
      setCooldown((c) => (c <= 1 ? 0 : c - 1))
    }, 1000)
  }

  useEffect(() => {
    if (cooldown === 0 && interval.current) {
      clearInterval(interval.current)
      interval.current = null
      setResent(false)
      setResendError(false)
    }
  }, [cooldown])

  // Resposta que chega depois de a contagem acabar: mostra o resultado e reinicia a contagem
  function settleResend(ok: boolean) {
    if (ok) setResent(true)
    else setResendError(true)
    if (!interval.current) startCooldown()
  }

  async function onResend() {
    if (resendLock.current || cooldown > 0 || !baseFd.current) return
    resendLock.current = true
    setResendBusy(true)
    setResendError(false)
    startCooldown()
    try {
      let tok = ''
      if (siteKey) {
        ensureTurnstile()
        resetWidget()
        const got = await waitToken()
        if (!got) {
          if (mounted.current) settleResend(false)
          return
        }
        tok = got
      }
      const fd = new FormData()
      baseFd.current.forEach((v, k) => fd.append(k, v))
      fd.set('turnstile_token', tok)
      let res: InlineState | undefined
      try {
        res = await action(undefined, fd)
      } catch {
        res = undefined
      }
      resetWidget()
      if (!mounted.current) return
      settleResend(!!res?.success)
    } finally {
      resendLock.current = false
      if (mounted.current) setResendBusy(false)
    }
  }

  // ─── Tentar de novo (leitura falhou) ──────────────────────────────────────
  useEffect(() => {
    if (clicked && minDone && !refreshPending) {
      reloadLock.current = false
      setClicked(false)
      setMinDone(false)
    }
  }, [clicked, minDone, refreshPending])

  function onReload() {
    if (reloadLock.current) return
    reloadLock.current = true
    setClicked(true)
    setMinDone(false)
    later(() => setMinDone(true), REFRESH_MIN_MS)
    startRefresh(() => {
      router.refresh()
    })
  }

  // ─── Render ───────────────────────────────────────────────────────────────
  const onBand = variant === 'close'
  const cls = (base: string, tone: 'ok' | 'err' | 'mute') =>
    onBand ? `${base} on-band` : `${base} ${base}--${tone}`
  const msgId = `${uid}-msg`
  const inputId = `${uid}-email`
  const sending = phase.k === 'sending'
  const label = hasSentLetter ? tx('submitNext') : tx('submit')
  const inactive = status !== 'ready'
  const errCode = phase.k === 'error' ? phase.code : null
  const errText =
    errCode === 'invalid_email'
      ? tx('invalidEmail')
      : errCode === 'network'
        ? tx('networkError')
        : errCode === 'rate_limited'
          ? tx('rateLimited')
          : errCode === 'verification'
            ? tx('verification')
            : ''
  const loading = clicked && !(minDone && !refreshPending)
  const root = `hm-form hm-form--${variant}`

  const consentId = `${uid}-consent`
  const showConsent = status === 'ready' && phase.k !== 'done'
  const at = consent.text.indexOf(consent.linkLabel)
  const before = at >= 0 ? consent.text.slice(0, at) : `${consent.text} `
  const after = at >= 0 ? consent.text.slice(at + consent.linkLabel.length) : ''

  const widget = siteKey ? <div ref={widgetEl} className="hm-widget" /> : null

  // Empilhado (até 760 px) a frase fica entre o campo e o botão; ao lado, depois do formulário.
  const consentBlock = showConsent ? (
    <p id={consentId} className="hm-consent">
      {before}
      <a href={consent.href} target="_blank" rel="noopener noreferrer">{consent.linkLabel}</a>
      {after}
    </p>
  ) : null

  const isDone = phase.k === 'done' && status === 'ready'

  return (
    <div ref={rootRef} className={root}>
      {isDone ? (
        <div className={`hm-box${resendError ? ' has-err' : ''}`}>
          <p ref={statusRef} tabIndex={-1} role="status" className={cls('hm-msg', 'ok')}>
            <Icon name="ck" />
            <span>{resent ? tx('resent') : tx('success')}</span>
          </p>
          {resendError ? (
            <p role="alert" className={cls('hm-msg', 'err')}>
              <Icon name="alert" />
              <span>{tx('resendFailed')}</span>
            </p>
          ) : null}
          <button
            type="button"
            className="hm-ghost"
            aria-disabled={cooldown > 0 || resendBusy ? 'true' : undefined}
            onClick={onResend}
          >
            {cooldown > 0 ? tx('resendIn').replace('{s}', String(cooldown)) : tx('resend')}
          </button>
        </div>
      ) : (
        <>
          <form className="hm-nl" onSubmit={onSubmit} noValidate aria-busy={sending || undefined}>
            <label className="hm-sr" htmlFor={inputId}>
              {tx('label')}
            </label>
            <input
              ref={inputRef}
              id={inputId}
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder={tx('placeholder')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onFocus={ensureTurnstile}
              readOnly={sending}
              disabled={inactive}
              aria-invalid={errCode === 'invalid_email' ? 'true' : undefined}
              aria-describedby={[errCode ? msgId : null, showConsent ? consentId : null].filter(Boolean).join(' ') || undefined}
            />
            {newsletterId ? (
              <input type="hidden" name="newsletter_id" value={newsletterId} />
            ) : null}
            <input type="hidden" name="locale" value={locale} />
            <UtmHiddenFields />
            {stacked ? consentBlock : null}
            <button
              className="hm-btn"
              type="submit"
              disabled={!hydrated || inactive || sending}
              aria-disabled={!hydrated || inactive || sending ? 'true' : undefined}
            >
              {sending ? (
                <>
                  <Spinner />
                  <span>{tx('sending')}</span>
                </>
              ) : (
                <span>{errCode === 'verification' ? tx('retry') : label}</span>
              )}
            </button>
          </form>
          <noscript>
            <p className="hm-msg hm-msg--mute">{tx('noscript')}</p>
          </noscript>
          {errCode ? (
            <p id={msgId} role="alert" className={cls('hm-msg', 'err')}>
              <Icon name={errCode === 'invalid_email' ? 'x' : 'alert'} />
              <span>{errText}</span>
            </p>
          ) : null}
          {status === 'paused' ? (
            <p className={cls('hm-msg', 'mute')}>
              <Icon name="info" />
              <span>{tx('paused')}</span>
            </p>
          ) : null}
          {status === 'load_failed' ? (
            <>
              <p role="alert" className={cls('hm-msg', 'err')}>
                <Icon name="alert" />
                <span>{tx('loadFailed')}</span>
              </p>
              <button
                type="button"
                className="hm-ghost hm-retry"
                aria-disabled={loading ? 'true' : undefined}
                aria-busy={loading || undefined}
                onClick={onReload}
              >
                {loading ? (
                  <>
                    <Spinner />
                    <span>{tx('loading')}</span>
                  </>
                ) : (
                  tx('retry')
                )}
              </button>
            </>
          ) : null}
          {stacked ? null : consentBlock}
        </>
      )}
      {widget}
    </div>
  )
}
