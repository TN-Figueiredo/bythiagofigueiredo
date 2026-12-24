'use client'

// Saída da tela de criação (/new) para a tela do item: quando sair, o que volta ao
// reabrir depois de um reload e onde fica o cursor na tela nova.

import { useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react'

/** Folga para o foco que só passa de um campo a outro não contar como saída. */
export const LEAVE_GRACE_MS = 400

const BUSY = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"]'

function isBusy(): boolean {
  return !!document.activeElement?.closest(BUSY)
}

/** Chama `leave` só com `ready` e a pessoa fora de campo, diálogo e composição de teclado. */
export function useLeaveWhenIdle(ready: boolean, leave: () => void): void {
  const composingRef = useRef(false)
  const scheduleRef = useRef<() => void>(() => {})

  useEffect(() => {
    const start = () => { composingRef.current = true }
    const end = () => {
      composingRef.current = false
      scheduleRef.current()
    }
    document.addEventListener('compositionstart', start)
    document.addEventListener('compositionend', end)
    return () => {
      document.removeEventListener('compositionstart', start)
      document.removeEventListener('compositionend', end)
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (!composingRef.current && !isBusy()) leave()
      }, LEAVE_GRACE_MS)
    }
    scheduleRef.current = schedule
    document.addEventListener('focusout', schedule)
    schedule()
    return () => {
      clearTimeout(timer)
      scheduleRef.current = () => {}
      document.removeEventListener('focusout', schedule)
    }
  }, [ready, leave])
}

// ─── Reload em /new ─────────────────────────────────────────────────────────

const markerKey = (kind: 'blog' | 'newsletter') => `cms:new-item:${kind}`

function isReload(): boolean {
  const entry = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined
  return entry?.type === 'reload'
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

// ─── Foco e cursor ──────────────────────────────────────────────────────────

/** Campo marcado com `data-handoff-field`, igual nas duas telas. */
export interface HandoffFocus {
  field: string
  start: number | null
  end: number | null
}

interface RichEditor {
  state: { selection: { from: number; to: number } }
  commands: { focus: () => void; setTextSelection: (range: { from: number; to: number }) => void }
}

const richEditor = (el: Element) => (el as Element & { editor?: RichEditor }).editor

export function captureFocus(): HandoffFocus | null {
  const el = typeof document === 'undefined' ? null : document.activeElement
  const field = el?.closest('[data-handoff-field]')?.getAttribute('data-handoff-field')
  if (!el || !field) return null
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    return { field, start: el.selectionStart, end: el.selectionEnd }
  }
  const selection = richEditor(el)?.state.selection
  return { field, start: selection?.from ?? null, end: selection?.to ?? null }
}

/** Para a tela antiga: o foco de agora ou, se ela já saiu, o que tinha ao sair. */
export function useCaptureFocus(): () => HandoffFocus | null {
  const lastRef = useRef<HandoffFocus | null>(null)
  useLayoutEffect(() => {
    // O Strict Mode limpa e monta de novo: só vale a limpeza da saída de verdade.
    lastRef.current = null
    return () => { lastRef.current = captureFocus() }
  }, [])
  return useCallback(() => captureFocus() ?? lastRef.current, [])
}

const RETRY_MS = 50
const MAX_TRIES = 40

/** Para a tela nova: devolve foco e cursor. Sem foco na origem, não força nenhum. */
export function useRestoreFocus(focus: HandoffFocus | null | undefined): void {
  useEffect(() => {
    if (!focus) return
    let tries = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const restore = () => {
      const marked = document.querySelector(`[data-handoff-field="${focus.field}"]`)
      const el = marked?.matches('input, textarea')
        ? marked
        : marked?.querySelector('[contenteditable="true"], textarea')
      // O corpo monta depois da tela.
      if (!el) {
        if (++tries < MAX_TRIES) timer = setTimeout(restore, RETRY_MS)
        return
      }
      // A pessoa já escolheu outro campo: não tirar.
      if (document.activeElement !== el && isBusy()) return
      const { start, end } = focus
      const editor = richEditor(el)
      if (editor) {
        editor.commands.focus()
        if (start !== null && end !== null) editor.commands.setTextSelection({ from: start, to: end })
        return
      }
      ;(el as HTMLElement).focus()
      if ((el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) && start !== null && end !== null) {
        el.setSelectionRange(start, end)
      }
    }
    restore()
    return () => clearTimeout(timer)
  }, [focus])
}
