'use client'

// Tela de criação (/new) depois de o item existir: ela não troca sozinha para a tela do item.
// Aqui ficam o que um reload reabre e o aviso de saída enquanto o item ainda não existe.

import { useCallback, useEffect, useRef, useState } from 'react'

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

// ─── Sair antes de o item existir ───────────────────────────────────────────

const UNCREATED_MESSAGE = 'This draft has not been created yet. Leave and lose the text?'

/** Há texto no HTML do editor? Um documento vazio é `<p></p>`. */
export const hasHtmlText = (html: string) => /<img\b/i.test(html) || html.replace(/<[^>]*>|&nbsp;/g, '').trim() !== ''

/**
 * Sem id não há autosave nem cópia local: enquanto há texto, fechar, recarregar ou clicar num
 * link pergunta antes. Devolve a mesma pergunta para as saídas por código.
 */
export function useWarnUncreated(active: boolean, onLeave?: () => void): () => boolean {
  const onLeaveRef = useRef(onLeave)
  onLeaveRef.current = onLeave
  useEffect(() => {
    if (!active) return
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault()
    }
    function handleClick(e: MouseEvent) {
      // Abrir em outra aba não fecha esta.
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const link = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return
      // Link dentro do texto em edição não navega: não há saída a confirmar.
      if (link.closest('[contenteditable="true"]')) return
      const url = new URL(link.href, window.location.href)
      if (url.pathname === window.location.pathname && url.search === window.location.search) return
      if (window.confirm(UNCREATED_MESSAGE)) {
        onLeaveRef.current?.()
        return
      }
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    // Na captura: antes do onClick do <Link>.
    document.addEventListener('click', handleClick, true)
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      document.removeEventListener('click', handleClick, true)
    }
  }, [active])

  return useCallback(() => {
    if (!active) return true
    const leave = window.confirm(UNCREATED_MESSAGE)
    if (leave) onLeaveRef.current?.()
    return leave
  }, [active])
}
