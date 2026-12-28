'use client'

import { Component, type ReactNode, type ErrorInfo, useCallback, useEffect, useMemo, useState, useRef } from 'react'
import { toast } from 'sonner'
import { saveFailed, clearSaveFailed, patchSaveFailure, orphanSaveFailure, useHoldSaveIds } from '@/app/cms/(authed)/_shared/save-failed'
import { AutosaveGate, useAutosaveGateRef } from './use-autosave'
import type { RoteiroContentV3 } from '@/lib/pipeline/roteiro-schemas'
import type { SectionData } from '@/lib/pipeline/sections'
import type { PillarId } from '@/lib/pipeline/pillars'
import { PosBriefSchema, ABDraftSchema, type PosBrief, type ABDraft } from '@/lib/pipeline/video-schemas'
import type { AbJoinFacts } from '@/lib/pipeline/video-ab-precondition'
import { VideoEditorProvider } from './context'
import { VideoDataProvider, type IdeiaPayload, type VideoData } from './data-context'
import { toEditorModel, EMPTY_AB_DRAFT } from './editor-model'
import { EditorShell } from './editor-shell'
import { useVideoSection } from './use-video-section'
import { saveVideoTitle, advanceToRecorded as advanceToRecordedAction, publishVideo as publishVideoAction } from './actions'
import type { VideoEditorState } from './types'

class VideoEditorErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  constructor(props: { children: ReactNode }) {
    super(props)
    this.state = { error: null }
  }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[VideoEditor] crash:', error, info.componentStack)
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 32, textAlign: 'center' }}>
          <h2 style={{ color: 'var(--danger)' }}>Erro no editor</h2>
          <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{this.state.error.message}</pre>
          <button className="btn sm" onClick={() => this.setState({ error: null })}>
            Tentar novamente
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

interface InitialData {
  ideia: { pt: IdeiaPayload; en: IdeiaPayload }
  roteiro: { pt: RoteiroContentV3 | null; en: RoteiroContentV3 | null }
  pillar: PillarId | undefined
  durationRange: string | undefined
  /** Raw per-(section,lang) payload map (drives Pós/Publicação stage reads, §5.5). */
  sections: Record<string, unknown>
  /** A/B publish-CTA facts from the youtube_videos join (§3.8). */
  abJoinFacts: AbJoinFacts
  /** ab-lab winner_variant_id, when known (trophy on the winner once published). */
  winnerVariantId: string | null
}

/**
 * Hydrate a section hook from the stored `content_pipeline.sections[<key>]` envelope.
 * Stored values are full `{ rev, source, edited, content, ... }` envelopes (services/items.ts);
 * we preserve `rev` (optimistic section lock) and re-wrap into the `SectionData` the hook expects.
 * Returns `null` when the section was never written so the hook starts blank.
 */
function seedEnvelope(raw: unknown): SectionData | null {
  if (!raw || typeof raw !== 'object') return null
  const env = raw as Partial<SectionData>
  return {
    content: (env.content ?? null) as SectionData['content'],
    rev: typeof env.rev === 'number' ? env.rev : 0,
    source: env.source ?? 'user',
    edited: env.edited ?? false,
    cowork_rev: env.cowork_rev ?? null,
    updated_at: (env.updated_at ?? null) as unknown as string,
  }
}

/**
 * Like `seedEnvelope` but keeps the already-parsed/enriched `content` (ideia title
 * fallback, roteiro v3) while carrying the REAL section `rev` from the stored envelope.
 * Without the real rev the hook starts at `rev: 0`, so the first save after a reload
 * 409-conflicts against an already-persisted section (e.g. Recomeçar → clear was lost).
 */
function seedWithRev(content: unknown, raw: unknown): SectionData {
  const env = raw && typeof raw === 'object' ? (raw as Partial<SectionData>) : {}
  return {
    content: content as SectionData['content'],
    rev: typeof env.rev === 'number' ? env.rev : 0,
    source: env.source ?? 'user',
    edited: env.edited ?? false,
    cowork_rev: env.cowork_rev ?? null,
    updated_at: (env.updated_at ?? null) as unknown as string,
  }
}

export function VideoEditorClient({
  initialState,
  initial,
}: {
  initialState: VideoEditorState
  initial: InitialData
}) {
  const [ideia, setIdeia] = useState(initial.ideia)
  const [roteiro, setRoteiro] = useState(initial.roteiro)
  const [version, setVersion] = useState(initialState.version)
  const versionRef = useRef(version)
  versionRef.current = version

  // Autosave pause: mirrors `useCanEditContent()` (view-mode / published-lock) into a ref the
  // save callbacks below read at call time. <AutosaveGate> (inside the provider) keeps it live.
  // VIEW mode and the published lock therefore NEVER persist content. Recording-status sync is
  // separate (use-recording-sync) and stays unaffected.
  const canEditRef = useAutosaveGateRef()

  // Tolerate a partial `initial` (older callers / tests pre-P3 omit the section map).
  const initialSections = initial.sections ?? {}
  const abJoinFacts = initial.abJoinFacts ?? { youtubeVideoId: null, thumbnailHqUrl: null, durationSeconds: null }
  const winnerVariantId = initial.winnerVariantId ?? null

  // Na ref também: o envio seguinte sai antes do próximo render.
  const onSaveSuccess = useCallback((_rev: number, v: number) => { versionRef.current = v; setVersion(v) }, [])

  const ideiaPt = useVideoSection({ itemId: initialState.itemId, sectionBase: 'ideia', lang: 'pt', format: 'video', itemVersion: version, initialData: seedWithRev(initial.ideia.pt, initialSections.ideia_pt), onSaveSuccess })
  const ideiaEn = useVideoSection({ itemId: initialState.itemId, sectionBase: 'ideia', lang: 'en', format: 'video', itemVersion: version, initialData: seedWithRev(initial.ideia.en, initialSections.ideia_en), onSaveSuccess })
  const roteiroPt = useVideoSection({ itemId: initialState.itemId, sectionBase: 'roteiro', lang: 'pt', format: 'video', itemVersion: version, initialData: initial.roteiro.pt ? seedWithRev(initial.roteiro.pt, initialSections.roteiro_pt) : null, onSaveSuccess })
  const roteiroEn = useVideoSection({ itemId: initialState.itemId, sectionBase: 'roteiro', lang: 'en', format: 'video', itemVersion: version, initialData: initial.roteiro.en ? seedWithRev(initial.roteiro.en, initialSections.roteiro_en) : null, onSaveSuccess })
  // Pós/Publicação commit on EVERY inline-field blur — a success toast per blur is noise
  // (the ed-bar autosave state + aria-live region already announce saves), so these four
  // run with notify:'errors' (errors still toast). Ideia/roteiro keep the default toasts.
  const postprodPt = useVideoSection({ itemId: initialState.itemId, sectionBase: 'postprod', lang: 'pt', format: 'video', itemVersion: version, initialData: seedEnvelope(initialSections.postprod_pt), onSaveSuccess, notify: 'errors' })
  const postprodEn = useVideoSection({ itemId: initialState.itemId, sectionBase: 'postprod', lang: 'en', format: 'video', itemVersion: version, initialData: seedEnvelope(initialSections.postprod_en), onSaveSuccess, notify: 'errors' })
  const publishPt = useVideoSection({ itemId: initialState.itemId, sectionBase: 'publish', lang: 'pt', format: 'video', itemVersion: version, initialData: seedEnvelope(initialSections.publish_pt), onSaveSuccess, notify: 'errors' })
  const publishEn = useVideoSection({ itemId: initialState.itemId, sectionBase: 'publish', lang: 'en', format: 'video', itemVersion: version, initialData: seedEnvelope(initialSections.publish_en), onSaveSuccess, notify: 'errors' })

  const saveIdeia = useCallback(async (lang: 'pt' | 'en', patch: Partial<IdeiaPayload>) => {
    if (!canEditRef.current) return // view mode / published lock — never persist content
    setIdeia((prev) => ({ ...prev, [lang]: { ...prev[lang], ...patch } }))
    const hook = lang === 'pt' ? ideiaPt : ideiaEn
    hook.setContent({ ...(hook.content as unknown as IdeiaPayload), ...patch })
    await hook.save()
  }, [ideiaPt, ideiaEn, canEditRef])

  // O título não passa pelas seções: o que ainda não foi aceito fica aqui.
  const titlePendingRef = useRef<Partial<Record<'pt' | 'en', string>>>({})
  const titleRunningRef = useRef<Partial<Record<'pt' | 'en', Promise<void>>>>({})
  const [titleDirty, setTitleDirty] = useState(false)
  const syncTitleDirty = useCallback(() => setTitleDirty(Object.keys(titlePendingRef.current).length > 0), [])

  const saveTitleRef = useRef<((lang: 'pt' | 'en', title: string) => Promise<void>) | null>(null)
  const titleBandId = useCallback((lang: 'pt' | 'en') => `save-failed:video-title:${initialState.itemId}:${lang}`, [initialState.itemId])
  // Um por instância: a tela fechada reconhece a própria faixa.
  const [titleRetry] = useState(() => {
    const again = (lang: 'pt' | 'en') => () => {
      const title = titlePendingRef.current[lang]
      return title === undefined ? undefined : saveTitleRef.current?.(lang, title)
    }
    return { pt: again('pt'), en: again('en') }
  })
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      // Saiu em visualização (ou publicado travado): não grava mais, só copiar.
      if (!canEditRef.current) for (const lang of ['pt', 'en'] as const) orphanSaveFailure(titleBandId(lang))
    }
  }, [titleBandId, canEditRef])
  useHoldSaveIds([titleBandId('pt'), titleBandId('en')])
  // Em visualização o botão não faria nada: some, e volta ao editar.
  const onCanEditChange = useCallback((canEdit: boolean) => {
    for (const lang of ['pt', 'en'] as const) patchSaveFailure(titleBandId(lang), { retry: canEdit ? titleRetry[lang] : undefined })
  }, [titleBandId, titleRetry])
  const saveTitle = useCallback((lang: 'pt' | 'en', title: string) => {
    if (!canEditRef.current) return Promise.resolve() // view mode / published lock — never persist content
    titlePendingRef.current[lang] = title
    syncTitleDirty()
    const toastId = titleBandId(lang)
    const running = (async () => {
      // Falhou (recusa ou exceção): segue pendente, e a saída da tela tenta de novo.
      const send = () => saveVideoTitle(initialState.itemId, lang, title, versionRef.current).catch(() => null)
      const sentVersion = versionRef.current
      let res = await send()
      // Uma seção desta tela subiu a versão durante o envio: não é conflito de outro lugar.
      if (res && !res.ok && res.error === 'version_conflict' && versionRef.current !== sentVersion && titlePendingRef.current[lang] === title) {
        res = await send()
      }
      if (res?.ok) {
        setVersion(res.version)
        versionRef.current = res.version
        if (titlePendingRef.current[lang] === title) delete titlePendingRef.current[lang]
        syncTitleDirty()
        clearSaveFailed(toastId, mountedRef.current ? undefined : titleRetry[lang])
      } else if (titlePendingRef.current[lang] === title) {
        saveFailed(toastId, {
          // Conflito: repetir nunca daria certo, resta copiar.
          movedText: res?.error === 'version_conflict' ? title : undefined,
          retry: canEditRef.current ? titleRetry[lang] : undefined,
          text: title,
          dead: !mountedRef.current,
        })
      }
      setIdeia((prev) => ({ ...prev, [lang]: { ...prev[lang], title } }))
    })()
    titleRunningRef.current[lang] = running
    return running
  }, [initialState.itemId, canEditRef, syncTitleDirty, titleBandId, titleRetry])
  saveTitleRef.current = saveTitle

  const saveRoteiro = useCallback(async (lang: 'pt' | 'en', content: RoteiroContentV3, opts?: { force?: boolean }) => {
    // CREATE-from-empty path passes { force: true }: the seed is dispatched in the SAME tick as
    // SET_EDIT_MODE('edit'), but canEditRef only flips on the next render — without `force` the
    // explicit create would be dropped. Normal edits stay gated (view mode / published lock).
    if (!canEditRef.current && !opts?.force) return
    setRoteiro((prev) => ({ ...prev, [lang]: content }))
    const hook = lang === 'pt' ? roteiroPt : roteiroEn
    hook.setContent(content as unknown as SectionData['content'])
    await hook.save()
  }, [roteiroPt, roteiroEn, canEditRef])

  const appendSiblings = useCallback(() => {
    /* wired to Cowork generation in P3 */
  }, [])

  const savePostprod = useCallback(async (lang: 'pt' | 'en', patch: Partial<PosBrief>, opts?: { force?: boolean }) => {
    // CREATE-from-empty path passes { force: true } (see saveRoteiro). Normal patches stay gated.
    if (!canEditRef.current && !opts?.force) return
    const hook = lang === 'pt' ? postprodPt : postprodEn
    // Replace-not-merge guard: only shallow-merge onto an existing *valid current* brief.
    // If the stored content is legacy (has `schema_version`, lacks `kind`) or otherwise
    // fails the strict schema, spreading the patch over it would carry forbidden legacy
    // keys → strict parse fails on read-back → the legacy fallback sticks forever. So we
    // reset the base to a fresh `{ kind: 'brief' }` before applying the patch.
    const raw: unknown = hook.content ?? null
    const base: PosBrief | { kind: 'brief' } = PosBriefSchema.safeParse(raw).success
      ? (raw as PosBrief)
      : { kind: 'brief' }
    hook.setContent({ ...base, ...patch } as unknown as SectionData['content'])
    await hook.save()
  }, [postprodPt, postprodEn, canEditRef])

  const savePublish = useCallback(async (lang: 'pt' | 'en', patch: Partial<ABDraft>, opts?: { force?: boolean }) => {
    // CREATE-from-empty path passes { force: true } (see saveRoteiro). Normal patches stay gated.
    if (!canEditRef.current && !opts?.force) return
    const hook = lang === 'pt' ? publishPt : publishEn
    // Replace-not-merge guard (mirrors savePostprod): only shallow-merge onto a *valid current*
    // A/B draft. A malformed/partial stored payload (e.g. legacy one-original shape) would
    // otherwise be spread under the patch → strict parse fails on read-back → edits silently
    // lost. So we re-base the patch onto a fresh empty 4-up draft before applying it.
    const raw: unknown = hook.content ?? null
    const base: ABDraft = ABDraftSchema.safeParse(raw).success ? (raw as ABDraft) : EMPTY_AB_DRAFT
    hook.setContent({ ...base, ...patch } as unknown as SectionData['content'])
    await hook.save()
  }, [publishPt, publishEn, canEditRef])

  const advanceToRecorded = useCallback(async (id: string, v: number) => {
    const res = await advanceToRecordedAction(id, v)
    if (res.ok) {
      const next = (res.data as { version?: number } | undefined)?.version
      if (typeof next === 'number') setVersion(next)
    }
    return { ok: res.ok, error: res.ok ? undefined : res.error }
  }, [])

  const publishVideo = useCallback(async (id: string, v: number) => {
    const res = await publishVideoAction(id, v)
    if (res.ok) {
      const next = res.data?.version
      if (typeof next === 'number') setVersion(next)
      return { ok: true as const, stage: res.data?.stage ?? 'published', version: next ?? v, aviso: res.data?.aviso ?? null }
    }
    return { ok: false as const, error: res.error }
  }, [])

  const anyDirty = ideiaPt.isDirty || ideiaEn.isDirty || roteiroPt.isDirty || roteiroEn.isDirty || postprodPt.isDirty || postprodEn.isDirty || publishPt.isDirty || publishEn.isDirty || titleDirty
  const anySaving = ideiaPt.isSaving || ideiaEn.isSaving || roteiroPt.isSaving || roteiroEn.isSaving || postprodPt.isSaving || postprodEn.isSaving || publishPt.isSaving || publishEn.isSaving
  const sections = [ideiaPt, ideiaEn, roteiroPt, roteiroEn, postprodPt, postprodEn, publishPt, publishEn]
  const sectionsRef = useRef(sections)
  sectionsRef.current = sections
  const hasPendingChanges = useCallback(
    () => sectionsRef.current.some((s) => s.isPending()) || Object.keys(titlePendingRef.current).length > 0,
    [],
  )
  /** false: sobrou mudança sem gravar. */
  const saveAll = useCallback(async () => {
    if (!canEditRef.current) return !hasPendingChanges() // ⌘S / nav-guard flush — view mode / published lock never persists
    // Uma gravação por vez: título e seções sobem a versão do mesmo item, e cada recusa já
    // deixou a versão nova guardada para a tentativa seguinte.
    await Promise.all(Object.values(titleRunningRef.current))
    for (const s of sectionsRef.current) {
      await s.save()
      if (s.isPending()) await s.save()
    }
    for (const lang of ['pt', 'en'] as const) {
      const title = titlePendingRef.current[lang]
      if (title !== undefined) await saveTitle(lang, title)
    }
    return !hasPendingChanges()
  }, [saveTitle, hasPendingChanges, canEditRef])
  const discardPending = useCallback(() => {
    for (const lang of ['pt', 'en'] as const) clearSaveFailed(titleBandId(lang))
    titlePendingRef.current = {}
    setTitleDirty(false)
    sectionsRef.current.forEach((s) => s.discard())
  }, [])

  // Live section-content map (unwrapped) keyed by getSectionKey output — StageBody reads
  // postprod_<lang>/publish_<lang> off this and parses the content with the section schemas.
  const sectionsContent = useMemo<Record<string, unknown>>(() => ({
    postprod_pt: postprodPt.content ?? null,
    postprod_en: postprodEn.content ?? null,
    publish_pt: publishPt.content ?? null,
    publish_en: publishEn.content ?? null,
  }), [postprodPt.content, postprodEn.content, publishPt.content, publishEn.content])

  // Design-handoff editor model — derived from the live ideia/roteiro/metadata so
  // stage components read `cur = versions[lang]` (editor-model.ts).
  const versions = useMemo(
    () => toEditorModel({ ideia, roteiro, pillar: initial.pillar, durationRange: initial.durationRange }),
    [ideia, roteiro, initial.pillar, initial.durationRange],
  )

  const data: VideoData = useMemo(() => ({
    ideia,
    roteiro,
    versions,
    pillar: initial.pillar,
    durationRange: initial.durationRange,
    saveIdeia,
    saveTitle,
    saveRoteiro,
    appendSiblings,
    hasUnsavedChanges: anyDirty,
    hasPendingChanges,
    saveAll,
    discardPending,
    autosaveState: anySaving ? 'saving' : anyDirty ? 'unsaved' : 'saved',
    sections: sectionsContent,
    abJoinFacts: initial.abJoinFacts,
    winnerVariantId: initial.winnerVariantId,
    savePostprod,
    savePublish,
    advanceToRecorded,
    publishVideo,
  }), [
    ideia, roteiro, versions, initial.pillar, initial.durationRange, saveIdeia, saveTitle, saveRoteiro, appendSiblings,
    anyDirty, anySaving, hasPendingChanges, saveAll, discardPending, sectionsContent, initial.abJoinFacts, initial.winnerVariantId,
    savePostprod, savePublish, advanceToRecorded, publishVideo,
  ])

  return (
    <VideoEditorErrorBoundary>
      <VideoEditorProvider initialState={initialState} liveVersion={version} setLiveVersion={setVersion}>
        <AutosaveGate canEditRef={canEditRef} onChange={onCanEditChange} />
        <VideoDataProvider value={data}>
          <EditorShell />
        </VideoDataProvider>
      </VideoEditorProvider>
    </VideoEditorErrorBoundary>
  )
}
