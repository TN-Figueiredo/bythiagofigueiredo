'use client'

import type { CSSProperties, MouseEvent, ReactNode } from 'react'

type Props = {
  href: string
  className?: string
  style?: CSSProperties
  /** Fecha o que cobre a página (gaveta do menu) antes de rolar e focar. */
  onJump?: () => void
  children: ReactNode
}

/** Link para `href` que, se a página tem o formulário `#carta` habilitado, rola até ele. */
export function NewsletterJump({ href, className, style, onJump, children }: Props) {
  function onClick(e: MouseEvent<HTMLAnchorElement>) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const section = document.getElementById('carta')
    const input = section?.querySelector<HTMLInputElement>('input[type="email"]')
    if (!section || !input || input.disabled) return
    e.preventDefault()
    const jump = () => {
      // 'instant', não 'auto': o html tem scroll-behavior: smooth.
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      section.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'start' })
      input.focus({ preventScroll: true })
    }
    if (!onJump) return jump()
    onJump()
    requestAnimationFrame(jump)
  }

  return (
    <a href={href} className={className} style={style} onClick={onClick}>
      {children}
    </a>
  )
}
