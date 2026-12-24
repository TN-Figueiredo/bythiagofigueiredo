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

/** Diálogo, menu e seletor abertos: quem não tem um destes papéis marca com `data-holding`. */
const OPEN_SURFACE = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-holding]'

/** Envolve uma ação: enquanto ela não termina, inclusive por exceção, a troca espera. */
export type Holding = <T>(action: () => Promise<T>) => Promise<T>

/**
 * Trava única da troca de tela. Chama `leave` só com `ready` e a pessoa fora de campo e de
 * composição de teclado, sem ação em curso e sem nada aberto (inclusive o seletor de arquivo).
 */
export function useLeaveWhenIdle(ready: boolean, leave: () => void): Holding {
  const composingRef = useRef(false)
  const actionsRef = useRef(0)
  const pickerRef = useRef(false)
  const scheduleRef = useRef<() => void>(() => {})

  useEffect(() => {
    const isFileInput = (e: Event) => e.target instanceof HTMLInputElement && e.target.type === 'file'
    const start = () => { composingRef.current = true }
    const end = () => {
      composingRef.current = false
      scheduleRef.current()
    }
    const click = (e: Event) => { if (isFileInput(e)) pickerRef.current = true }
    const picked = (e: Event) => {
      if (!isFileInput(e)) return
      pickerRef.current = false
      scheduleRef.current()
    }
    // Com o seletor do sistema aberto a página não recebe toque nem tecla (e nem todo
    // navegador avisa o cancelamento).
    const input = () => { pickerRef.current = false }
    const listeners: [string, (e: Event) => void][] = [
      ['compositionstart', start], ['compositionend', end], ['click', click],
      ['change', picked], ['cancel', picked], ['pointerdown', input], ['keydown', input],
    ]
    for (const [type, fn] of listeners) document.addEventListener(type, fn, true)
    return () => {
      for (const [type, fn] of listeners) document.removeEventListener(type, fn, true)
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let wasHeld = false
    const tick = () => {
      // O compositionend reagenda.
      if (composingRef.current) return
      const held = actionsRef.current > 0 || pickerRef.current || isBusy() || !!document.querySelector(OPEN_SURFACE)
      // Menu fechado não avisa: conferir de novo, e só sair depois de uma folga inteira livre.
      if (held || wasHeld) {
        wasHeld = held
        timer = setTimeout(tick, LEAVE_GRACE_MS)
        return
      }
      leave()
    }
    const schedule = () => {
      clearTimeout(timer)
      wasHeld = false
      timer = setTimeout(tick, LEAVE_GRACE_MS)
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

  return useCallback<Holding>(async (action) => {
    actionsRef.current++
    try {
      return await action()
    } finally {
      actionsRef.current--
      scheduleRef.current()
    }
  }, [])
}

// ─── Reload em /new ─────────────────────────────────────────────────────────

const markerKey = (kind: 'blog' | 'newsletter') => `cms:new-item:${kind}`

function isReload(): boolean {
  const entry = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined
  // O tipo vale para o documento inteiro: só conta se o reload foi desta página.
  return entry?.type === 'reload' && new URL(entry.name, window.location.href).pathname === window.location.pathname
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
  const editor = richEditor(el)
  if (editor) return { field, start: editor.state.selection.from, end: editor.state.selection.to }
  return { field, ...plainSelection(el) }
}

/** Posição do cursor, em caracteres, num contenteditable sem editor próprio. */
function plainSelection(el: Element): { start: number | null; end: number | null } {
  const selection = window.getSelection()
  if (!selection?.rangeCount) return { start: null, end: null }
  const range = selection.getRangeAt(0)
  if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) return { start: null, end: null }
  const offset = (node: Node, at: number) => {
    const before = document.createRange()
    before.selectNodeContents(el)
    before.setEnd(node, at)
    return before.toString().length
  }
  return { start: offset(range.startContainer, range.startOffset), end: offset(range.endContainer, range.endOffset) }
}

/** Sem posição conhecida, o fim do texto: nunca o início. */
function placeCaret(el: Element, start: number | null, end: number | null): void {
  const point = (at: number | null): [Node, number] => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    let left = at
    let last: Node | null = null
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      last = node
      const length = node.textContent?.length ?? 0
      if (left !== null) {
        if (left <= length) return [node, left]
        left -= length
      }
    }
    return last ? [last, last.textContent?.length ?? 0] : [el, el.childNodes.length]
  }
  const range = document.createRange()
  range.setStart(...point(start))
  range.setEnd(...point(end))
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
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
      // A marca fica no próprio campo ou em volta dele.
      const el = marked?.matches('input, textarea, [contenteditable="true"]')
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
      // Campo recolhido não recebe foco.
      el.closest('details')?.setAttribute('open', '')
      ;(el as HTMLElement).focus()
      if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
        if (start !== null && end !== null) el.setSelectionRange(start, end)
      } else {
        placeCaret(el, start, end)
      }
    }
    restore()
    return () => clearTimeout(timer)
  }, [focus])
}
