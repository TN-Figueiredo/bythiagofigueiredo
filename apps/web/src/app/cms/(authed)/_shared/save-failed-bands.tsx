'use client'

import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { TriangleAlert } from 'lucide-react'
import { markCopied, patchSaveFailure, useSaveFailures, type SaveFailure } from './save-failed'
import './save-failed.css'

// Quantas telas puseram a faixa no seu lugar; sem nenhuma, a do layout mostra.
let screens = 0
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => { listeners.delete(l) }
}
function count(delta: number) {
  screens += delta
  listeners.forEach((l) => l())
}

const reloadPage = () => window.location.reload()

interface Props {
  /** A faixa de reserva do layout; as telas não passam nada. */
  layout?: boolean
  reload?: () => void
}

export function SaveFailedBands({ layout = false, reload = reloadPage }: Props) {
  const failures = useSaveFailures()
  const taken = useSyncExternalStore(subscribe, () => screens > 0, () => false)
  useEffect(() => {
    if (layout) return
    count(1)
    return () => count(-1)
  }, [layout])

  if ((layout && taken) || failures.length === 0) return null
  return (
    <div className="save-failed-stack">
      {failures.map((f) => <Band key={f.id} failure={f} alone={failures.length === 1} reload={reload} />)}
    </div>
  )
}

function Band({ failure, alone, reload }: { failure: SaveFailure; alone: boolean; reload: () => void }) {
  const [asking, setAsking] = useState(false)
  const reloadRef = useRef<HTMLButtonElement>(null)
  const closeQuestion = () => { setAsking(false); reloadRef.current?.focus() }

  function onQuestionKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') { e.stopPropagation(); closeQuestion() }
    if (e.key !== 'Tab') return
    e.preventDefault()
    // Dois botões: Tab e Shift+Tab vão ao outro.
    const other = [...e.currentTarget.querySelectorAll('button')].find((b) => b !== document.activeElement)
    other?.focus()
  }
  const { id, retry, movedText, detail, busy, copied, retried } = failure
  const moved = movedText !== undefined

  const message = busy ? 'Tentando salvar...'
    : copied ? 'Texto copiado. Agora pode recarregar.'
    : moved ? 'Não salvou: mudou em outro lugar. Copie antes de recarregar.'
    : 'Não salvou. Não feche a página.'

  async function tryAgain() {
    patchSaveFailure(id, { busy: true, retried: true })
    try {
      await retry?.()
    } catch { /* segue com o aviso */ } finally {
      patchSaveFailure(id, { busy: false })
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(movedText ?? '')
      markCopied(id)
    } catch { /* sem área de transferência: o texto segue na tela */ }
  }

  return (
    <div className="save-failed-band">
      <TriangleAlert size={16} aria-hidden="true" className="save-failed-icon" />
      <span className="save-failed-msg">
        <span role={moved || busy || retried ? 'status' : 'alert'}>{message}</span>
        {detail && <span className="save-failed-detail">{detail}</span>}
      </span>
      <span className="save-failed-actions">
        {moved ? (
          <>
            {movedText && <button type="button" className="save-failed-btn go" onClick={() => { void copy() }}>{copied ? 'Copiado' : 'Copiar texto'}</button>}
            <button ref={reloadRef} type="button" className="save-failed-btn" onClick={() => (copied && alone ? reload() : setAsking(true))}>Recarregar</button>
          </>
        ) : retry && (
          <button type="button" className="save-failed-btn go" disabled={busy} onClick={() => { void tryAgain() }}>Tentar de novo</button>
        )}
      </span>
      {asking && (
        <div className="save-failed-veil">
          <div className="save-failed-dialog" role="alertdialog" aria-modal="true" onKeyDown={onQuestionKey} aria-label="Recarregar apaga o que está só nesta tela.">
            <p>Recarregar apaga o que está só nesta tela.</p>
            <span className="save-failed-actions">
              <button type="button" autoFocus className="save-failed-btn go" onClick={closeQuestion}>Cancelar</button>
              <button type="button" className="save-failed-btn" onClick={reload}>Recarregar</button>
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
