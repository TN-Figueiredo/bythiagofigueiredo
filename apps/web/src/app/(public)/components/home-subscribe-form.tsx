'use client'

import { useRef, useState, useTransition } from 'react'
import type { InlineState } from '../actions/newsletter-inline'
import { UtmHiddenFields } from '@/components/newsletter/utm-hidden-fields'

declare global {
  interface Window {
    turnstile?: {
      render(el: HTMLElement, opts: { sitekey: string; callback: (tok: string) => void }): string
      reset(id?: string): void
    }
  }
}

type Props = {
  newsletterId: string
  locale: string
  placeholder: string
  submitLabel: string
  successText: string
  turnstileText: string
  // Server action recebida por prop (não importar server action em client component)
  action: (prev: InlineState | undefined, formData: FormData) => Promise<InlineState>
}

export function HomeSubscribeForm({ newsletterId, locale, placeholder, submitLabel, successText, turnstileText, action }: Props) {
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [, startTransition] = useTransition()
  const tsRef = useRef<HTMLDivElement>(null)
  const widgetRef = useRef<string | null>(null)
  const loadedRef = useRef(false)
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY

  // Turnstile só carrega quando a pessoa toca no campo (nada de script de terceiro em toda visita)
  function loadTurnstile() {
    if (!siteKey || loadedRef.current) return
    loadedRef.current = true
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'
    script.async = true
    script.defer = true
    script.onload = () => {
      if (window.turnstile && tsRef.current) {
        widgetRef.current = window.turnstile.render(tsRef.current, { sitekey: siteKey, callback: (tok) => setToken(tok) })
      }
    }
    document.head.appendChild(script)
  }

  function handleAction(formData: FormData) {
    setError(null)
    if (siteKey && !token) {
      setError(turnstileText)
      return
    }
    if (token) formData.set('turnstile_token', token)
    setPending(true)
    startTransition(async () => {
      const result = await action(undefined, formData)
      if (result.success) {
        setDone(true)
      } else {
        setError(result.error ?? null)
        if (window.turnstile && widgetRef.current) window.turnstile.reset(widgetRef.current)
        setToken(null)
      }
      setPending(false)
    })
  }

  if (done) {
    return <p role="status" style={{ marginTop: 18, fontSize: 14, color: 'var(--pb-accent)' }}>{successText}</p>
  }

  return (
    <form action={handleAction} className="flex flex-col sm:flex-row gap-2 flex-wrap" style={{ marginTop: 18 }}>
      <input type="hidden" name="newsletter_id" value={newsletterId} />
      <input type="hidden" name="locale" value={locale} />
      <UtmHiddenFields />
      <label htmlFor="subscribe-email" className="sr-only">{placeholder}</label>
      <input
        id="subscribe-email"
        name="email"
        type="email"
        required
        placeholder={placeholder}
        onFocus={loadTurnstile}
        onInput={loadTurnstile}
        className="font-mono"
        style={{ flex: 1, padding: '12px 16px', border: '2px dashed var(--pb-line)', borderRadius: 0, background: 'var(--pb-bg)', color: 'var(--pb-ink)', fontSize: 14, outline: 'none', minWidth: 0 }}
      />
      <button
        type="submit"
        disabled={pending}
        aria-label={submitLabel}
        className="hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pb-accent)] transition-transform duration-200 disabled:opacity-50"
        style={{ padding: '12px 20px', background: 'var(--pb-ink)', color: 'var(--pb-bg)', border: 'none', borderRadius: 0, fontSize: 13, fontWeight: 600, cursor: 'pointer', letterSpacing: '0.04em' }}
      >
        {submitLabel}
      </button>
      {siteKey ? <div ref={tsRef} className="w-full" /> : null}
      {error && <p role="alert" className="w-full" style={{ fontSize: 12, color: 'var(--pb-yt)', margin: 0 }}>{error}</p>}
    </form>
  )
}
