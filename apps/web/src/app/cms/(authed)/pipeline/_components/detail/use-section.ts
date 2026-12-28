'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { saveFailed, clearSaveFailed, useHoldSaveIds, patchSaveFailure, saveFailureDraft, toCopyText } from '@/app/cms/(authed)/_shared/save-failed'
import type { SectionData } from '@/lib/pipeline/sections'

interface UseSectionOptions {
  itemId: string
  sectionKey: string
  initialData: SectionData | null
  itemVersion: number
  onSaveSuccess?: (newRev: number, newVersion: number) => void
  /**
   * Toast policy. `'all'` (default) keeps today's behavior: success + error toasts.
   * `'errors'` suppresses the per-save success toast (for editors that save on every
   * inline-field blur — e.g. the video Pós/Publicação stages); errors ALWAYS toast.
   */
  notify?: 'all' | 'errors'
  /** Ao abrir de novo depois de uma falha, põe de volta o que não foi gravado. */
  restoreDraft?: boolean
}

interface UseSectionReturn {
  content: SectionData['content'] | null
  rev: number
  isDirty: boolean
  isSaving: boolean
  isEditing: boolean
  conflict: { remoteData: SectionData; localContent: SectionData['content'] } | null
  setContent: (content: SectionData['content']) => void
  setIsEditing: (editing: boolean) => void
  save: () => Promise<void>
  /** Larga o que não foi gravado: nada mais sai desta seção até a próxima edição. */
  discard: () => void
  acceptRemote: () => void
  keepLocal: () => Promise<void>
  dismissConflict: () => void
  source: string | null
  edited: boolean
  coworkRev: number | null
  updatedAt: string | null
}

export function useSection({ itemId, sectionKey, initialData, itemVersion, onSaveSuccess, notify = 'all', restoreDraft = false }: UseSectionOptions): UseSectionReturn {
  const bandId = `save-failed:section:${itemId}:${sectionKey}`
  // O `rev` do rascunho vem junto: se a seção mudou lá fora, gravar devolve 409 e a pessoa decide.
  const [draft] = useState(() => (restoreDraft ? saveFailureDraft(bandId) : undefined))
  const [content, setContentState] = useState<SectionData['content'] | null>(draft ? draft.content as SectionData['content'] : initialData?.content ?? null)
  const [rev, setRev] = useState(draft?.rev ?? initialData?.rev ?? 0)
  const [version, setVersion] = useState(itemVersion)
  const [isDirty, setIsDirty] = useState(!!draft)
  const [isSaving, setIsSaving] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [conflict, setConflict] = useState<UseSectionReturn['conflict']>(null)
  const [source, setSource] = useState(initialData?.source ?? null)
  const [edited, setEdited] = useState(!!draft || (initialData?.edited ?? false))
  const [coworkRev, setCoworkRev] = useState(initialData?.cowork_rev ?? null)
  const [updatedAt, setUpdatedAt] = useState(initialData?.updated_at ?? null)

  const contentRef = useRef(content)
  contentRef.current = content
  // Tracks dirtiness synchronously so an explicit `save()` called in the SAME tick as
  // `setContent()` (e.g. the video editor's saveRoteiro/saveIdeia) PATCHes the fresh
  // content instead of being gated out by a stale `isDirty` state value. The `isDirty`
  // state is kept for UI (nav guard / autosave indicator).
  const dirtyRef = useRef(!!draft)
  // Sync in-flight gate. The `isSaving` STATE the old gate used is captured per render, so a
  // `setContent() + save()` pair landing before React re-renders could slip past it and fire
  // a concurrent PATCH. The ref closes that window; `isSaving` state stays for UI.
  const savingRef = useRef(false)
  const droppedRef = useRef(false)
  const revRef = useRef(rev)
  revRef.current = rev
  const versionRef = useRef(version)
  versionRef.current = version

  useHoldSaveIds([bandId], restoreDraft)
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  const setContent = useCallback((newContent: SectionData['content']) => {
    contentRef.current = newContent // sync: an immediate save() must see the fresh content
    dirtyRef.current = true // sync: an immediate save() must not be gated by stale isDirty
    droppedRef.current = false
    setContentState(newContent)
    setIsDirty(true)
    setEdited(true)
  }, [])

  const extractLangFromKey = useCallback((key: string): string => {
    if (key.endsWith('_shared')) return 'en'
    const parts = key.split('_')
    return parts[parts.length - 1] ?? 'en'
  }, [])

  const extractSectionBase = useCallback((key: string): string => {
    if (key.endsWith('_shared')) return key.replace(/_shared$/, '')
    return key.replace(/_(?:en|pt)$/, '')
  }, [])

  const saveRef = useRef<(() => Promise<void>) | null>(null)
  const retrySave = useCallback(() => saveRef.current?.(), [])
  // "Tentar de novo" passa a ser desta tela, que é quem tem o texto agora.
  useEffect(() => {
    if (draft) patchSaveFailure(bandId, { retry: retrySave, busy: false })
  }, [draft, bandId, retrySave])
  const save = useCallback(async () => {
    if (!dirtyRef.current || savingRef.current || !contentRef.current) return
    savingRef.current = true
    setIsSaving(true)

    const lang = extractLangFromKey(sectionKey)
    const sectionBase = extractSectionBase(sectionKey)

    let retried = false

    // Descartado durante o envio: não há mais texto a avisar.
    const unsent = () => droppedRef.current || saveFailed(bandId, { retry: retrySave, text: toCopyText(contentRef.current), draft: restoreDraft ? { content: contentRef.current, rev: revRef.current } : undefined, dead: !mountedRef.current })
    // Tela fechada: não há quem resolva o conflito, resta o texto para copiar.
    const movedElsewhere = () => droppedRef.current || saveFailed(bandId, { movedText: toCopyText(contentRef.current), dead: true })

    try {
      // Trailing-save loop. Each PATCH persists a SNAPSHOT of the content taken when it
      // fires. If `setContent()` lands while that PATCH is in flight (e.g. the user tabs
      // through inline fields in the video Pós editor — blur A saves, blur B edits), the
      // resolved save must NOT mark the section clean: the newer edit would be flagged
      // saved (invisible to the nav guard / ⌘S flush) and silently lost. Instead we keep
      // it dirty and immediately re-run with the fresh content. The loop only repeats
      // when content actually changed since the snapshot, so it cannot spin.
      for (;;) {
        const snapshot: SectionData['content'] | null = contentRef.current
        const res = await fetch(`/api/pipeline/items/${itemId}/sections/${sectionBase}?lang=${lang}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'X-Expected-Version': String(versionRef.current) },
          body: JSON.stringify({ content: snapshot, rev: revRef.current, source: 'user' }),
        })

        if (res.status === 412) {
          const err = await res.json()
          const currentVersion = err.error?.current as number | undefined
          if (currentVersion != null) {
            setVersion(currentVersion)
            versionRef.current = currentVersion
          }
          // Uma vez só: se esta seção mudou lá fora, o `rev` devolve 409 e a pessoa decide.
          if (currentVersion != null && !retried && !droppedRef.current) {
            retried = true
            continue
          }
          if (!mountedRef.current) movedElsewhere()
          toast.error('Versão desatualizada. Salve novamente para aplicar.')
          return
        }

        if (res.status === 409) {
          if (!mountedRef.current) {
            movedElsewhere()
            return
          }
          const remoteRes = await fetch(`/api/pipeline/items/${itemId}/sections/${sectionBase}?lang=${lang}`)
          if (remoteRes.ok) {
            const remote = await remoteRes.json()
            if (remote.data) {
              setConflict({ remoteData: remote.data as SectionData, localContent: contentRef.current })
            }
            setVersion(remote.meta.item_version as number)
            versionRef.current = remote.meta.item_version as number
          }
          toast.error('Conflito detectado. Revise as diferenças.')
          return
        }

        if (!res.ok) {
          unsent()
          return
        }

        const { data, meta } = await res.json()
        const newRev = data.rev as number
        const newVersion = meta.item_version as number
        setRev(newRev)
        revRef.current = newRev
        setVersion(newVersion)
        versionRef.current = newVersion
        setSource(data.source as string)
        setEdited(data.edited as boolean)
        setCoworkRev((data.cowork_rev as number | null) ?? null)
        setUpdatedAt(data.updated_at as string)
        onSaveSuccess?.(newRev, newVersion)
        if (droppedRef.current) return

        if (contentRef.current !== snapshot) continue // edited mid-flight → trailing save with fresh content

        dirtyRef.current = false
        setIsDirty(false)
        clearSaveFailed(bandId, mountedRef.current ? undefined : retrySave)
        if (notify === 'all') toast.success('Seção salva')
        return
      }
    } catch {
      unsent()
    } finally {
      savingRef.current = false
      setIsSaving(false)
    }
  }, [itemId, sectionKey, bandId, retrySave, onSaveSuccess, notify, restoreDraft, extractLangFromKey, extractSectionBase])
  saveRef.current = save

  const discard = useCallback(() => {
    droppedRef.current = true
    clearSaveFailed(bandId)
    dirtyRef.current = false
    setIsDirty(false)
  }, [bandId])

  const acceptRemote = useCallback(() => {
    if (!conflict) return
    setContentState(conflict.remoteData.content)
    contentRef.current = conflict.remoteData.content
    setRev(conflict.remoteData.rev)
    revRef.current = conflict.remoteData.rev
    setSource(conflict.remoteData.source)
    setEdited(conflict.remoteData.edited)
    setCoworkRev(conflict.remoteData.cowork_rev ?? null)
    setUpdatedAt(conflict.remoteData.updated_at)
    dirtyRef.current = false
    setIsDirty(false)
    setConflict(null)
    clearSaveFailed(bandId)
  }, [conflict, bandId])

  const keepLocal = useCallback(async () => {
    if (!conflict) return
    const newRev = conflict.remoteData.rev
    setRev(newRev)
    revRef.current = newRev
    setConflict(null)
    await save()
  }, [conflict, save])

  const dismissConflict = useCallback(() => setConflict(null), [])

  return {
    content, rev, isDirty, isSaving, isEditing, conflict,
    setContent, setIsEditing, save, discard, acceptRemote, keepLocal, dismissConflict,
    source, edited, coworkRev, updatedAt,
  }
}
