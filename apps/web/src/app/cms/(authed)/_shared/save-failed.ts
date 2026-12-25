import { useSyncExternalStore } from 'react'

/**
 * Textos que não salvaram. Ficam até quem gravou chamar `clearSaveFailed` com o mesmo id
 * (um por item/campo). Vivem fora do React: sobrevivem à troca de página.
 */
export interface SaveFailure {
  id: string
  retry?: () => unknown
  /** Presente quando o item mudou em outro lugar: o que a pessoa escreveu, para copiar. */
  movedText?: string
  /** Qual item, quando o texto já não está na tela. */
  detail?: string
  busy?: boolean
  copied?: boolean
  /** Já houve uma nova tentativa: não anuncia outra vez como alerta. */
  retried?: boolean
}

type Info = Pick<SaveFailure, 'retry' | 'movedText' | 'detail'>

let failures: readonly SaveFailure[] = []
const listeners = new Set<() => void>()
const NONE: readonly SaveFailure[] = []

function set(next: readonly SaveFailure[]) {
  failures = next
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

export function patchSaveFailure(id: string, patch: Partial<SaveFailure>) {
  if (failures.some((f) => f.id === id)) set(failures.map((f) => (f.id === id ? { ...f, ...patch } : f)))
}

export function saveFailed(id: string, info: Info = {}) {
  const next = { retry: info.retry, movedText: info.movedText, detail: info.detail, copied: false }
  if (failures.some((f) => f.id === id)) patchSaveFailure(id, next)
  else set([...failures, { id, ...next }])
}

export function clearSaveFailed(id: string) {
  if (failures.some((f) => f.id === id)) set(failures.filter((f) => f.id !== id))
}

export const resetSaveFailures = () => set(NONE)

export const useSaveFailures = () => useSyncExternalStore(subscribe, () => failures, () => NONE)
