'use client'

// Tela de criação (/new) depois de o item existir: ela não troca sozinha para a tela do item.
// Aqui ficam o que um reload reabre e o que "Novo" faz estando em /new.

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

export const LEAVE_FAILED_MESSAGE = 'Could not save the latest changes. You are still on this page.'

// ─── Reload em /new ─────────────────────────────────────────────────────────

const markerKey = (kind: 'blog' | 'newsletter') => `cms:new-item:${kind}`

function isReload(): boolean {
  const entry = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined
  if (entry?.type !== 'reload') return false
  // O tipo vale para o documento inteiro: só conta se o reload foi deste endereço.
  const loaded = new URL(entry.name, window.location.href)
  return loaded.pathname === window.location.pathname && loaded.search === window.location.search
}

/**
 * Guarda o id criado em /new até a tela ser fechada. Um reload não fecha a tela:
 * nesse caso (e só nele) `open` recebe o id de volta.
 */
export function useReopenCreated(
  kind: 'blog' | 'newsletter',
  active: boolean,
  createdId: string | null,
  open: (id: string) => void,
): void {
  // No render, antes de qualquer limpeza de efeito.
  const [reopenId] = useState(() => {
    if (!active || typeof window === 'undefined' || !isReload()) return null
    return window.sessionStorage.getItem(markerKey(kind))
  })
  const openRef = useRef(open)
  openRef.current = open

  useEffect(() => {
    if (!active) return
    const key = markerKey(kind)
    window.sessionStorage.removeItem(key)
    if (reopenId) openRef.current(reopenId)
    return () => window.sessionStorage.removeItem(key)
  }, [active, kind, reopenId])

  useEffect(() => {
    if (active && createdId) window.sessionStorage.setItem(markerKey(kind), createdId)
  }, [active, kind, createdId])
}

// ─── "Novo" estando em /new ─────────────────────────────────────────────────

/**
 * Com o item já criado, um link para o próprio endereço não remontaria a tela. Aqui ele
 * grava o que falta e vai para `?n=`, que a página usa como chave do editor.
 */
export function useBlankOnNew(active: boolean, flush: () => Promise<boolean>): void {
  const router = useRouter()
  const flushRef = useRef(flush)
  flushRef.current = flush

  useEffect(() => {
    if (!active) return
    function handleClick(e: MouseEvent) {
      // Abrir em outra aba não fecha esta.
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const link = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!link || (link.target && link.target !== '_self')) return
      const url = new URL(link.href, window.location.href)
      if (url.origin !== window.location.origin || url.pathname !== window.location.pathname) return
      e.preventDefault()
      e.stopPropagation()
      void flushRef.current().then((ok) => {
        if (!ok) return
        url.searchParams.set('n', String(Date.now()))
        router.push(url.pathname + url.search)
      })
    }
    // Na captura: antes do onClick do <Link>.
    document.addEventListener('click', handleClick, true)
    return () => document.removeEventListener('click', handleClick, true)
  }, [active, router])
}
