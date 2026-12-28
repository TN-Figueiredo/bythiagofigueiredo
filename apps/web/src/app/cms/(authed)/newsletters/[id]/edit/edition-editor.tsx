'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import { useHubHref } from '../../../_shared/hub-query'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { toast } from 'sonner'
import { saveFailed, clearSaveFailed, newSaveFailureId, patchSaveFailure, useHoldSaveIds, htmlToPlainText } from '@/app/cms/(authed)/_shared/save-failed'
import { SaveFailedBands } from '@/app/cms/(authed)/_shared/save-failed-bands'
import type { JSONContent } from '@tiptap/core'
import { ArrowLeft, Calendar, Eye, BarChart3, RotateCcw, Command } from 'lucide-react'
import dynamic from 'next/dynamic'

const TipTapEditor = dynamic(
  () => import('../../../_shared/editor/tiptap-editor').then(m => ({ default: m.TipTapEditor })),
  { ssr: false, loading: () => <div className="h-64 animate-pulse rounded-lg bg-cms-border" /> }
)
import { useMediaGallery } from '../../../_shared/media/use-media-gallery'
import { MediaGalleryModal } from '../../../_shared/media/media-gallery-modal'
import { CROP_PRESETS } from '../../../_shared/media/types'
import { trackMediaUsageAction } from '../../../media/actions'
import { useAutosave, writeDraft } from '../../../_shared/editor/use-autosave'
import { useReopenCreated, useWarnUncreated, hasHtmlText, LEAVE_FAILED_MESSAGE } from '../../../_shared/editor/new-item-leave'
import { AutosaveIndicator } from '../../../_shared/editor/autosave-indicator'
import { SaveBar } from '../../../_shared/editor/save-bar'
import { NavigationGuard, inEditableText } from '../../../_shared/editor/navigation-guard'
import { ReadOnlyOverlay } from '../../../_shared/editor/read-only-overlay'
import { DeleteConfirmModal } from '../../../_shared/editor/delete-confirm-modal'
import { MoreMenu } from '../../../_shared/editor/more-menu'
import { useCanAdminSite, AdminOnlyNote } from '@/lib/cms/site-admin-context'
import { EmailPreview } from '../../_components/email-preview'
import { ScheduleModal } from '../../_components/schedule-modal'
import { SendNowModal } from '../../_components/send-now-modal'
import { ContextualBanner } from '../../_components/contextual-banner'
import { TypeSelector } from '../../_components/type-selector'
import { StatsStrip } from '../../_components/stats-strip'
import { SendTestModal } from '../../_components/send-test-modal'
import {
  saveEdition,
  createEdition,
  sendTestEmail,
  duplicateEdition,
  deleteEdition,
  scheduleEdition,
  cancelEdition,
  sendNow,
  revertToDraft,
  renderEmailPreview,
  uploadNewsletterImage,
  retryEdition,
} from '../../actions'

// ─── Types ──────────────────────────────────────────────────────────────────

const TEST_REFUSALS: Record<string, string> = {
  recipient_bounced: 'this address bounced permanently and cannot receive email',
  recipient_suppressed: 'this address unsubscribed or marked our email as spam',
  recipient_check_failed: 'could not check this address, nothing was sent',
}

interface EditionData {
  id: string
  subject: string
  preheader: string | null
  content_json: JSONContent | null
  content_html: string | null
  status: string
  notes: string | null
  newsletter_type_id: string | null
  newsletter_types: { name: string; color: string; sender_name: string | null; sender_email: string | null } | null
  segment: string | null
  web_archive_enabled: boolean
  scheduled_at?: string | null
  stats_delivered?: number | null
  stats_opens?: number | null
  stats_clicks?: number | null
  stats_bounces?: number | null
  error_message?: string | null
}

interface EditionEditorProps {
  displayId?: string | null
  edition: EditionData | null
  subscriberCount: number
  types: Array<{ id: string; name: string; color: string }>
  initialTypeId?: string | null
  userEmail?: string
  siteTimezone?: string
  nowMs: number
  siteId?: string
  locale?: 'en' | 'pt-BR'
}

// ─── Constants ──────────────────────────────────────────────────────────────

const LOCKED_STATUSES = new Set(['sending', 'sent', 'failed', 'cancelled'])
const AUTO_SAVE_STATUSES = new Set(['draft', 'idea'])

const STATUS_PILL: Record<string, string> = {
  draft: 'bg-[#374151] text-[#d1d5db]',
  scheduled: 'bg-purple-500/15 text-[#c084fc]',
  sending: 'bg-blue-500/15 text-[#60a5fa]',
  sent: 'bg-emerald-500/15 text-[#4ade80]',
  failed: 'bg-red-500/15 text-[#f87171]',
  cancelled: 'bg-[#374151] text-[#9ca3af]',
  idea: 'bg-[#374151] text-[#d1d5db]',
  ready: 'bg-indigo-500/15 text-[#818cf8]',
  review: 'bg-amber-500/15 text-[#fbbf24]',
  queued: 'bg-cyan-500/15 text-[#22d3ee]',
}

// Só o assunto preenchido: cria depois desta pausa.
const SUBJECT_IDLE_MS = 3000

// ─── Component ──────────────────────────────────────────────────────────────

export function EditionEditor({
  displayId,
  edition,
  subscriberCount,
  types,
  initialTypeId,
  userEmail = '',
  siteTimezone = 'America/Sao_Paulo',
  nowMs,
  siteId,
  locale = 'pt-BR',
}: EditionEditorProps) {
  const router = useRouter()
  // Degrau "administrar o site": disparar/agendar/cancelar envio é só de quem administra.
  const canAdminSite = useCanAdminSite()

  // ── Ephemeral / isDirty pattern ───────────────────────────────────────────
  const [editionId, setEditionId] = useState(edition?.id ?? null)
  const isEphemeral = editionId === null
  const isCreatingRef = useRef(false)
  // Criada nesta tela: grava o que foi digitado até aqui. A tela continua em /new.
  const createdHere = edition === null && editionId !== null
  const status = edition?.status ?? 'draft'
  const isReadOnly = LOCKED_STATUSES.has(status)
  const saveMode = AUTO_SAVE_STATUSES.has(status) ? 'auto' as const : 'manual' as const

  // ── Field state ───────────────────────────────────────────────────────────
  const [subject, setSubject] = useState(edition?.subject ?? '')
  const [preheader, setPreheader] = useState(edition?.preheader ?? '')
  const [contentJson, setContentJson] = useState<JSONContent | null>(
    edition?.content_json ?? null,
  )
  const [contentHtml, setContentHtml] = useState(edition?.content_html ?? '')
  const [notes, setNotes] = useState(edition?.notes ?? '')
  const [segment, setSegment] = useState(edition?.segment ?? 'all')
  const [selectedTypeId, setSelectedTypeId] = useState<string | null>(
    edition?.newsletter_type_id ?? initialTypeId ?? types[0]?.id ?? null,
  )

  // ── UI state ──────────────────────────────────────────────────────────────
  const [actionInProgress, setActionInProgress] = useState(false)
  // Agendando ou enviando: o status só muda quando a tela recarrega, e até lá o link pergunta.
  const [leavingDraft, setLeavingDraft] = useState(false)
  useEffect(() => setLeavingDraft(false), [status])
  const hubHref = useHubHref('cms:newsletters-hub', '/cms/newsletters', '/cms/newsletters?tab=editorial')
  const [showPreview, setShowPreview] = useState(false)
  const [showScheduleModal, setShowScheduleModal] = useState(false)
  const [showSendNowModal, setShowSendNowModal] = useState(false)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [showSendTestModal, setShowSendTestModal] = useState(false)

  // ── Media gallery (inline images) ────────────────────────────────────────
  const inlineGallery = useMediaGallery()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tiptapEditorRef = useRef<any>(null)

  // ── Refs ───────────────────────────────────────────────────────────────────
  // Tipo trocado nesta tela: vai em todo envio até gravar. undefined = não mexer no tipo gravado.
  const changedTypeRef = useRef<string | null | undefined>(undefined)
  // O tipo na tela agora, para o caso de mudar enquanto a edição é criada.
  const selectedTypeRef = useRef(selectedTypeId)
  selectedTypeRef.current = selectedTypeId
  const fieldsRef = useRef({ subject, preheader, contentJson, contentHtml, notes, segment })
  fieldsRef.current = { subject, preheader, contentJson, contentHtml, notes, segment }

  // Um por instância: dois rascunhos recusados não dividem a faixa.
  const [createFailId] = useState(() => newSaveFailureId('create-failed:newsletter'))
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      // Sem assunto o servidor recusa criar: com a tela fechada, só dá para copiar.
      if (!fieldsRef.current.subject.trim()) patchSaveFailure(createFailId, { movedText: pendingText(), retry: undefined })
    }
  }, [createFailId])
  useHoldSaveIds(editionId ? [`save-failed:newsletter:${editionId}`] : [])

  function pendingText() {
    const f = fieldsRef.current
    return [f.subject, f.preheader, htmlToPlainText(f.contentHtml), f.notes].filter(Boolean).join('\n\n')
  }

  // ── Autosave ──────────────────────────────────────────────────────────────
  const saveFn = useCallback(async (data: Record<string, unknown>) => {
    if (!editionId) return { ok: false, error: 'ephemeral' }
    const result = await saveEdition(editionId, data as Parameters<typeof saveEdition>[1])
    // Gravado: não reenviar, para não desfazer uma troca feita em outro lugar.
    if (result.ok && data.newsletter_type_id === changedTypeRef.current) changedTypeRef.current = undefined
    return result
  }, [editionId])

  const { state: saveState, lastSavedAt, hasUnsavedChanges, scheduleSave, saveNow: saveImmediate, forceSave, isDirty, discard, mode: currentSaveMode } = useAutosave({
    editionId,
    saveFn,
    enabled: !isReadOnly && !isEphemeral,
    mode: saveMode,
    getPayload: () => getSavePayload(),
  })

  // ── Payload builder ───────────────────────────────────────────────────────
  function getSavePayload(overrides?: Partial<typeof fieldsRef.current>) {
    const f = { ...fieldsRef.current, ...overrides }
    return {
      subject: f.subject,
      preheader: f.preheader || undefined,
      content_json: f.contentJson ? JSON.stringify(f.contentJson) : undefined,
      content_html: f.contentHtml || undefined,
      notes: f.notes || undefined,
      segment: f.segment,
      newsletter_type_id: changedTypeRef.current,
    }
  }

  function scheduleAutosave(overrides?: Partial<typeof fieldsRef.current>) {
    if (overrides) Object.assign(fieldsRef.current, overrides)
    scheduleSave(getSavePayload())
  }

  // ── Gravar o digitado durante a criação ───────────────────────────────────
  useEffect(() => {
    if (createdHere) void forceSave(getSavePayload())
    // Só na criação.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createdHere])

  // Saída pedida pela pessoa: grava antes; sem gravar, fica.
  async function flushBeforeLeave(): Promise<boolean> {
    if (!hasUnsavedChanges) return true
    const { ok } = await forceSave(getSavePayload())
    if (!ok) toast.error(LEAVE_FAILED_MESSAGE)
    return ok
  }
  useReopenCreated('newsletter', edition === null, editionId, (id) => router.replace(`/cms/newsletters/${id}/edit`))
  // Saída confirmada: a criação em voo não põe faixa depois.
  const gaveUpRef = useRef(false)
  const confirmLeave = useWarnUncreated(
    isEphemeral && (subject.trim() !== '' || preheader.trim() !== '' || notes.trim() !== '' || hasHtmlText(contentHtml)),
    // Saída confirmada: o timer do assunto não pode criar o que a pessoa aceitou perder.
    () => {
      clearSubjectTimer()
      gaveUpRef.current = true
      clearSaveFailed(createFailId)
    },
  )

  // ── Ephemeral creation ────────────────────────────────────────────────────
  const createRef = useRef<(() => Promise<void>) | null>(null)
  const handleFirstEdit = useCallback(async () => {
    if (!isEphemeral || isCreatingRef.current) return
    isCreatingRef.current = true
    gaveUpRef.current = false
    const payload = {
      subject: fieldsRef.current.subject,
      preheader: fieldsRef.current.preheader || undefined,
      content_json: fieldsRef.current.contentJson ? JSON.stringify(fieldsRef.current.contentJson) : undefined,
      content_html: fieldsRef.current.contentHtml || undefined,
      newsletter_type_id: selectedTypeId,
      segment: fieldsRef.current.segment,
    }
    // Exceção (rede, sessão, deploy) vale como recusa: a próxima tentativa cria de novo.
    const result = await createEdition(payload).catch(() => null)
    if (result?.ok && result.editionId) {
      const typeNow = selectedTypeRef.current
      if (typeNow !== payload.newsletter_type_id) {
        changedTypeRef.current = typeNow
        const saved = await saveEdition(result.editionId, { newsletter_type_id: typeNow }).catch(() => null)
        if (!saved?.ok) toast.error('Não salvou o tipo da newsletter. Confira antes de enviar.')
      }
      // Tela já fechada: não há autosave nem cópia local, então grava daqui.
      if (!mountedRef.current && pendingText()) await saveAfterClose(result.editionId)
      else clearSaveFailed(createFailId)
      setEditionId(result.editionId)
    } else {
      // Tentado de novo já sem a tela e sem assunto: repetir nunca daria certo.
      const hopeless = !mountedRef.current && !fieldsRef.current.subject.trim()
      if (!gaveUpRef.current) saveFailed(createFailId, hopeless ? { movedText: pendingText() } : { retry: () => createRef.current?.() })
      isCreatingRef.current = false
    }
  }, [isEphemeral, selectedTypeId, createFailId])
  createRef.current = handleFirstEdit

  // A faixa de criação só sai com o texto gravado; recusado, vira a da edição, com cópia local.
  async function saveAfterClose(id: string) {
    const data = getSavePayload()
    const text = pendingText()
    const failureId = `save-failed:newsletter:${id}`
    async function send() {
      const saved = await saveEdition(id, data).catch(() => null)
      if (!saved?.ok) writeDraft(id, data)
      clearSaveFailed(createFailId)
      if (saved?.ok) clearSaveFailed(failureId, send)
      else if (!gaveUpRef.current) saveFailed(failureId, { retry: send, text, dead: true })
    }
    await send()
  }

  function maybeCreateEphemeral() {
    if (isEphemeral && fieldsRef.current.subject.trim().length > 0) {
      handleFirstEdit()
    }
  }

  const subjectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const createIfFilledRef = useRef(maybeCreateEphemeral)
  createIfFilledRef.current = maybeCreateEphemeral
  function clearSubjectTimer() {
    if (subjectTimerRef.current) clearTimeout(subjectTimerRef.current)
    subjectTimerRef.current = null
  }
  useEffect(() => clearSubjectTimer, [])

  // ── Field handlers ────────────────────────────────────────────────────────
  function handleSubjectChange(value: string) {
    setSubject(value)
    if (!isEphemeral) {
      scheduleAutosave({ subject: value })
    } else {
      clearSubjectTimer()
      subjectTimerRef.current = setTimeout(() => createIfFilledRef.current(), SUBJECT_IDLE_MS)
    }
  }

  function handlePreheaderChange(value: string) {
    setPreheader(value)
    if (!isEphemeral) {
      scheduleAutosave({ preheader: value })
    } else {
      fieldsRef.current.preheader = value
      maybeCreateEphemeral()
    }
  }

  function handleEditorChange(json: JSONContent, html: string) {
    setContentJson(json)
    setContentHtml(html)
    if (!isEphemeral) {
      scheduleAutosave({ contentJson: json, contentHtml: html })
    } else {
      fieldsRef.current.contentJson = json
      fieldsRef.current.contentHtml = html
      maybeCreateEphemeral()
    }
  }

  function handleNotesChange(value: string) {
    setNotes(value)
    if (!isEphemeral) {
      scheduleAutosave({ notes: value })
    }
  }

  function handleSegmentChange(value: string) {
    setSegment(value)
    if (!isEphemeral) {
      scheduleAutosave({ segment: value })
    } else {
      fieldsRef.current.segment = value
    }
  }

  function handleTypeChange(typeId: string | null) {
    setSelectedTypeId(typeId)
    if (!isEphemeral && editionId) {
      changedTypeRef.current = typeId
      saveImmediate(getSavePayload())
    }
  }

  // ── Subject blur triggers creation ────────────────────────────────────────
  function handleSubjectBlur() {
    clearSubjectTimer()
    if (isEphemeral && subject.trim().length > 0) {
      fieldsRef.current.subject = subject
      handleFirstEdit()
    }
  }

  // ── Image upload ──────────────────────────────────────────────────────────
  async function handleImageUpload(file: File): Promise<string | null> {
    if (!editionId) {
      toast.error('Save the edition first before uploading images')
      return null
    }
    const toastId = toast.loading('Uploading image...')
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('editionId', editionId)
      const result = await uploadNewsletterImage(fd)
      if (result.ok) {
        toast.success('Image uploaded', { id: toastId })
        return result.url
      }
      toast.error(`Upload failed: ${result.error}`, { id: toastId })
      return null
    } catch {
      toast.error('Upload failed unexpectedly', { id: toastId })
      return null
    }
  }

  // ── Actions ───────────────────────────────────────────────────────────────
  async function handleSendTest(email: string) {
    if (!editionId) return
    const result = await sendTestEmail(editionId, email)
    if (result.ok) toast.success(`Test email sent to ${result.sentTo}`)
    else toast.error(`Test failed: ${TEST_REFUSALS[result.error] ?? result.error}`)
    setShowSendTestModal(false)
  }

  async function handleDuplicate() {
    if (!editionId || !(await flushBeforeLeave())) return
    const result = await duplicateEdition(editionId)
    if (result.ok && result.editionId) {
      toast.success('Duplicated')
      router.push(`/cms/newsletters/${result.editionId}/edit`)
    } else {
      toast.error('Duplicate failed')
    }
  }

  async function handleDelete(confirmText?: string) {
    if (!editionId || actionInProgress) return
    if (!(await flushBeforeLeave())) return
    setActionInProgress(true)
    try {
      const result = await deleteEdition(editionId, { confirmed: true, confirmText })
      if (result.ok) {
        toast.success('Deleted')
        router.push('/cms/newsletters')
      } else {
        toast.error(`Delete failed: ${'error' in result ? result.error : 'unknown'}`)
      }
    } catch {
      toast.error('Delete failed')
    } finally {
      setActionInProgress(false)
    }
  }

  // Agendar e enviar leem o banco: antes, o texto da tela tem de estar gravado.
  async function flushBeforeSend(): Promise<boolean> {
    if (!hasUnsavedChanges) return true
    const { ok } = await forceSave(getSavePayload())
    if (!ok) toast.error('Could not save the latest changes. Nothing was sent or scheduled.')
    return ok
  }

  // Em /new o status vem de `edition` (nulo): só a tela da edição mostra o novo.
  function showSavedState() {
    if (edition) {
      router.refresh()
      return
    }
    router.replace(`/cms/newsletters/${editionId}/edit`)
  }

  async function handleSchedule(scheduledAt: string) {
    if (!editionId || actionInProgress) return
    setActionInProgress(true)
    try {
      if (!(await flushBeforeSend())) return
      setLeavingDraft(true)
      const result = await scheduleEdition(editionId, scheduledAt)
      if (result.ok) {
        toast.success(`Scheduled for ${new Date(scheduledAt).toLocaleString()}`)
        setShowScheduleModal(false)
        showSavedState()
      } else {
        setLeavingDraft(false)
        toast.error(`Schedule failed: ${result.error}`)
      }
    } finally {
      setActionInProgress(false)
    }
  }

  async function handleSendNow() {
    if (!editionId || actionInProgress) return
    setActionInProgress(true)
    try {
      if (!(await flushBeforeSend())) return
      setLeavingDraft(true)
      const result = await sendNow(editionId)
      if (result.ok) {
        toast.success('Sending to subscribers...')
        setShowSendNowModal(false)
        showSavedState()
      } else {
        setLeavingDraft(false)
        toast.error(`Send failed: ${result.error}`)
      }
    } finally {
      setActionInProgress(false)
    }
  }

  async function handleUnschedule() {
    if (!editionId) return
    const result = await cancelEdition(editionId)
    if (result.ok) {
      toast.success('Unscheduled, reverted to draft')
      router.refresh()
    } else {
      toast.error(`Unschedule failed: ${result.error}`)
    }
  }

  async function handleRetry() {
    if (!editionId || actionInProgress) return
    setActionInProgress(true)
    try {
      const result = await retryEdition(editionId)
      if (result.ok) {
        toast.success('Retrying send...')
        router.refresh()
      } else {
        toast.error(`Retry failed: ${result.error}`)
      }
    } finally {
      setActionInProgress(false)
    }
  }

  async function handleRevertToDraft() {
    if (!editionId) return
    const result = await revertToDraft(editionId)
    if (result.ok) {
      toast.success('Reverted to draft')
      router.refresh()
    } else {
      toast.error(`Revert failed: ${result.error}`)
    }
  }

  // ── NavigationGuard save callback ─────────────────────────────────────────
  const handleGuardSave = useCallback(async () => {
    if (editionId) {
      return forceSave(getSavePayload())
    }
  }, [editionId, forceSave])

  const navigationGuard = (
    <NavigationGuard
      hasUnsavedChanges={hasUnsavedChanges}
      onSave={handleGuardSave}
      onDiscard={() => { clearSaveFailed(createFailId); discard({ keepCopy: false }) }}
      holdLinksWhen={(link) => isDirty() && !inEditableText(link)}
      askOnLinks={saveMode !== 'auto' || leavingDraft}
      waitingLabel="Saving before leaving…"
    />
  )

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault()
        if (!isEphemeral) {
          saveImmediate(getSavePayload())
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault()
        if (!isEphemeral) {
          setShowPreview((v) => !v)
        }
      }
      if (e.key === 'Escape') {
        if (showPreview) {
          setShowPreview(false)
        } else if (isEphemeral && confirmLeave()) {
          router.push('/cms/newsletters')
        }
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [saveImmediate, isEphemeral, showPreview, router, confirmLeave])

  // ── Derived values ────────────────────────────────────────────────────────
  const senderName = edition?.newsletter_types?.sender_name ?? 'Thiago Figueiredo'
  const senderEmail = edition?.newsletter_types?.sender_email ?? 'newsletter@bythiagofigueiredo.com'

  // Reading time estimate (~200 wpm)
  const wordCount = contentHtml
    ? contentHtml.replace(/<[^>]*>/g, '').split(/\s+/).filter(Boolean).length
    : 0
  const readingTimeMin = Math.max(1, Math.ceil(wordCount / 200))

  const segmentLabel = segment === 'all'
    ? `All subscribers`
    : segment === 'high_engagement'
      ? 'High engagement'
      : segment === 're_engagement'
        ? 'Re-engagement'
        : segment === 'new_subscribers'
          ? 'New subscribers'
          : segment

  // Stats for sent/failed editions
  const hasStats = (status === 'sent' || status === 'failed') && (
    edition?.stats_delivered != null || edition?.stats_opens != null
  )
  const statsData = hasStats ? {
    delivered: edition?.stats_delivered ?? undefined,
    openRate: edition?.stats_opens != null && edition?.stats_delivered
      ? Math.round((edition.stats_opens / edition.stats_delivered) * 100)
      : undefined,
    clickRate: edition?.stats_clicks != null && edition?.stats_delivered
      ? Math.round((edition.stats_clicks / edition.stats_delivered) * 100)
      : undefined,
    bounces: edition?.stats_bounces ?? undefined,
  } : null

  // ── Render ────────────────────────────────────────────────────────────────

  if (showPreview && editionId) {
    return (
      <div className="flex flex-col h-[calc(100vh-64px)] bg-[#030712]">
        {navigationGuard}
        <EmailPreview
          editionId={editionId}
          renderPreview={renderEmailPreview}
          onSendTest={() => setShowSendTestModal(true)}
          onBack={() => setShowPreview(false)}
        />
        <SendTestModal
          open={showSendTestModal}
          subject={subject}
          userEmail={userEmail}
          onConfirm={handleSendTest}
          onCancel={() => setShowSendTestModal(false)}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col h-[calc(100vh-64px)] bg-[#030712]">
      {navigationGuard}

      {/* ── Top bar ────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between h-12 px-4 border-b border-[#1f2937] bg-[#030712] shrink-0 max-sm:h-auto max-sm:min-h-12 max-sm:flex-wrap">
        {/* Left side */}
        <div className="flex items-center gap-3 min-w-0 max-sm:flex-wrap">
          <Link
            href={hubHref}
            className="flex items-center gap-1.5 text-xs text-[#9ca3af] hover:text-[#d1d5db] transition-colors shrink-0"
          >
            <ArrowLeft size={14} />
            Hub
          </Link>
          <div className="w-px h-5 bg-[#1f2937] shrink-0" />
          {displayId && (
            <span className="rounded bg-[#1f2937] px-2 py-0.5 text-[10px] font-bold tabular-nums tracking-wide text-[#9ca3af] shrink-0">
              {displayId}
            </span>
          )}
          <TypeSelector
            types={types}
            selectedTypeId={selectedTypeId}
            onChange={handleTypeChange}
            disabled={isReadOnly}
          />
          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium capitalize shrink-0 ${STATUS_PILL[status] ?? STATUS_PILL.draft}`}>
            {isEphemeral ? 'new' : status}
          </span>
          {!isEphemeral && (
            <AutosaveIndicator state={saveState} lastSavedAt={lastSavedAt} mode={currentSaveMode} onRetry={() => saveImmediate(getSavePayload())} />
          )}
        </div>

        {/* Right side */}
        <div className="flex items-center gap-2 shrink-0 max-sm:ml-auto">
          {status === 'draft' && !isEphemeral && (
            <>
              <button
                type="button"
                onClick={() => setShowPreview(true)}
                className="flex items-center gap-1.5 rounded-md border border-[#374151] px-3 py-1.5 text-xs font-medium text-[#d1d5db] hover:bg-[#111827] transition-colors"
              >
                <Eye size={13} />
                Preview
              </button>
              {canAdminSite ? (
                <button
                  type="button"
                  onClick={() => setShowScheduleModal(true)}
                  disabled={actionInProgress}
                  className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 transition-colors disabled:opacity-50"
                >
                  <Calendar size={13} />
                  Schedule
                </button>
              ) : (
                <AdminOnlyNote action="agendar ou disparar o envio" className="text-[#9ca3af]" />
              )}
            </>
          )}
          {status === 'scheduled' && (
            <>
              <button
                type="button"
                onClick={() => setShowPreview(true)}
                className="flex items-center gap-1.5 rounded-md border border-[#374151] px-3 py-1.5 text-xs font-medium text-[#d1d5db] hover:bg-[#111827] transition-colors"
              >
                <Eye size={13} />
                Preview
              </button>
              {canAdminSite ? (
                <button
                  type="button"
                  onClick={handleUnschedule}
                  className="flex items-center gap-1.5 rounded-md border border-purple-500/40 px-3 py-1.5 text-xs font-medium text-[#c084fc] hover:bg-purple-500/10 transition-colors"
                >
                  Unschedule
                </button>
              ) : (
                <AdminOnlyNote action="cancelar um envio agendado" className="text-[#9ca3af]" />
              )}
            </>
          )}
          {status === 'sending' && (
            <button
              type="button"
              onClick={() => setShowPreview(true)}
              className="flex items-center gap-1.5 rounded-md border border-[#374151] px-3 py-1.5 text-xs font-medium text-[#d1d5db] hover:bg-[#111827] transition-colors"
            >
              <Eye size={13} />
              Preview
            </button>
          )}
          {(status === 'sent' || status === 'sending' || status === 'failed') && editionId && (
            <Link
              href={`/cms/newsletters/${editionId}/analytics`}
              className="flex items-center gap-1.5 rounded-md border border-[#374151] px-3 py-1.5 text-xs font-medium text-[#d1d5db] hover:bg-[#111827] transition-colors"
            >
              <BarChart3 size={13} />
              {status === 'sent' ? 'Analytics' : 'Entrega'}
            </Link>
          )}
          {status === 'failed' && (
            <>
              <button
                type="button"
                onClick={() => setShowPreview(true)}
                className="flex items-center gap-1.5 rounded-md border border-[#374151] px-3 py-1.5 text-xs font-medium text-[#d1d5db] hover:bg-[#111827] transition-colors"
              >
                <Eye size={13} />
                Preview
              </button>
              {canAdminSite ? (
                <button
                  type="button"
                  onClick={handleRetry}
                  disabled={actionInProgress}
                  className="flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 transition-colors disabled:opacity-50"
                >
                  <RotateCcw size={13} />
                  Retry
                </button>
              ) : (
                <AdminOnlyNote action="reenviar a edição" className="text-[#9ca3af]" />
              )}
              <button
                type="button"
                onClick={handleRevertToDraft}
                disabled={actionInProgress}
                className="flex items-center gap-1.5 rounded-md border border-[#374151] px-3 py-1.5 text-xs font-medium text-[#d1d5db] hover:bg-[#111827] transition-colors disabled:opacity-50"
              >
                Revert to Draft
              </button>
            </>
          )}
          {isEphemeral && (
            <button
              type="button"
              disabled
              className="flex items-center gap-1.5 rounded-md border border-[#374151] px-3 py-1.5 text-xs font-medium text-[#4b5563] cursor-not-allowed"
            >
              <Eye size={13} />
              Preview
            </button>
          )}

          {/* MoreMenu */}
          {!isEphemeral ? (
            <MoreMenu
              status={status}
              onSendTest={() => setShowSendTestModal(true)}
              onDuplicate={handleDuplicate}
              onSendNow={canAdminSite && status !== 'sending' && status !== 'sent' ? () => setShowSendNowModal(true) : undefined}
              onDelete={canAdminSite || !['scheduled', 'sending', 'sent'].includes(status) ? () => setShowDeleteModal(true) : undefined}
              webArchiveUrl={status === 'sent' && edition?.web_archive_enabled ? `/newsletter/archive/${editionId}` : null}
            />
          ) : (
            <MoreMenu
              status="draft"
              onDelete={() => router.push('/cms/newsletters')}
            />
          )}
        </div>
      </div>
      <SaveFailedBands />

      {/* ── Contextual banner ──────────────────────────────────────────────── */}
      <ContextualBanner
        status={isEphemeral ? null : status}
        scheduledAt={edition?.scheduled_at ?? null}
        sendProgress={null}
        errorMessage={edition?.error_message ?? null}
        siteTimezone={siteTimezone}
        nowMs={nowMs}
      />

      {/* ── Stats strip (sent/failed only) ─────────────────────────────────── */}
      {hasStats && statsData && (
        <StatsStrip
          stats={statsData}
          variant={status === 'failed' ? 'failed' : 'sent'}
        />
      )}

      {/* ── Scrollable content area ────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto min-h-0 relative">
        {isReadOnly && <ReadOnlyOverlay status={status} />}

        {/* Hero inputs */}
        <div className="px-16 pt-7 pb-2">
          <input
            type="text"
            value={subject}
            onChange={(e) => handleSubjectChange(e.target.value)}
            onBlur={handleSubjectBlur}
            disabled={isReadOnly}
            aria-label="Edition subject"
            className="w-full bg-transparent text-[26px] font-bold tracking-[-0.5px] text-[#f9fafb] placeholder-[#374151] outline-none border-none disabled:opacity-50"
            placeholder="Edition subject..."
            autoFocus={isEphemeral}
          />
          <input
            type="text"
            value={preheader}
            onChange={(e) => handlePreheaderChange(e.target.value)}
            disabled={isReadOnly}
            aria-label="Preview text"
            className="w-full bg-transparent text-sm text-[#6b7280] placeholder-[#374151] outline-none border-none mt-2 disabled:opacity-50"
            placeholder="Preview text shown in inbox..."
          />
        </div>

        {/* Segment selector */}
        <div className="px-16 pb-4 flex items-center gap-2">
          <span className="text-[10px] text-[#6b7280] uppercase tracking-wider">Send to:</span>
          <select
            value={segment}
            onChange={(e) => handleSegmentChange(e.target.value)}
            disabled={isReadOnly}
            className="rounded-full border border-[#1f2937] bg-[#111827] text-[#d1d5db] px-2.5 py-0.5 text-[11px] focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none disabled:opacity-50"
          >
            <option value="all">All subscribers ({subscriberCount})</option>
            <option value="high_engagement">High engagement</option>
            <option value="re_engagement">Re-engagement</option>
            <option value="new_subscribers">New subscribers</option>
          </select>
        </div>

        {/* TipTap Editor */}
        <div className="px-16 pb-6">
          <div>
          <TipTapEditor
            content={contentJson}
            onChange={handleEditorChange}
            onImageInserted={() => {
              if (!isEphemeral) saveImmediate(getSavePayload())
            }}
            onImageUpload={handleImageUpload}
            editable={!isReadOnly}
            onOpenGallery={siteId ? () => inlineGallery.openGallery({ folder: 'newsletters', cropPreset: CROP_PRESETS.free }) : undefined}
            editorInstanceRef={tiptapEditorRef}
          />
          </div>
        </div>

        {/* Notes section */}
        <div className="px-16 pb-8">
          <details className="group">
            <summary className="text-xs font-medium text-[#6b7280] cursor-pointer hover:text-[#9ca3af] transition-colors select-none">
              Internal Notes
            </summary>
            <textarea
              value={notes}
              onChange={(e) => handleNotesChange(e.target.value)}
              disabled={isReadOnly}
              className="mt-2 w-full rounded-lg border border-[#1f2937] bg-[#0a0f1a] text-[#d1d5db] px-3 py-2 text-sm h-20 resize-none outline-none focus:border-[#374151] disabled:opacity-50 placeholder-[#374151]"
            placeholder="Internal notes (not included in email)"
            />
          </details>
        </div>
      </div>

      {/* ── Bottom bar ─────────────────────────────────────────────────────── */}
      <div className="shrink-0 border-t border-[#1f2937] bg-[#030712] px-5 py-2.5 flex items-center justify-between">
        <div className="flex items-center gap-4 text-[10px] text-[#6b7280]">
          <span>{subscriberCount.toLocaleString()} subscriber{subscriberCount !== 1 ? 's' : ''}</span>
          <span className="w-px h-3 bg-[#1f2937]" />
          <span>{segmentLabel}</span>
          <span className="w-px h-3 bg-[#1f2937]" />
          <span>{readingTimeMin} min read</span>
        </div>
        <div className="flex items-center gap-3 text-[10px] text-[#4b5563]">
          <span className="flex items-center gap-1">
            <kbd className="inline-flex items-center justify-center h-4 min-w-[16px] px-1 rounded bg-[#1f2937] text-[9px] text-[#6b7280] font-mono">
              <Command size={8} />S
            </kbd>
            Save
          </span>
          <span className="flex items-center gap-1">
            <kbd className="inline-flex items-center justify-center h-4 min-w-[16px] px-1 rounded bg-[#1f2937] text-[9px] text-[#6b7280] font-mono">
              <Command size={8} /><span className="text-[8px]">&#8679;</span>P
            </kbd>
            Preview
          </span>
          <span className="flex items-center gap-1">
            <kbd className="inline-flex items-center justify-center h-4 min-w-[16px] px-1 rounded bg-[#1f2937] text-[9px] text-[#6b7280] font-mono">
              Esc
            </kbd>
            Exit
          </span>
        </div>
      </div>

      <SaveBar
        state={saveState}
        hasUnsavedChanges={hasUnsavedChanges}
        mode={currentSaveMode}
        status={status}
        onSave={() => saveImmediate(getSavePayload())}
        onRetry={() => saveImmediate(getSavePayload())}
      />

      {/* ── Modals ─────────────────────────────────────────────────────────── */}
      <ScheduleModal
        open={showScheduleModal}
        audienceCount={subscriberCount}
        siteTimezone={siteTimezone}
        onConfirm={handleSchedule}
        onCancel={() => setShowScheduleModal(false)}
      />
      <SendNowModal
        open={showSendNowModal}
        subject={subject}
        recipientCount={subscriberCount}
        senderName={senderName}
        senderEmail={senderEmail}
        onConfirm={handleSendNow}
        onCancel={() => setShowSendNowModal(false)}
      />
      <DeleteConfirmModal
        open={showDeleteModal}
        title={`Delete "${subject || 'Untitled'}"?`}
        description="This cannot be undone."
        impactLevel={status === 'sent' ? 'high' : contentHtml ? 'medium' : 'low'}
        onConfirm={handleDelete}
        onCancel={() => setShowDeleteModal(false)}
      />
      <SendTestModal
        open={showSendTestModal}
        subject={subject}
        userEmail={userEmail}
        onConfirm={handleSendTest}
        onCancel={() => setShowSendTestModal(false)}
      />
      {siteId && (
        <MediaGalleryModal
          {...inlineGallery.galleryProps}
          onSelect={(asset) => {
            if (tiptapEditorRef.current) {
              tiptapEditorRef.current.chain().focus().setImage({ src: asset.url, alt: asset.alt }).run()
            }
            inlineGallery.closeGallery()
            if (editionId) {
              trackMediaUsageAction(asset.id, 'newsletter_edition', editionId, 'content_inline').catch(() => {})
            }
          }}
          locale={locale}
          siteId={siteId}
        />
      )}
    </div>
  )
}
