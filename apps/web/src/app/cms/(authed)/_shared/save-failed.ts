import { useEffect, useRef, useSyncExternalStore } from 'react'

/**
 * Textos que não salvaram. Ficam até quem gravou chamar `clearSaveFailed` com o mesmo id
 * (um por item/campo). Vivem fora do React: sobrevivem à troca de página.
 */
export interface SaveFailure {
  id: string
  retry?: () => unknown
  /** Presente quando o item mudou em outro lugar: o que a pessoa escreveu, para copiar. */
  movedText?: string
  /** O que está pendente: vira texto para copiar se a faixa ficar órfã. */
  text?: string
  /** O conteúdo inteiro, para a mesma tela o pôr de volta ao abrir de novo. */
  draft?: { content: unknown; rev: number }
  /** Qual item, quando o texto já não está na tela. */
  detail?: string
  busy?: boolean
  copied?: boolean
  /** Já houve uma nova tentativa: não anuncia outra vez como alerta. */
  retried?: boolean
}

type Info = Pick<SaveFailure, 'retry' | 'movedText' | 'detail' | 'text' | 'draft'> & {
  /** A tela que gravou já fechou: não pode tomar o lugar da faixa de uma tela viva. */
  dead?: boolean
}

let failures: readonly SaveFailure[] = []
const listeners = new Set<() => void>()
const NONE: readonly SaveFailure[] = []
/** Ids de uma tela viva, com a contagem de telas. */
const held = new Map<string, number>()
let serial = 0
const orphanId = (id: string) => `${id}:anterior-${++serial}`
/** Um id só de uma instância de tela. */
export const newSaveFailureId = (prefix: string) => `${prefix}:${++serial}`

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

/** A área de transferência guarda um texto só: copiar um desfaz o "copiado" dos outros. */
export const markCopied = (id: string) => set(failures.map((f) => ({ ...f, copied: f.id === id })))

/** O que a tela deve pôr de volta ao abrir de novo. */
export function saveFailureDraft(id: string) {
  const f = failures.find((x) => x.id === id)
  return f?.retry ? f.draft : undefined
}

export function saveFailed(id: string, info: Info = {}) {
  const pending = info.movedText ?? info.text
  if (info.dead && held.has(id) && pending !== undefined) {
    // A tela viva já abriu com este mesmo texto.
    if (failures.some((f) => f.id === id && f.draft && f.text === pending)) return
    // Campo apagado: nada para copiar, e a faixa da tela viva fica como está.
    if (pending) set([...failures, { id: orphanId(id), movedText: pending, detail: info.detail, copied: false }])
    if (pending || failures.some((f) => f.id === id)) return
  }
  const next = { retry: info.retry, movedText: info.movedText, text: info.text, draft: info.draft, detail: info.detail, copied: false }
  if (failures.some((f) => f.id === id)) patchSaveFailure(id, next)
  else set([...failures, { id, ...next }])
}

/** `retry`: só tira a faixa se ela ainda for desta tentativa (tela que já fechou). */
export function clearSaveFailed(id: string, retry?: SaveFailure['retry']) {
  if (failures.some((f) => f.id === id && (!retry || f.retry === retry))) set(failures.filter((f) => f.id !== id))
}

/** Para copiar e colar: sem marcação, com um respiro entre os parágrafos. */
export function htmlToPlainText(html: string): string {
  const spaced = html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h[1-6]|li|blockquote|pre|tr)>/gi, '$&\n\n')
  const body = new DOMParser().parseFromString(spaced, 'text/html').body
  return (body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim()
}

/** O mesmo para um valor qualquer: texto, lista ou o conteúdo estruturado de uma seção. */
export function toCopyText(value: unknown): string {
  // Só o que o editor gera conta como marcação: `<meu>` digitado fica como está.
  if (typeof value === 'string') return /<\/(p|h[1-6]|ul|ol|li|blockquote|pre|div|table)>|<br\s*\/?>/i.test(value) ? htmlToPlainText(value) : value
  if (typeof value === 'number') return String(value)
  if (!value || typeof value !== 'object') return ''
  // `id` e `type` são estrutura, não texto de ninguém.
  const parts = Object.entries(value).filter(([k]) => k !== 'id' && k !== 'type').map(([, v]) => toCopyText(v))
  return parts.filter(Boolean).join('\n\n')
}

export function resetSaveFailures() {
  held.clear()
  set(NONE)
}

/** A faixa de antes passa a outro id, só com o texto: gravar na tela viva não a apaga. */
export function orphanSaveFailure(id: string) {
  set(failures.flatMap((f) => {
    const pending = f.movedText ?? f.text
    if (f.id !== id || pending === undefined) return [f]
    // Sem texto não há o que copiar.
    return pending ? [{ id: orphanId(id), movedText: pending, detail: f.detail, copied: false }] : []
  }))
}

/**
 * A tela viva segura os seus ids: o sucesso dela não apaga o texto que ficou de antes.
 * `restores`: esta tela põe o rascunho de volta, então a faixa continua sendo dela.
 */
export function useHoldSaveIds(ids: readonly string[], restores = false) {
  const mine = useRef(new Set<string>())
  const key = JSON.stringify(ids)
  useEffect(() => {
    const list = JSON.parse(key) as string[]
    for (const id of list) {
      // `mine`: o efeito que roda de novo não torna órfã a faixa da própria tela.
      // Campo apagado (sem texto) segue com "Tentar de novo".
      const old = failures.find((f) => f.id === id)
      if (!held.has(id) && !mine.current.has(id) && !(restores && old?.draft) && (old?.movedText || old?.text)) orphanSaveFailure(id)
      mine.current.add(id)
      held.set(id, (held.get(id) ?? 0) + 1)
    }
    return () => {
      for (const id of list) {
        const left = (held.get(id) ?? 1) - 1
        if (left > 0) held.set(id, left)
        else held.delete(id)
      }
    }
  }, [key, restores])
}

export const useSaveFailures = () => useSyncExternalStore(subscribe, () => failures, () => NONE)
