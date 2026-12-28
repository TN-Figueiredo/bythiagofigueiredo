'use client'

import {
  createContext,
  useContext,
  useReducer,
  useRef,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { toast } from 'sonner'
import { saveFailed, clearSaveFailed, patchSaveFailure, orphanSaveFailure, useHoldSaveIds, htmlToPlainText } from '@/app/cms/(authed)/_shared/save-failed'
import { editorReducer } from './reducer'
import { AUTO_SAVE_STATUSES } from './types'
import type { EditorState, EditorAction, VersionContent } from './types'
import { useAutosave } from '@/app/cms/(authed)/_shared/editor/use-autosave'
import type { SaveMode } from '@/app/cms/(authed)/_shared/editor/use-autosave'
import { isLocaleError, LOCALE_ERROR_MESSAGES, toDbLocale } from '@/lib/cms/blog-locale'

/* ------------------------------------------------------------------ */
/*  Snapshot helpers                                                  */
/* ------------------------------------------------------------------ */

export function buildSnapshot(state: EditorState) {
  const version = state.content[state.activeLang]
  return {
    title: version?.title ?? '',
    slug: version?.slug ?? '',
    excerpt: version?.excerpt ?? '',
    contentJson: version?.body ?? null,
    contentHtml: version?.bodyHtml ?? '',
    coverImageUrl: version?.coverImageUrl ?? null,
    metaTitle: version?.metaTitle ?? '',
    metaDescription: version?.metaDesc ?? '',
    ogImageUrl: version?.ogImageUrl ?? null,
    selectedTagId: state.shared.tagId,
    category: state.shared.category || null,
    keyPoints: state.shared.keyPoints,
    pullQuote: state.shared.pullQuote,
    notes: state.shared.notes,
    colophon: state.shared.colophon,
    previousPostId: state.shared.previousPostId,
    continuesInNext: state.shared.continuesInNext,
    hashtags: state.shared.hashtags,
  }
}

export function buildSavePayload(snap: ReturnType<typeof buildSnapshot>): Record<string, unknown> {
  return {
    content_mdx: snap.contentHtml || '',
    title: snap.title,
    slug: snap.slug,
    excerpt: snap.excerpt || undefined,
    content_json: snap.contentJson,
    content_html: snap.contentHtml || null,
    // null grava vazio: apagado à mão volta a herdar (undefined manteria o antigo).
    meta_title: snap.metaTitle || null,
    meta_description: snap.metaDescription || null,
    og_image_url: snap.ogImageUrl || undefined,
    cover_image_url: snap.coverImageUrl || undefined,
    tag_id: snap.selectedTagId ?? undefined,
    category: snap.category,
    key_points: snap.keyPoints.filter(Boolean),
    pull_quote: snap.pullQuote || null,
    notes: snap.notes.filter(Boolean),
    colophon: snap.colophon || null,
    previous_post_id: snap.previousPostId,
    continues_in_next: snap.continuesInNext,
    hashtag_ids: snap.hashtags.map(h => h.id),
  }
}

/** O que está pendente, para copiar quando a faixa ficar sem tela. */
function pendingText(snap: ReturnType<typeof buildSnapshot>): string {
  return [
    snap.title, snap.excerpt, htmlToPlainText(snap.contentHtml || ''), snap.metaTitle, snap.metaDescription,
    ...snap.keyPoints, snap.pullQuote, ...snap.notes, snap.colophon,
  ].filter(Boolean).join('\n\n')
}

/* ------------------------------------------------------------------ */
/*  Contexts                                                          */
/* ------------------------------------------------------------------ */

const EditorStateContext = createContext<EditorState | null>(null)
const EditorDispatchContext = createContext<
  ((action: EditorAction) => void) | null
>(null)

interface AutosaveContextValue {
  state: string
  hasUnsavedChanges: boolean
  mode: SaveMode
}

const AutosaveContext = createContext<AutosaveContextValue | null>(null)

interface SaveActionsContextValue {
  saveNow: () => Promise<{ ok: boolean }> | void
  /** Antes de publicar ou agendar: false se o texto mais recente não pôde ser gravado. */
  flush: () => Promise<boolean>
  /** Há texto ainda não gravado, contando o que acabou de ser digitado. */
  isDirty: () => boolean
  /** "Descartar" ao sair: larga o pendente sem gravar nem copiar. */
  discardPending: () => void
  /** Larga o idioma recusado por post no ar; false se não houve essa recusa. */
  dropRefused: () => boolean
  /** Apaga o idioma no servidor, depois de qualquer salvamento em andamento. */
  removeLocale: (lang: 'pt' | 'en') => Promise<{ ok: boolean; error?: string }>
}

const SaveActionsContext = createContext<SaveActionsContextValue | null>(null)

interface EphemeralContextValue {
  isEphemeral: boolean
  ensurePostCreated: () => Promise<string | null>
}

const EphemeralContext = createContext<EphemeralContextValue | null>(null)

/* ------------------------------------------------------------------ */
/*  No-op save function (default)                                     */
/* ------------------------------------------------------------------ */

const noopSaveFn = async () => ({ ok: true as const })

/** Ações que não são mudança a salvar: só de tela, ou já gravadas no servidor. */
const NO_SAVE = new Set<EditorAction['type']>([
  'SET_STAGE', 'SET_LANG', 'TOGGLE_FOCUS', 'TOGGLE_INSPECTOR', 'SET_EDIT_MODE', 'SET_PUBLISHING',
  'SCROLL_TO_IMAGE', 'CLEAR_SCROLL_TARGET',
  // Idioma recém-criado não tem título: o servidor recusaria.
  'ADD_VERSION',
  // A remoção já foi gravada pela própria action.
  'REMOVE_VERSION',
  'PUBLISH', 'UPDATE_PUBLISHED', 'STATUS_CONFIRMED', 'SET_WORDS',
])

/* ------------------------------------------------------------------ */
/*  Provider                                                          */
/* ------------------------------------------------------------------ */

interface EditorProviderProps {
  initialState: EditorState
  saveFn?: (data: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>
  /** Raw server action for saving — provider wraps it with current postId/locale */
  saveAction?: (
    id: string,
    locale: string,
    input: Record<string, unknown>,
  ) => Promise<{ ok: boolean; error?: string }>
  removeLocaleAction?: (id: string, locale: string) => Promise<{ ok: boolean; error?: string }>
  createPostAction?: (input: {
    title: string
    locale: string
    status: string
  }) => Promise<{ ok: true; postId: string } | { ok: false; error: string }>
  children: ReactNode
}

export function EditorProvider({ initialState, saveFn, saveAction, removeLocaleAction, createPostAction, children }: EditorProviderProps) {
  const [state, dispatch] = useReducer(editorReducer, initialState)

  // Stable dispatch — never changes reference identity across re-renders
  const dispatchRef = useRef(dispatch)
  dispatchRef.current = dispatch

  // fieldsRef always holds the latest snapshot
  const currentSnapshot = useMemo(() => buildSnapshot(state), [state])
  const fieldsRef = useRef(currentSnapshot)
  fieldsRef.current = currentSnapshot

  const getPayload = useCallback(() => buildSavePayload(fieldsRef.current), [])

  const isEphemeral = state.postId === null

  // Refs for values used in derived saveFn and dispatchAndSave
  const saveActionRef = useRef(saveAction)
  saveActionRef.current = saveAction
  const activeLangRef = useRef(state.activeLang)
  activeLangRef.current = state.activeLang
  const postIdRef = useRef(state.postId)
  postIdRef.current = state.postId

  const removeLocaleRef = useRef(removeLocaleAction)
  removeLocaleRef.current = removeLocaleAction

  // Código da última recusa do servidor; some quando um salvamento dá certo.
  const saveErrorRef = useRef<string | undefined>(undefined)

  // Derive saveFn from saveAction if saveFn is not explicitly provided
  const derivedSaveFn = useCallback(async (data: Record<string, unknown>) => {
    const action = saveActionRef.current
    const pid = postIdRef.current
    if (!action || !pid) return { ok: false, error: 'no_save_action' }
    const result = await action(pid, toDbLocale(activeLangRef.current), data)
    saveErrorRef.current = result.ok ? undefined : result.error
    // Recusa de idioma não muda sozinha: repetir não adianta.
    return isLocaleError(result.error) ? { ...result, retry: false } : result
  }, [])

  const effectiveSaveFn = saveFn ?? (saveAction ? derivedSaveFn : noopSaveFn)

  const saveMode: SaveMode = AUTO_SAVE_STATUSES.has(state.shared.status)
    ? 'auto'
    : state.shared.status === 'published'
      ? 'guarded'
      : 'manual'

  const autosave = useAutosave({
    editionId: state.postId,
    saveFn: effectiveSaveFn,
    enabled: state.postId !== null,
    mode: saveMode,
    getPayload,
    debounceMs: 3000,
  })

  const unsavedRef = useRef(autosave.hasUnsavedChanges)
  unsavedRef.current = autosave.hasUnsavedChanges

  const saveActions = useMemo(() => ({
    saveNow: () => {
      const payload = buildSavePayload(fieldsRef.current)
      // An explicit Save (button / Ctrl+S) IS the confirmation — bypass the
      // guarded-mode prompt so published-post saves never silently dead-end.
      // Returns the promise so callers (e.g. "Salvar e sair") can await it.
      // Publicado: vai ao ar só o que estava na tela no clique.
      return autosave.forceSave(payload, { untilLatest: stateRef.current.shared.status !== 'published' })
    },
    isDirty: autosave.isDirty,
    discardPending: () => {
      clearSaveFailed(`save-failed:blog:${postIdRef.current}`)
      autosave.discard({ keepCopy: false })
    },
    flush: async () => {
      if (!unsavedRef.current) return true
      return (await autosave.forceSave(buildSavePayload(fieldsRef.current))).ok
    },
    // Idioma que o servidor não cria (post no ar): larga o envio pendente, com cópia local.
    dropRefused: () => {
      if (saveErrorRef.current !== 'post_live') return false
      saveErrorRef.current = undefined
      autosave.discard()
      return true
    },
    // Um envio em andamento poderia recriar a linha depois de apagada: espera antes.
    removeLocale: async (lang: 'pt' | 'en') => {
      const action = removeLocaleRef.current
      const pid = postIdRef.current
      if (!action || !pid) return { ok: false, error: 'no_remove_action' }
      await autosave.whenIdle()
      return action(pid, toDbLocale(lang))
    },
  }), [autosave.forceSave, autosave.discard, autosave.isDirty, autosave.whenIdle])

  // A faixa sobrevive à saída da tela, e o autosave não envia depois dela: aí grava direto.
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])
  const saveNowRef = useRef(saveActions.saveNow)
  saveNowRef.current = saveActions.saveNow
  const retrySave = useCallback(async () => {
    if (mountedRef.current) return saveNowRef.current()
    const result = await effectiveSaveFnRef.current(buildSavePayload(fieldsRef.current))
    if (result.ok) clearSaveFailed(`save-failed:blog:${postIdRef.current}`, retrySave)
  }, [])
  const effectiveSaveFnRef = useRef(effectiveSaveFn)
  effectiveSaveFnRef.current = effectiveSaveFn

  useHoldSaveIds(state.postId ? [`save-failed:blog:${state.postId}`] : [])
  useEffect(() => () => {
    const id = `save-failed:blog:${postIdRef.current}`
    patchSaveFailure(id, { text: pendingText(fieldsRef.current) })
    // Tela fechada não grava em post no ar (seria sem a confirmação): só copiar.
    if (stateRef.current.shared.status === 'published') orphanSaveFailure(id)
  }, [])

  const prevSaveStateRef = useRef(autosave.state)
  useEffect(() => {
    const prev = prevSaveStateRef.current
    prevSaveStateRef.current = autosave.state
    if (prev !== 'saved' && autosave.state === 'saved') {
      toast.info('Rascunho salvo')
    }
    if (prev !== 'error' && autosave.state === 'error') {
      const code = saveErrorRef.current
      if (isLocaleError(code)) toast.error(LOCALE_ERROR_MESSAGES[code], { id: code })
      else saveFailed(`save-failed:blog:${state.postId}`, { retry: retrySave, text: pendingText(fieldsRef.current) })
    }
  }, [autosave.state])

  // Todo envio aceito muda lastSavedAt, inclusive o que já saiu velho (estado 'unsaved').
  useEffect(() => {
    if (autosave.lastSavedAt) clearSaveFailed(`save-failed:blog:${state.postId}`)
  }, [autosave.lastSavedAt])

  // Keep refs for values used by dispatchAndSave so its identity stays stable
  const scheduleSaveRef = useRef(autosave.scheduleSave)
  scheduleSaveRef.current = autosave.scheduleSave

  const stateRef = useRef(state)
  stateRef.current = state

  const dispatchAndSave = useCallback((action: EditorAction) => {
    dispatchRef.current(action)
    // O save grava o idioma da tela: emissão de outro idioma não agenda nada.
    const otherLang = action.type === 'SET_BODY' && !!action.lang && action.lang !== stateRef.current.activeLang
    if (postIdRef.current && !NO_SAVE.has(action.type) && !otherLang) {
      const nextState = editorReducer(stateRef.current, action)
      scheduleSaveRef.current(buildSavePayload(buildSnapshot(nextState)))
    }
  }, [])

  /* ---- Ephemeral post creation ---- */

  const creationPromiseRef = useRef<Promise<string | null> | null>(null)
  const createPostActionRef = useRef(createPostAction)
  createPostActionRef.current = createPostAction

  const ensurePostCreated = useCallback(async (): Promise<string | null> => {
    const current = stateRef.current
    if (current.postId) return current.postId
    if (creationPromiseRef.current) return creationPromiseRef.current

    const actionFn = createPostActionRef.current
    if (!actionFn) return null

    const version = current.content[current.activeLang]
    if (!version?.title?.trim()) return null

    const promise = actionFn({
      title: version.title,
      locale: toDbLocale(current.activeLang),
      status: 'draft',
    }).then(result => {
      if (result.ok) {
        dispatchRef.current({ type: 'SET_POST_ID', postId: result.postId })
        return result.postId
      }
      return null
    }).finally(() => {
      creationPromiseRef.current = null
    })

    creationPromiseRef.current = promise
    return promise
  }, [])

  return (
    <EditorStateContext.Provider value={state}>
      <EditorDispatchContext.Provider value={dispatchAndSave}>
        <AutosaveContext.Provider value={{ state: autosave.state, hasUnsavedChanges: autosave.hasUnsavedChanges, mode: saveMode }}>
          <SaveActionsContext.Provider value={saveActions}>
            <EphemeralContext.Provider value={{ isEphemeral, ensurePostCreated }}>
              {children}
            </EphemeralContext.Provider>
          </SaveActionsContext.Provider>
        </AutosaveContext.Provider>
      </EditorDispatchContext.Provider>
    </EditorStateContext.Provider>
  )
}

/* ------------------------------------------------------------------ */
/*  Consumer hooks                                                    */
/* ------------------------------------------------------------------ */

export function useEditorState(): EditorState {
  const state = useContext(EditorStateContext)
  if (state === null) {
    throw new Error('useEditorState must be used within an EditorProvider')
  }
  return state
}

export function useEditorDispatch(): (action: EditorAction) => void {
  const dispatch = useContext(EditorDispatchContext)
  if (dispatch === null) {
    throw new Error('useEditorDispatch must be used within an EditorProvider')
  }
  return dispatch
}

export function useEditorVersion(): VersionContent | null {
  const state = useEditorState()
  return state.content[state.activeLang] ?? null
}

export function useAutosaveState(): AutosaveContextValue {
  const ctx = useContext(AutosaveContext)
  if (!ctx) {
    throw new Error('useAutosaveState must be used within an EditorProvider')
  }
  return ctx
}

export function useSaveActions(): SaveActionsContextValue {
  const ctx = useContext(SaveActionsContext)
  if (!ctx) {
    throw new Error('useSaveActions must be used within an EditorProvider')
  }
  return ctx
}

export function useEphemeral(): EphemeralContextValue {
  const ctx = useContext(EphemeralContext)
  if (!ctx) {
    throw new Error('useEphemeral must be used within an EditorProvider')
  }
  return ctx
}
