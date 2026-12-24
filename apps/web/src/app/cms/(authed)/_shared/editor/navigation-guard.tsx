'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { AlertTriangle } from 'lucide-react'
import { toast } from 'sonner'
import { useModalFocusTrap } from './use-modal-focus-trap'

interface NavigationGuardProps {
  hasUnsavedChanges: boolean
  /** `{ ok: false }` mantém a pessoa na tela: sair perderia o texto. */
  onSave?: () => Promise<{ ok: boolean } | void>
  /** A pessoa escolheu "Descartar": nada do que está na tela deve mais ser enviado. */
  onDiscard?: () => void
  /**
   * Para telas que ainda gravam ao desmontar: enquanto devolver true, o clique num link espera o
   * `onSave`. A gravação disparada depois da troca de tela vai para o endereço de destino e é
   * recusada (o Next reencaminha a action com outro Host, e o middleware resolve outro site).
   */
  holdLinksWhen?: (link: HTMLAnchorElement) => boolean
  /** Com mudança pendente, o clique num link pergunta na hora, sem gravar sozinho (manual, no ar). */
  askOnLinks?: boolean
  /** Anúncio da espera para leitor de tela, no idioma dos avisos da tela. */
  waitingLabel?: string
}

const HOLD_LIMIT_MS = 4_000

/** Link dentro do texto em edição: clicar nele não é sair da tela. */
export const inEditableText = (a: Element) => a.closest('[contenteditable="true"]') !== null

/** O link que este clique seguiria para outra tela desta aba, se houver. */
function leavingLink(e: MouseEvent): HTMLAnchorElement | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null
  const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null
  if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return null
  const to = new URL(a.href, window.location.href)
  if (to.origin !== window.location.origin) return null
  return to.pathname === window.location.pathname && to.search === window.location.search ? null : a
}

export function NavigationGuard({ hasUnsavedChanges, onSave, onDiscard, holdLinksWhen, askOnLinks, waitingLabel = 'Salvando antes de sair…' }: NavigationGuardProps) {
  const [showDialog, setShowDialog] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const pendingNavRef = useRef<{ data: unknown; unused: string; url?: string | URL | null; method: 'push' | 'replace' } | null>(null)
  const originalPushRef = useRef<typeof window.history.pushState | null>(null)
  const originalReplaceRef = useRef<typeof window.history.replaceState | null>(null)

  const heldLinkRef = useRef<HTMLAnchorElement | null>(null)
  const holdingRef = useRef(false)
  // Liberado: a troca de endereço do link já esperado passa direto, até o próximo clique.
  const releasedRef = useRef(false)
  const replayingRef = useRef(false)
  const holdRef = useRef({ holdLinksWhen, onSave, askOnLinks })
  holdRef.current = { holdLinksWhen, onSave, askOnLinks }

  const follow = useCallback((a: HTMLAnchorElement) => {
    heldLinkRef.current = null
    releasedRef.current = true
    replayingRef.current = true
    if (a.isConnected) a.click()
    else window.location.assign(a.href)
    replayingRef.current = false
  }, [])

  useEffect(() => {
    // A tela saiu durante a espera (Voltar, router.push): o link antigo não vale mais.
    let gone = false
    async function hold(e: MouseEvent) {
      if (replayingRef.current) return
      const a = leavingLink(e)
      if (!a) return
      releasedRef.current = false
      const { holdLinksWhen: pending, onSave: save, askOnLinks: ask } = holdRef.current
      if (!pending?.(a)) return
      e.preventDefault()
      e.stopPropagation()
      // Um segundo clique durante a espera só troca o destino.
      heldLinkRef.current = a
      if (holdingRef.current) return
      if (ask) {
        setShowDialog(true)
        return
      }
      holdingRef.current = true
      setWaiting(true)
      let ok = false
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        const result = await Promise.race([
          save?.(),
          new Promise<{ ok: false }>((resolve) => {
            timer = setTimeout(() => resolve({ ok: false }), HOLD_LIMIT_MS)
          }),
        ])
        ok = result?.ok !== false
      } catch {
        ok = false
      } finally {
        clearTimeout(timer)
        holdingRef.current = false
        setWaiting(false)
      }
      const target = heldLinkRef.current
      if (gone || !target) return
      if (ok) follow(target)
      else setShowDialog(true)
    }
    window.addEventListener('click', hold, true)
    return () => {
      gone = true
      heldLinkRef.current = null
      window.removeEventListener('click', hold, true)
    }
  }, [follow])

  const leave = useCallback(() => {
    setShowDialog(false)
    const link = heldLinkRef.current
    if (link) {
      follow(link)
      return
    }
    const nav = pendingNavRef.current
    pendingNavRef.current = null
    if (nav) {
      const orig = nav.method === 'push' ? originalPushRef.current : originalReplaceRef.current
      orig?.call(window.history, nav.data, nav.unused, nav.url)
    }
  }, [follow])

  const handleDiscard = useCallback(() => {
    onDiscard?.()
    leave()
  }, [onDiscard, leave])

  const handleCancel = useCallback(() => {
    setShowDialog(false)
    pendingNavRef.current = null
    heldLinkRef.current = null
  }, [])

  const handleSaveAndLeave = useCallback(async () => {
    const result = await onSave?.()
    if (result && !result.ok) {
      handleCancel()
      toast.error('Não foi possível salvar. Você continua nesta página.')
      return
    }
    leave()
  }, [onSave, leave, handleCancel])

  useModalFocusTrap(dialogRef, showDialog, handleCancel)

  useEffect(() => {
    if (!hasUnsavedChanges) return

    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault()
    }

    const origPush = window.history.pushState.bind(window.history)
    const origReplace = window.history.replaceState.bind(window.history)
    originalPushRef.current = origPush
    originalReplaceRef.current = origReplace

    // Mesma página (o roteador do Next reescreve o próprio endereço): não é saída.
    function staysHere(url?: string | URL | null) {
      if (url === undefined || url === null || url === '') return true
      const next = new URL(url, window.location.href)
      return next.pathname === window.location.pathname && next.search === window.location.search
    }

    function guardedPushState(data: unknown, unused: string, url?: string | URL | null) {
      if (releasedRef.current || staysHere(url)) return origPush(data, unused, url)
      pendingNavRef.current = { data, unused, url, method: 'push' }
      queueMicrotask(() => setShowDialog(true))
    }

    function guardedReplaceState(data: unknown, unused: string, url?: string | URL | null) {
      if (releasedRef.current || staysHere(url)) return origReplace(data, unused, url)
      const targetPath = typeof url === 'string'
        ? new URL(url, window.location.origin).pathname
        : url?.pathname
      if (targetPath && targetPath.includes('/edit')) {
        const isEditorRedirect =
          (targetPath.includes('/cms/newsletters/') || targetPath.includes('/cms/blog/'))
        if (isEditorRedirect) {
          return origReplace(data, unused, url)
        }
      }
      pendingNavRef.current = { data, unused, url, method: 'replace' }
      queueMicrotask(() => setShowDialog(true))
    }

    window.history.pushState = guardedPushState as typeof window.history.pushState
    window.history.replaceState = guardedReplaceState as typeof window.history.replaceState
    window.addEventListener('beforeunload', handleBeforeUnload)

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      window.history.pushState = origPush
      window.history.replaceState = origReplace
    }
  }, [hasUnsavedChanges])

  const announcement = (
    <div role="status" className="sr-only">
      {waiting ? waitingLabel : ''}
    </div>
  )
  const dialog = showDialog && (
    <div className="navguard-scrim">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="navguard-title" className="navguard-dialog">
        <div className="navguard-header">
          <div className="navguard-ico">
            <AlertTriangle size={16} />
          </div>
          <h3 id="navguard-title" className="navguard-title">Alterações não salvas</h3>
        </div>
        <p className="navguard-text">Você tem edições que ainda não foram salvas.</p>
        <div className="navguard-actions">
          <button type="button" onClick={handleDiscard} className="btn sm danger">
            Descartar
          </button>
          <button type="button" onClick={handleCancel} className="btn sm">
            Cancelar
          </button>
          {onSave && (
            <button type="button" onClick={handleSaveAndLeave} className="btn sm primary">
              Salvar e sair
            </button>
          )}
        </div>
      </div>
    </div>
  )

  return (
    <>
      {announcement}
      {dialog}
    </>
  )
}
