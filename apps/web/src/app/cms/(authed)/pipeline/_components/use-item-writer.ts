'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { saveFailed, clearSaveFailed, useHoldSaveIds, toCopyText } from '@/app/cms/(authed)/_shared/save-failed'
import { getPipelineItem, updatePipelineItem } from '../actions'

/**
 * Gravação dos campos de um item do Pipeline.
 * - Uma fila: cada gravação usa a versão devolvida pela anterior.
 * - `base` é o valor do servidor de que a pessoa partiu em cada campo. Só grava se o servidor
 *   ainda tem esse valor: o que mudou lá fora nunca é sobrescrito.
 * - `drafts` é o que está na tela nos campos com estado próprio; o dado novo não passa por cima.
 */

export const CHANGED_ELSEWHERE = 'Não salvou: este item mudou em outro lugar. Copie o que digitou e recarregue a página.'

export type WriteOutcome = 'ok' | 'changed' | 'failed'

interface Options {
  toastId: (field: string) => string
  /** Campos com estado próprio na tela (inputs, capa, config social). */
  drafted?: readonly string[]
  /** Campos em que a tela volta ao valor do servidor quando a gravação não entra. */
  revertible?: readonly string[]
  /** Leva o valor do servidor para o estado próprio da tela. */
  sync?: (field: string, value: unknown) => void
  /** Uma gravação entrou na fila / terminou. */
  onState?: (state: 'saving' | WriteOutcome) => void
}

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, stable(v)]))
}
// '' e null são o mesmo campo vazio; o jsonb não guarda a ordem das chaves.
const key = (value: unknown) => JSON.stringify(value === '' || value === undefined ? null : stable(value))
const isConflict = (error: string) => error.includes('Version conflict')

export function useItemWriter<T extends { id: string; version: number }>(initialItem: T, options: Options) {
  const [item, setItemState] = useState(initialItem)
  const itemRef = useRef(item)
  const optionsRef = useRef(options)
  optionsRef.current = options

  const read = (source: object, field: string) => (source as Record<string, unknown>)[field]
  const [refs] = useState(() => ({
    base: Object.fromEntries(Object.entries(initialItem).map(([f, v]) => [f, key(v)])) as Record<string, string>,
    drafts: Object.fromEntries((options.drafted ?? []).map((f) => [f, read(initialItem, f)])) as Record<string, unknown>,
    pending: {} as Record<string, number>,
    /** O que já foi enviado sem resposta de sucesso: o servidor pode ter gravado e a volta se perdido. */
    sent: {} as Record<string, Set<string> | undefined>,
    failed: new Map<string, unknown>(),
    /** O que "Tentar de novo" manda em cada campo, e a função (uma por campo) que a faixa guarda. */
    latest: {} as Record<string, () => unknown>,
    retries: {} as Record<string, () => unknown>,
    timers: new Map<string, { timer: ReturnType<typeof setTimeout>; run: () => void }>(),
    queue: Promise.resolve() as Promise<unknown>,
    inflight: 0,
    generation: 0,
  }))

  useHoldSaveIds([...new Set(Object.keys(initialItem).map(options.toastId))])
  const mountedRef = useRef(true)

  /** Com a tela fechada, o sucesso só tira a faixa que ainda é desta tela. */
  const clearBand = useCallback((field: string) => {
    const id = optionsRef.current.toastId(field)
    if (mountedRef.current) clearSaveFailed(id)
    else if (refs.retries[field]) clearSaveFailed(id, refs.retries[field])
  }, [refs])

  const setItem = useCallback((update: (prev: T) => T) => {
    itemRef.current = update(itemRef.current)
    setItemState(itemRef.current)
  }, [])

  /** Recebe o que veio do servidor, sem mexer no que a pessoa está editando. */
  const adopt = useCallback((data: Partial<T>) => {
    if ((data.version ?? 0) < itemRef.current.version) return
    setItem((prev) => ({ ...prev, ...data }))
    for (const field of Object.keys(data)) {
      const next = read(data, field)
      const value = key(next)
      // Timer armado conta como edição: a pessoa pode ter voltado ao valor de partida.
      if (value === refs.base[field] || refs.pending[field] || refs.timers.has(field)) continue
      if (refs.failed.has(field)) {
        if (key(refs.failed.get(field)) !== value) continue
        refs.failed.delete(field)
        clearBand(field)
      }
      if (field in refs.drafts) {
        const draft = key(refs.drafts[field])
        if (draft !== refs.base[field] && draft !== value) continue
        refs.drafts[field] = next
        optionsRef.current.sync?.(field, next)
      }
      refs.base[field] = value
      delete refs.sent[field]
    }
  }, [refs, setItem, clearBand])

  const refresh = useCallback(async () => {
    const result = await getPipelineItem(itemRef.current.id)
    if (!result.ok || !result.data) return false
    adopt(result.data as Partial<T>)
    return true
  }, [adopt])

  const enqueue = useCallback(<R,>(task: () => Promise<R>): Promise<R> => {
    refs.inflight++
    const done = refs.queue.then(task).finally(() => { refs.inflight-- })
    refs.queue = done.catch(() => {})
    return done
  }, [refs])

  const attempt = useCallback(async (field: string, value: unknown, generation: number): Promise<WriteOutcome> => {
    const changedOutside = () => {
      const server = key(read(itemRef.current, field))
      return server !== refs.base[field] && server !== key(value) && !refs.sent[field]?.has(server)
    }
    if (changedOutside()) return 'changed'
    const send = async () => {
      const sent = (refs.sent[field] ??= new Set())
      const k = key(value)
      const had = sent.has(k) // envio anterior sem resposta continua valendo
      sent.add(k)
      const r = await updatePipelineItem(itemRef.current.id, itemRef.current.version, { [field]: value })
      if (!r.ok && !had) sent.delete(k) // recusado: nada gravou
      return r
    }
    let result = await send()
    if (!result.ok && isConflict(result.error)) {
      if (!(await refresh())) return 'failed'
      if (generation !== refs.generation) return 'ok' // descartado enquanto buscava
      if (changedOutside()) return 'changed'
      result = await send()
    }
    // Conflito de novo sem mudança no campo (ex.: título repetido) é falha comum.
    if (!result.ok) return 'failed'
    delete refs.sent[field]
    refs.base[field] = key(value)
    adopt({ [field]: value, ...(result.data as object) } as Partial<T>)
    return 'ok'
  }, [refs, adopt, refresh])

  const writeRef = useRef<(field: string, value: unknown) => Promise<WriteOutcome>>(async () => 'failed')
  const write = useCallback((field: string, value: unknown): Promise<WriteOutcome> => {
    const generation = refs.generation
    refs.pending[field] = (refs.pending[field] ?? 0) + 1
    optionsRef.current.onState?.('saving')
    return enqueue(async () => {
      let outcome: WriteOutcome = 'failed'
      try {
        if (generation !== refs.generation) return 'ok'
        outcome = await attempt(field, value, generation)
      } catch {
        outcome = 'failed'
      } finally {
        refs.pending[field]!--
      }
      const { toastId, revertible, sync, onState } = optionsRef.current
      onState?.(outcome)
      if (outcome === 'ok') {
        refs.failed.delete(field)
        clearBand(field)
        return outcome
      }
      // Tentar de novo manda o que está na tela; o campo que volta ao valor do servidor manda o que foi digitado.
      const latest = () => revertible?.includes(field) ? value
        : field in refs.drafts ? refs.drafts[field]
        : refs.failed.has(field) ? refs.failed.get(field) : value
      if (!revertible?.includes(field)) refs.failed.set(field, value)
      refs.latest[field] = latest
      const retry = (refs.retries[field] ??= () => writeRef.current(field, refs.latest[field]!()))
      const copy = toCopyText(latest())
      saveFailed(toastId(field), {
        dead: !mountedRef.current,
        ...(outcome === 'changed' ? { movedText: copy } : { text: copy, retry }),
      })
      if (revertible?.includes(field) && !refs.pending[field]) {
        const server = read(itemRef.current, field)
        refs.base[field] = key(server)
        if (field in refs.drafts) refs.drafts[field] = server
        sync?.(field, server)
      }
      return outcome
    })
  }, [refs, enqueue, attempt, clearBand])
  writeRef.current = write

  const cancelTimer = useCallback((field: string) => {
    const waiting = refs.timers.get(field)
    if (waiting) clearTimeout(waiting.timer)
    refs.timers.delete(field)
  }, [refs])

  /** O que a pessoa acabou de pôr num campo com estado próprio. */
  const edit = useCallback((field: string, value: unknown, delayMs: number) => {
    refs.drafts[field] = value
    refs.failed.delete(field)
    cancelTimer(field)
    const run = () => {
      cancelTimer(field)
      void write(field, value)
    }
    refs.timers.set(field, { timer: setTimeout(run, delayMs), run })
  }, [refs, cancelTimer, write])

  const writeNow = useCallback((field: string, value: unknown) => {
    cancelTimer(field)
    if (field in refs.drafts) refs.drafts[field] = value
    return write(field, value)
  }, [refs, cancelTimer, write])

  const flush = useCallback(() => {
    for (const { run } of [...refs.timers.values()]) run()
  }, [refs])

  const hasUnsaved = useCallback(() => refs.timers.size > 0 || refs.inflight > 0 || refs.failed.size > 0, [refs])

  const saveBeforeLeaving = useCallback(async () => {
    flush()
    const settle = async () => {
      let tail: Promise<unknown>
      do {
        tail = refs.queue
        await tail
      } while (tail !== refs.queue)
    }
    await settle()
    for (const [field, value] of [...refs.failed]) void write(field, value)
    await settle()
    return { ok: refs.failed.size === 0 && refs.timers.size === 0 }
  }, [refs, flush, write])

  const discard = useCallback(() => {
    for (const field of [...refs.timers.keys()]) cancelTimer(field)
    for (const field of Object.keys(refs.base)) clearSaveFailed(optionsRef.current.toastId(field))
    refs.failed.clear()
    refs.generation++
  }, [refs, cancelTimer])

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (hasUnsaved()) e.preventDefault() }
    mountedRef.current = true
    window.addEventListener('beforeunload', warn)
    return () => {
      mountedRef.current = false
      window.removeEventListener('beforeunload', warn)
      flush()
    }
  }, [hasUnsaved, flush])

  return { item, mountedRef, itemRef, setItem, adopt, refresh, enqueue, edit, writeNow, flush, hasUnsaved, saveBeforeLeaving, discard }
}
