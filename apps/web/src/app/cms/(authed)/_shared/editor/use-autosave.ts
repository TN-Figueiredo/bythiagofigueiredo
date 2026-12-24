'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

export type SaveState = 'saving' | 'saved' | 'unsaved' | 'error' | 'offline'
export type SaveMode = 'auto' | 'manual' | 'guarded'

interface AutosaveOptions {
  editionId: string | null
  /** `retry: false`: recusa definitiva, não repete sozinho. */
  saveFn: (data: Record<string, unknown>) => Promise<{ ok: boolean; error?: string; retry?: boolean }>
  debounceMs?: number
  maxRetries?: number
  enabled?: boolean
  mode?: SaveMode
  getPayload?: () => Record<string, unknown>
}

interface AutosaveReturn {
  state: SaveState
  lastSavedAt: Date | null
  hasUnsavedChanges: boolean
  scheduleSave: (data: Record<string, unknown>) => void
  saveNow: (data: Record<string, unknown>) => void
  /** `untilLatest: false`: grava só o texto deste chamado, sem levar o digitado depois. */
  forceSave: (data: Record<string, unknown>, opts?: { untilLatest?: boolean }) => Promise<{ ok: boolean }>
  setHasUnsavedChanges: (v: boolean) => void
  /** Larga o envio pendente sem mandá-lo; o texto fica em cópia local, salvo `keepCopy: false`. */
  discard: (opts?: { keepCopy?: boolean }) => void
  /** Há texto não aceito pelo servidor (debounce, fila ou em voo)? Vale já no mesmo instante da tecla. */
  isDirty: () => boolean
  /** Resolve quando não há envio em andamento nem na fila. */
  whenIdle: () => Promise<void>
  needsConfirmation: boolean
  confirmSave: () => void
  cancelSave: () => void
  mode: SaveMode
}

const RETRY_DELAYS = [2000, 4000, 8000]
// Envio sem resposta vira falha comum, para não prender a fila.
export const SAVE_TIMEOUT_MS = 45_000
const LS_PREFIX = 'editor-draft-'
// Cópia de uma sessão anterior: sai da chave ativa para não ser enviada nem apagada.
const LS_RECOVERED_PREFIX = 'editor-recovered-'

// localStorage pode estar bloqueado ou cheio; a cópia local é um extra, nunca quebra o salvamento.
export function writeDraft(editionId: string, data: Record<string, unknown>) {
  try {
    localStorage.setItem(`${LS_PREFIX}${editionId}`, JSON.stringify(data))
  } catch {
    /* sem cópia local */
  }
}

function removeDraft(editionId: string) {
  try {
    localStorage.removeItem(`${LS_PREFIX}${editionId}`)
  } catch {
    /* idem */
  }
}

function hasRecovered(editionId: string, stored: string): boolean {
  const prefix = `${LS_RECOVERED_PREFIX}${editionId}-`
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key?.startsWith(prefix) && localStorage.getItem(key) === stored) return true
  }
  return false
}

/** `stale`: o servidor aceitou, mas já há texto mais novo na tela. */
interface AttemptResult {
  ok: boolean
  stale?: boolean
}

export function useAutosave({
  editionId,
  saveFn,
  debounceMs = 3000,
  maxRetries = 3,
  enabled = true,
  mode = 'auto',
  getPayload,
}: AutosaveOptions): AutosaveReturn {
  const [state, setState] = useState<SaveState>('saved')
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null)
  const [hasUnsavedChanges, setDirtyState] = useState(false)
  const [needsConfirmation, setNeedsConfirmation] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const retryCountRef = useRef(0)
  // O texto mais recente e um contador que diz se um envio ficou velho.
  const latestRef = useRef<Record<string, unknown> | null>(null)
  const versionRef = useRef(0)
  const dirtyRef = useRef(false)
  // Em item publicado (guarded), o único texto que pode ir ao servidor.
  const confirmedRef = useRef<{ data: Record<string, unknown>; version: number } | null>(null)
  const runningRef = useRef<Promise<AttemptResult> | null>(null)
  const queuedRef = useRef<Promise<AttemptResult> | null>(null)
  const mountedRef = useRef(true)
  // A cópia antiga não pôde ser movida: a chave ativa não pode ser tocada.
  const keepDraftRef = useRef(false)
  // Versão descartada pela pessoa: um envio anterior a ela não volta a gravar cópia local.
  const droppedRef = useRef(0)
  const optionsRef = useRef({ editionId, saveFn, enabled, maxRetries, mode })
  optionsRef.current = { editionId, saveFn, enabled, maxRetries, mode }
  const getPayloadRef = useRef(getPayload)
  getPayloadRef.current = getPayload

  const setHasUnsavedChanges = useCallback((v: boolean) => {
    dirtyRef.current = v
    setDirtyState(v)
  }, [])

  const clearDebounce = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = null
  }, [])

  const clearRetry = useCallback(() => {
    if (retryRef.current) clearTimeout(retryRef.current)
    retryRef.current = null
  }, [])

  const saveDraft = useCallback((id: string, data: Record<string, unknown>) => {
    if (!keepDraftRef.current) writeDraft(id, data)
  }, [])

  const setLatest = useCallback((data: Record<string, unknown>) => {
    latestRef.current = data
    versionRef.current++
    setHasUnsavedChanges(true)
    clearRetry()
  }, [setHasUnsavedChanges, clearRetry])

  // Um envio por vez: quem chega durante um envio espera e sai com o texto mais recente.
  // Nunca rejeita.
  const requestSave = useCallback((): Promise<AttemptResult> => {
    if (queuedRef.current) return queuedRef.current
    if (runningRef.current) {
      const queued = runningRef.current.then(() => {
        queuedRef.current = null
        return requestSave()
      })
      queuedRef.current = queued
      return queued
    }

    const attempt = async (): Promise<AttemptResult> => {
      const { editionId: id, saveFn: save, enabled: on, mode: currentMode } = optionsRef.current
      const confirmed = currentMode === 'guarded' ? confirmedRef.current : null
      const data = currentMode === 'guarded' ? confirmed?.data : latestRef.current
      if (!id || !on || !data || !mountedRef.current) return { ok: false }
      const version = confirmed?.version ?? versionRef.current
      clearRetry()

      if (typeof window !== 'undefined' && !navigator.onLine) {
        saveDraft(id, data)
        setState('offline')
        return { ok: false }
      }

      setState('saving')
      // Antes do envio: fechar a aba durante a espera não perde o texto.
      saveDraft(id, latestRef.current ?? data)
      let ok = false
      let retry = true
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        // A resposta que chegar depois do limite é ignorada.
        const result = await Promise.race([
          save(data),
          new Promise<{ ok: false }>((resolve) => {
            timer = setTimeout(() => resolve({ ok: false }), SAVE_TIMEOUT_MS)
          }),
        ])
        ok = result?.ok === true
        retry = (result as { retry?: boolean } | undefined)?.retry !== false
      } catch {
        // Sessão encerrada, rede ou resposta inesperada. Nenhuma das actions destes
        // editores chama redirect(), então não há redirecionamento a repassar.
        ok = false
      } finally {
        clearTimeout(timer)
      }
      const stale = version !== versionRef.current

      if (ok) {
        retryCountRef.current = 0
        setLastSavedAt(new Date())
        if (stale) {
          setState('unsaved')
        } else {
          // O texto já foi: um debounce pendente só o reenviaria.
          clearDebounce()
          setState('saved')
          setHasUnsavedChanges(false)
          if (!keepDraftRef.current) removeDraft(id)
        }
        return { ok: true, stale }
      }

      if (version < droppedRef.current) return { ok: false }
      saveDraft(id, latestRef.current ?? data)
      setState('error')
      // Edição mais nova manda: o debounce ou a fila cuidam dela.
      if (retry && !stale && mountedRef.current && retryCountRef.current < optionsRef.current.maxRetries) {
        const delay = RETRY_DELAYS[retryCountRef.current] ?? 8000
        retryCountRef.current++
        retryRef.current = setTimeout(() => void requestSave(), delay)
      }
      return { ok: false }
    }

    const running = attempt().finally(() => {
      runningRef.current = null
    })
    runningRef.current = running
    return running
  }, [clearDebounce, clearRetry, saveDraft, setHasUnsavedChanges])

  const sendNow = useCallback((data: Record<string, unknown>) => {
    if (!optionsRef.current.editionId || !optionsRef.current.enabled) return
    clearDebounce()
    retryCountRef.current = 0
    setLatest(data)
    confirmedRef.current = { data, version: versionRef.current }
    void requestSave()
  }, [clearDebounce, setLatest, requestSave])

  const scheduleSave = useCallback((data: Record<string, unknown>) => {
    if (!enabled) return
    if (!editionId) return
    retryCountRef.current = 0
    setLatest(data)
    setState('unsaved')
    clearDebounce()
    if (mode === 'auto') {
      debounceRef.current = setTimeout(() => void requestSave(), debounceMs)
    }
  }, [requestSave, debounceMs, enabled, editionId, mode, setLatest, clearDebounce])

  const saveNow = useCallback((data: Record<string, unknown>) => {
    if (mode === 'guarded') {
      clearDebounce()
      retryCountRef.current = 0
      setLatest(data)
      setNeedsConfirmation(true)
      return
    }
    sendNow(data)
  }, [mode, sendNow, setLatest, clearDebounce])

  const forceSave = useCallback(async (
    data: Record<string, unknown>,
    { untilLatest = true }: { untilLatest?: boolean } = {},
  ): Promise<{ ok: boolean }> => {
    setNeedsConfirmation(false)
    if (!optionsRef.current.editionId || !optionsRef.current.enabled) return { ok: false }
    clearDebounce()
    retryCountRef.current = 0
    setLatest(data)
    confirmedRef.current = { data, version: versionRef.current }
    let result = await requestSave()
    // Publicado: só o confirmado vai ao servidor; reenviar repetiria o mesmo texto.
    if (!untilLatest || optionsRef.current.mode === 'guarded') return { ok: result.ok }
    // Houve edição durante o envio: reenvia, para publicar não sair com texto antigo.
    for (let i = 0; i < 3 && result.ok && result.stale; i++) result = await requestSave()
    return { ok: result.ok && !result.stale }
  }, [clearDebounce, setLatest, requestSave])

  const confirmSave = useCallback(() => {
    setNeedsConfirmation(false)
    const data = getPayloadRef.current ? getPayloadRef.current() : latestRef.current
    if (data) sendNow(data)
  }, [sendNow])

  const cancelSave = useCallback(() => {
    setNeedsConfirmation(false)
  }, [])

  const discard = useCallback(({ keepCopy = true }: { keepCopy?: boolean } = {}) => {
    clearDebounce()
    clearRetry()
    const id = optionsRef.current.editionId
    if (id && latestRef.current) {
      if (keepCopy) try {
        localStorage.setItem(`${LS_RECOVERED_PREFIX}${id}-${Date.now()}`, JSON.stringify(latestRef.current))
      } catch {
        /* cheio ou bloqueado: o texto segue na tela */
      }
      if (!keepDraftRef.current) removeDraft(id)
    }
    latestRef.current = null
    confirmedRef.current = null
    versionRef.current++
    if (!keepCopy) droppedRef.current = versionRef.current
    setNeedsConfirmation(false)
    setHasUnsavedChanges(false)
    setState('saved')
  }, [clearDebounce, clearRetry, setHasUnsavedChanges])

  const whenIdle = useCallback(async () => {
    while (runningRef.current) await (queuedRef.current ?? runningRef.current)
  }, [])

  const isDirty = useCallback(() => dirtyRef.current, [])

  // Mode transition effects
  const prevModeRef = useRef(mode)
  useEffect(() => {
    const prev = prevModeRef.current
    prevModeRef.current = mode
    if (prev === mode) return

    if (prev === 'auto' && mode !== 'auto') {
      clearDebounce()
    }
    if (mode === 'guarded') {
      // Confirmação de antes de virar publicado não vale agora.
      confirmedRef.current = null
      clearRetry()
    }
    if (prev === 'guarded') {
      setNeedsConfirmation(false)
    }
    if (prev !== 'auto' && mode === 'auto' && dirtyRef.current && latestRef.current) {
      clearDebounce()
      debounceRef.current = setTimeout(() => void requestSave(), debounceMs)
    }
  }, [mode, requestSave, debounceMs, clearDebounce, clearRetry])

  // localStorage recovery: a cópia NÃO vira pendente (a tela mostra o texto do servidor,
  // e só o que está na tela vai ao servidor). Ela é guardada à parte, sem ser apagada.
  useEffect(() => {
    keepDraftRef.current = false
    if (!editionId || !enabled) return
    try {
      const key = `${LS_PREFIX}${editionId}`
      const stored = localStorage.getItem(key)
      if (!stored) return
      try {
        JSON.parse(stored)
      } catch {
        localStorage.removeItem(key)
        return
      }
      try {
        if (!hasRecovered(editionId, stored)) {
          localStorage.setItem(`${LS_RECOVERED_PREFIX}${editionId}-${Date.now()}`, stored)
        }
        localStorage.removeItem(key)
      } catch {
        // Cheio: a cópia fica onde está, e nenhum salvamento desta tela a toca.
        keepDraftRef.current = true
      }
    } catch {
      /* armazenamento bloqueado */
    }
  }, [editionId, enabled])

  // Online recovery
  useEffect(() => {
    function handleOnline() {
      if (mode === 'auto' && dirtyRef.current) void requestSave()
    }
    window.addEventListener('online', handleOnline)
    return () => window.removeEventListener('online', handleOnline)
  }, [requestSave, mode])

  // Cleanup
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      // Sair com mudança na fila: fica a cópia local.
      const id = optionsRef.current.editionId
      if (dirtyRef.current && latestRef.current && id) saveDraft(id, latestRef.current)
      clearDebounce()
      clearRetry()
    }
  }, [clearDebounce, clearRetry, saveDraft])

  return {
    state, lastSavedAt, hasUnsavedChanges,
    scheduleSave, saveNow, forceSave,
    setHasUnsavedChanges, discard, isDirty, whenIdle,
    needsConfirmation, confirmSave, cancelSave,
    mode,
  }
}
