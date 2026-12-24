'use client'

import { useState, useEffect, useRef, useId } from 'react'
import Link from 'next/link'
import type { HeaderLocale, HeaderTheme, HeaderVariant, HeaderCtaVariant } from './header-types'
import { buildNavItems } from './header-types'
import { useActiveNav } from './use-active-nav'
import { HeaderCTAs } from './header-ctas'
import { ThemeToggle } from './theme-toggle'
import { useModalFocusTrap } from '@/app/cms/(authed)/_shared/editor/use-modal-focus-trap'

type Props = {
  locale: HeaderLocale
  currentTheme: HeaderTheme
  variant: HeaderVariant
  ctas: HeaderCtaVariant
  t: Record<string, string>
  channelUrl?: string | null
}

export function MobileNavDrawer({ locale, currentTheme, variant, ctas, t, channelUrl }: Props) {
  const [open, setOpen] = useState(false)
  const current = useActiveNav()
  const items = buildNavItems(locale, variant, t)

  const drawerRef = useRef<HTMLDivElement>(null)
  const menuBtnRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  const panelId = useId()

  // Foco entra na gaveta ao abrir; Tab fica preso nela e Esc fecha.
  useModalFocusTrap(drawerRef, open, () => setOpen(false))

  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden'
      return () => { document.body.style.overflow = '' }
    }
  }, [open])

  // Fecha ao voltar no navegador e ao chegar na largura do menu do computador (o botão some ali).
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    const desktop = window.matchMedia?.('(min-width: 1120px)')
    const onResize = (e: MediaQueryListEvent) => { if (e.matches) close() }
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) close() }
    window.addEventListener('pageshow', onShow)
    window.addEventListener('popstate', close)
    desktop?.addEventListener('change', onResize)
    return () => {
      window.removeEventListener('pageshow', onShow)
      window.removeEventListener('popstate', close)
      desktop?.removeEventListener('change', onResize)
    }
  }, [open])

  // Volta explícita ao botão: no Safari o clique não foca o botão, e o hook devolveria o foco ao body.
  useEffect(() => {
    if (wasOpen.current && !open) {
      if (window.matchMedia?.('(min-width: 1120px)')?.matches) {
        menuBtnRef.current?.closest('header')?.querySelector<HTMLElement>('a[href]')?.focus() // link da marca, visível nas duas larguras
      } else menuBtnRef.current?.focus()
    }
    wasOpen.current = open
  }, [open])

  return (
    <>
      <div className="flex items-center gap-0 min-[1120px]:hidden">
        <ThemeToggle currentTheme={currentTheme} size={44} />
        <button
          ref={menuBtnRef}
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          aria-expanded={open}
          aria-controls={panelId}
          style={{
            width: 44,
            height: 44,
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'flex-start',
            gap: 4,
            padding: '2px 12px',
          }}
        >
          <span style={{ width: 20, height: 2, background: 'var(--pb-ink)', borderRadius: 1 }} />
          <span style={{ width: 20, height: 2, background: 'var(--pb-ink)', borderRadius: 1 }} />
          <span style={{ width: 14, height: 2, background: 'var(--pb-ink)', borderRadius: 1 }} />
        </button>
      </div>

      {open && (
        <div
          ref={drawerRef}
          id={panelId}
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 1000,
            background: 'var(--pb-bg)',
            overflowY: 'auto',
          }}
        >
          <div className="pl-7 pr-1.5 min-[360px]:pr-7" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', height: 44, marginTop: 44 }}>
            <button
              onClick={() => setOpen(false)}
              aria-label="Close menu"
              style={{
                width: 44,
                height: 44,
                background: 'transparent',
                border: '1px dashed var(--pb-line)',
                borderRadius: 6,
                cursor: 'pointer',
                color: 'var(--pb-ink)',
                fontSize: 20,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              ✕
            </button>
          </div>

          <div style={{ padding: '0 28px 28px' }}>
            <div
              className="font-caveat"
              style={{ fontSize: 17, color: 'var(--pb-accent)', opacity: 0.85, transform: 'rotate(-1deg)', marginBottom: 24 }}
            >
              — blog + canal —
            </div>

            <nav aria-label="Mobile navigation">
              {items.map((item) => {
                const isActive = item.key === current
                const style = {
                  display: 'flex' as const,
                  alignItems: 'center' as const,
                  gap: 4,
                  padding: '14px 0',
                  paddingLeft: isActive ? 14 : 0,
                  borderLeft: isActive ? '3px solid var(--pb-accent)' : '3px solid transparent',
                  color: isActive ? 'var(--pb-ink)' : 'var(--pb-muted)',
                  fontWeight: isActive ? 600 : 400,
                  fontSize: 15,
                  textDecoration: 'none' as const,
                  transition: 'color 0.15s ease',
                }
                return (
                  <div key={item.key}>
                    {item.external ? (
                      <a
                        href={item.href}
                        data-active={isActive ? 'true' : undefined}
                        target="_blank"
                        rel="noopener"
                        style={style}
                      >
                        {item.label}<span style={{ fontSize: 10, opacity: 0.7 }}>↗</span>
                      </a>
                    ) : (
                      <Link
                        href={item.href}
                        data-active={isActive ? 'true' : undefined}
                        onClick={() => setOpen(false)}
                        style={style}
                      >
                        {item.label}
                      </Link>
                    )}
                    {/* Divisória em elemento próprio: a opacidade não pode pegar o texto. */}
                    <span aria-hidden="true" style={{ display: 'block', height: 1, background: 'var(--pb-line)', opacity: 0.15 }} />
                  </div>
                )
              })}
            </nav>

            <div style={{ borderTop: '1px dashed var(--pb-line)', marginTop: 16, paddingTop: 16 }}>
              <HeaderCTAs variant={ctas} locale={locale} t={t} channelUrl={channelUrl} />
            </div>
          </div>
        </div>
      )}
    </>
  )
}
