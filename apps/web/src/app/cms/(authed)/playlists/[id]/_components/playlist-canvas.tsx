'use client'

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Toaster, toast } from 'sonner'
import { NavigationGuard } from '../../../_shared/editor/navigation-guard'
import { applyPending, emptyDelta, hasPending, mergeFailedDelta, type PendingDelta } from '@/lib/playlists/delta-queue'
import {
  useCanvas,
  useDragNode,
  useEdgeDrag,
  useGraphHistory,
  graphReducer,
  initialGraphState,
  computeAutoLayout,
  edgePath,
  getConnectionPoints,
  computeViewNumbers,
  matchesFilter,
  DIMMED_OFFSET_Y,
  NODE_WIDTH,
  NODE_HEIGHT,
  type GraphState,
} from '@/lib/playlists/canvas'
import type {
  PlaylistGraph,
  PlaylistRow,
  PlaylistEdgeRow,
  EdgeType,
  ActionResult,
  FilterState,
  ContentType,
} from '@/lib/playlists/types'
import { PlaylistNode } from './playlist-node'
import { PlaylistEdge, EdgeArrowDefs } from './playlist-edge'
import { PlaylistToolbar } from './playlist-toolbar'
import { PlaylistSidebar } from './playlist-sidebar'
import { PlaylistMinimap } from './playlist-minimap'
import { PlaylistSettings } from './playlist-settings'
import { PlaylistEmptyState } from './playlist-skeleton'
import { EdgeTypeSelector } from './edge-type-selector'
import { PlaylistContextMenu } from './context-menu'
import { FilterBar } from './filter-bar'
import { PrintView } from './print-view'
import { ExportMenu } from './export-menu'
import { ContentPicker } from './content-picker'
import { NotesDrawer } from './notes-drawer'
import type { PickerItem } from '../../actions'
import type { SnapshotRow, SnapshotType, RestoreMode } from '@/lib/playlists/types'
import { checkGraphIntegrity } from '@/lib/playlists/canvas/graph-integrity'
import { useAutoSnapshot } from '@/lib/playlists/canvas/use-auto-snapshot'
import { VersionHistoryPanel } from './version-history-panel'
import { CascadeConfirmDialog } from './cascade-confirm-dialog'
import { RestoreModeDialog } from './restore-mode-dialog'

type SaveState = 'saved' | 'saving' | 'error'

// A server action can throw (database down); the screen treats it like any refused save.
const unavailable = () => ({ ok: false as const, error: 'unavailable' })

const SAVE_DEBOUNCE_MS = 1500
// One wait per automatic retry; after the last one the error stays until the person acts.
const RETRY_DELAYS_MS = [2000, 5000, 15000]

interface PlaylistCanvasProps {
  graph: PlaylistGraph
  siteId: string
  onSaveDelta: (siteId: string, input: unknown) => Promise<ActionResult<void>>
  onRemoveItem: (itemId: string, siteId: string) => Promise<ActionResult<void>>
  onCreateEdge: (siteId: string, input: unknown) => Promise<ActionResult<{ id: string }>>
  onDeleteEdge: (edgeId: string, siteId: string) => Promise<ActionResult<void>>
  onSaveViewport: (
    playlistId: string,
    siteId: string,
    viewport: { zoom: number; x: number; y: number },
  ) => Promise<ActionResult<void>>
  onUpdate: (playlistId: string, siteId: string, input: unknown) => Promise<ActionResult<PlaylistRow>>
  onDelete: (playlistId: string, siteId: string) => Promise<ActionResult<void>>
  onAddItem: (siteId: string, input: unknown) => Promise<ActionResult<{ id: string }>>
  onFetchContent: (siteId: string, playlistId: string) => Promise<ActionResult<PickerItem[]>>
  onSaveNotes: (playlistId: string, siteId: string, notes: Record<string, unknown> | null) => Promise<ActionResult<void>>
  onGetItemEdgeCount: (siteId: string, playlistId: string, itemId: string) => Promise<ActionResult<{ count: number; edges: Array<{ id: string; target_title: string; edge_type: string }> }>>
  onCreateSnapshot: (siteId: string, playlistId: string, type: SnapshotType, label: string) => Promise<ActionResult<{ id: string | null; deduplicated: boolean }>>
  onListSnapshots: (siteId: string, playlistId: string, cursor?: string, limit?: number) => Promise<ActionResult<{ snapshots: SnapshotRow[]; hasMore: boolean }>>
  onRestoreSnapshot: (siteId: string, playlistId: string, snapshotId: string, mode: RestoreMode) => Promise<ActionResult<{ skipped: number }>>
  onRenameSnapshot: (siteId: string, snapshotId: string, label: string) => Promise<ActionResult<void>>
  onDeleteSnapshot: (siteId: string, snapshotId: string) => Promise<ActionResult<void>>
}

export function PlaylistCanvas({
  graph,
  siteId,
  onSaveDelta,
  onRemoveItem,
  onCreateEdge,
  onDeleteEdge,
  onSaveViewport,
  onUpdate,
  onDelete,
  onAddItem,
  onFetchContent,
  onSaveNotes,
  onGetItemEdgeCount,
  onCreateSnapshot,
  onListSnapshots,
  onRestoreSnapshot,
  onRenameSnapshot,
  onDeleteSnapshot,
}: PlaylistCanvasProps) {
  const router = useRouter()
  const [state, dispatch] = useReducer(graphReducer, undefined, initialGraphState)
  // What is on screen when an answer arrives, not when the request left.
  const stateRef = useRef(state)
  stateRef.current = state
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [showSettings, setShowSettings] = useState(false)
  const [showPicker, setShowPicker] = useState(false)
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    itemId: string
  } | null>(null)
  const [edgeSelector, setEdgeSelector] = useState<{
    x: number
    y: number
    sourceId: string
    targetId: string
  } | null>(null)
  const [filter, setFilter] = useState<FilterState>({
    types: new Set(),
    languages: new Set(),
    mode: 'all',
    search: '',
  })
  const [showExportMenu, setShowExportMenu] = useState(false)
  const exportBtnRef = useRef<HTMLButtonElement>(null)
  const [showHistory, setShowHistory] = useState(false)
  const [isPreviewMode, setIsPreviewMode] = useState(false)
  const isPreviewModeRef = useRef(false)
  const [previewSnapshot, setPreviewSnapshot] = useState<SnapshotRow | null>(null)
  const [showRestoreDialog, setShowRestoreDialog] = useState(false)
  const [cascadeConfirm, setCascadeConfirm] = useState<{
    itemId: string
    itemTitle: string
    edgeCount: number
    edges: Array<{ id: string; target_title: string; edge_type: string }>
  } | null>(null)
  const handlePrint = useCallback(() => window.print(), [])

  const viewNumbers = useMemo(
    () => computeViewNumbers(state.items, filter),
    [state.items, filter],
  )

  const typeCounts = useMemo(() => {
    const counts: Record<ContentType, number> = { video: 0, blog_post: 0, newsletter: 0, pipeline: 0 }
    for (const item of state.items) {
      if (item.content_type && !item.is_ghost) counts[item.content_type]++
    }
    return counts
  }, [state.items])

  const filterLabel = useMemo(() => {
    const parts: string[] = []
    if (filter.types.size > 0) parts.push([...filter.types].map(t => t === 'blog_post' ? 'Blog' : t === 'newsletter' ? 'News' : t === 'pipeline' ? 'Pipe' : 'Video').join(', '))
    if (filter.languages.size > 0) parts.push([...filter.languages].map(l => l === 'pt-br' ? 'PT-BR' : 'EN').join(', '))
    return parts.join(' — ')
  }, [filter])

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isSavingRef = useRef(false)
  const retryCountRef = useRef(0)
  // A failure with nothing to send again that the person has to act on.
  const actionFailedRef = useRef(false)
  // Items whose position the server refused because they are not there.
  const refusedItemIdsRef = useRef<string[]>([])
  // An action with no answer: the screen may differ from the server until it is read again.
  const unreadRef = useRef(false)
  const actionsInFlightRef = useRef(0)
  // Removed by the person and not undone.
  const removedItemIdsRef = useRef(new Set<string>())
  const removedEdgeIdsRef = useRef(new Set<string>())
  // Removals the server confirmed: undo cannot bring these back.
  const deletedItemIdsRef = useRef(new Set<string>())
  const deletedEdgeIdsRef = useRef(new Set<string>())
  // Removals undo was already asked to bring back, and the person was told it cannot.
  const warnedRef = useRef(new Set<string>())
  // A second Toaster would show every message twice.
  const [needsToaster, setNeedsToaster] = useState(false)
  useEffect(() => {
    setNeedsToaster(!document.querySelector('section[aria-label^="Notifications"]'))
  }, [])
  const warnIrreversible = useCallback((ids: string[]) => {
    const fresh = ids.filter(id => !warnedRef.current.has(id))
    if (fresh.length === 0) return
    for (const id of fresh) warnedRef.current.add(id)
    toast.warning('This removal was already saved and can\'t be undone. Add it again.', { id: 'removal-saved' })
  }, [])
  // What undo and redo may delete again; anything else on screen arrived later and stays.
  const ownItemIdsRef = useRef(new Set<string>())
  const ownEdgeIdsRef = useRef(new Set<string>())
  const pendingDeltaRef = useRef<PendingDelta>(emptyDelta())
  const inFlightDeltaRef = useRef<PendingDelta | null>(null)
  // Grows on every restore: answers to older requests no longer describe this playlist.
  const epochRef = useRef(0)

  // Every read from the server is shown with what it does not have yet.
  const loadServerGraph = useCallback((server: Pick<PlaylistGraph, 'items' | 'edges'>) => {
    const upserts = [inFlightDeltaRef.current?.itemsUpserted, pendingDeltaRef.current.itemsUpserted]
    dispatch({
      type: 'LOAD',
      ...applyPending(server, removedItemIdsRef.current, removedEdgeIdsRef.current, upserts.filter(u => u !== undefined)),
    })
  }, [])

  // Initialize state from server data
  useEffect(() => {
    loadServerGraph(graph)
  }, [graph, loadServerGraph])

  // Canvas hooks
  const {
    camera,
    setCamera,
    containerRef,
    handleWheel,
    handlePanStart,
    handlePanMove,
    handlePanEnd,
    zoomToFit,
    zoomBy,
    isPanning,
  } = useCanvas({
    initialCamera: graph.playlist.viewport_state
      ? {
          x: graph.playlist.viewport_state.x,
          y: graph.playlist.viewport_state.y,
          zoom: graph.playlist.viewport_state.zoom,
        }
      : undefined,
  })

  const { pushSnapshot, undo, redo, canUndo, canRedo, clear: clearHistory } = useGraphHistory<GraphState>()

  useAutoSnapshot({
    playlistId: graph.playlist.id,
    siteId,
    items: state.items,
    edges: state.edges,
    saveState,
    enabled: !isPreviewMode,
    onCreateSnapshot,
  })

  // ── Auto-save ────────────────────────────────────────────────────────

  const flushDeltaRef = useRef<() => Promise<void>>(async () => {})

  const mountedRef = useRef(true)

  const armSave = useCallback((ms: number) => {
    if (!mountedRef.current) return
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null
      void flushDeltaRef.current()
    }, ms)
  }, [])

  // "saved" only with an empty queue, nothing in flight and no open failure.
  const settle = useCallback(() => {
    // A refusal about an item whose removal the server confirmed leaves nothing to redo.
    const refused = refusedItemIdsRef.current.some(id => !deletedItemIdsRef.current.has(id))
    if (actionFailedRef.current || refused || unreadRef.current) setSaveState('error')
    else if (isSavingRef.current || actionsInFlightRef.current > 0) setSaveState('saving')
    else if (hasPending(pendingDeltaRef.current)) setSaveState(saveTimerRef.current && retryCountRef.current === 0 ? 'saving' : 'error')
    else setSaveState('saved')
  }, [])

  // A new graph from the server: what an unanswered action did is on screen now.
  useEffect(() => {
    // A refused position of an item the server no longer has leaves nothing to redo either.
    const ids = new Set(graph.items.map(i => i.id))
    const left = refusedItemIdsRef.current.filter(id => ids.has(id))
    const dropped = left.length !== refusedItemIdsRef.current.length
    refusedItemIdsRef.current = left
    if (!unreadRef.current && !dropped) return
    unreadRef.current = false
    settle()
  }, [graph, settle])

  const readServer = useCallback(() => {
    unreadRef.current = true
    if (navigator.onLine) router.refresh()
  }, [router])

  useEffect(() => {
    const retry = () => { if (unreadRef.current) router.refresh() }
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [router])

  // The server removed these. An undo made meanwhile no longer holds.
  const confirmRemovals = useCallback((itemIds: string[], edgeIds: string[]) => {
    const undone: string[] = []
    for (const id of itemIds) {
      deletedItemIdsRef.current.add(id)
      if (removedItemIdsRef.current.has(id)) continue
      undone.push(id)
      removedItemIdsRef.current.add(id)
      pendingDeltaRef.current.itemsUpserted.delete(id)
      dispatch({ type: 'REMOVE_ITEM', itemId: id })
    }
    for (const id of edgeIds) {
      deletedEdgeIdsRef.current.add(id)
      if (removedEdgeIdsRef.current.has(id)) continue
      undone.push(id)
      removedEdgeIdsRef.current.add(id)
      dispatch({ type: 'REMOVE_EDGE', edgeId: id })
    }
    warnIrreversible(undone)
  }, [warnIrreversible])

  // An undone removal with no answer may still have happened: ask the server what exists.
  const refreshIfUndone = useCallback((itemIds: string[], edgeIds: string[]) => {
    if (itemIds.some(id => !removedItemIdsRef.current.has(id)) || edgeIds.some(id => !removedEdgeIdsRef.current.has(id))) {
      router.refresh()
    }
  }, [router])

  const flushPromiseRef = useRef<Promise<void>>(Promise.resolve())

  const sendDelta = useCallback(async () => {
    if (isPreviewModeRef.current) return
    if (isSavingRef.current) return
    const delta = pendingDeltaRef.current
    if (!hasPending(delta)) {
      settle()
      return
    }

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
    isSavingRef.current = true
    setSaveState('saving')
    pendingDeltaRef.current = emptyDelta()
    inFlightDeltaRef.current = delta
    const epoch = epochRef.current

    const payload = {
      playlistId: graph.playlist.id,
      itemsUpserted: Array.from(delta.itemsUpserted.values()),
      itemsRemoved: Array.from(delta.itemsRemoved),
      edgesCreated: delta.edgesCreated,
      edgesRemoved: Array.from(delta.edgesRemoved),
    }
    // What queued behind this request. Off screen no timer will run again, so it goes now.
    const sendWaiting = () => {
      if (!hasPending(pendingDeltaRef.current)) return
      if (!mountedRef.current) void flushDeltaRef.current()
      else if (!saveTimerRef.current) armSave(SAVE_DEBOUNCE_MS)
    }
    const result = await onSaveDelta(siteId, payload).catch(unavailable)
    isSavingRef.current = false
    inFlightDeltaRef.current = null
    if (epoch !== epochRef.current) {
      router.refresh()
      sendWaiting()
      settle()
      return
    }

    // "not_found": the server stored every part that still exists; sending again cannot help.
    const refused = !result.ok && result.error === 'not_found'
    if (refused) {
      refusedItemIdsRef.current = payload.itemsUpserted.map(i => i.id)
      router.refresh()
    }

    if (!result.ok && !refused) {
      // The write may or may not have happened; updates and deletes are safe to repeat.
      pendingDeltaRef.current = mergeFailedDelta(delta, pendingDeltaRef.current, removedItemIdsRef.current, removedEdgeIdsRef.current)
      refreshIfUndone(payload.itemsRemoved, payload.edgesRemoved)
      const delay = RETRY_DELAYS_MS[retryCountRef.current]
      if (delay !== undefined && hasPending(pendingDeltaRef.current)) {
        retryCountRef.current++
        armSave(delay)
      }
    } else {
      confirmRemovals(payload.itemsRemoved, payload.edgesRemoved)
      retryCountRef.current = 0
      sendWaiting()
    }
    settle()
  }, [graph.playlist.id, onSaveDelta, siteId, armSave, settle, confirmRemovals, refreshIfUndone, router])
  const flushDelta = useCallback((): Promise<void> => {
    if (isSavingRef.current) return flushPromiseRef.current
    flushPromiseRef.current = sendDelta()
    return flushPromiseRef.current
  }, [sendDelta])
  flushDeltaRef.current = flushDelta

  const scheduleSave = useCallback(() => {
    retryCountRef.current = 0
    actionFailedRef.current = false
    refusedItemIdsRef.current = []
    const integrity = checkGraphIntegrity(state.items, state.edges)
    if (!integrity.valid) {
      actionFailedRef.current = true
      setSaveState('error')
      return
    }
    armSave(SAVE_DEBOUNCE_MS)
    setSaveState('saving')
  }, [armSave, state.items, state.edges])

  // Runs one direct action of the person, keeping "saved" off while it is in flight.
  const runAction = useCallback(async <T,>(action: () => Promise<T>): Promise<T> => {
    actionFailedRef.current = false
    refusedItemIdsRef.current = []
    actionsInFlightRef.current++
    setSaveState('saving')
    try {
      return await action()
    } finally {
      actionsInFlightRef.current--
    }
  }, [])

  // A removal already applied on screen that the server did not confirm goes to the queue,
  // unless it was undone in the meantime.
  const queueRemovals = useCallback((itemIds: string[], edgeIds: string[]) => {
    const items = itemIds.filter(id => removedItemIdsRef.current.has(id))
    const edges = edgeIds.filter(id => removedEdgeIdsRef.current.has(id))
    refreshIfUndone(itemIds, edgeIds)
    if (items.length === 0 && edges.length === 0) return
    for (const id of items) pendingDeltaRef.current.itemsRemoved.add(id)
    for (const id of edges) pendingDeltaRef.current.edgesRemoved.add(id)
    retryCountRef.current = 1
    armSave(RETRY_DELAYS_MS[0]!)
  }, [armSave, refreshIfUndone])

  const markItemRemoved = useCallback((itemId: string) => {
    removedItemIdsRef.current.add(itemId)
    ownItemIdsRef.current.add(itemId)
    pendingDeltaRef.current.itemsUpserted.delete(itemId)
  }, [])

  // ── Node drag ────────────────────────────────────────────────────────

  const handleMoveEnd = useCallback(
    (moves: Array<{ itemId: string; x: number; y: number }>) => {
      pushSnapshot(state)
      dispatch({ type: 'MOVE_ITEMS', moves })
      for (const move of moves) {
        const item = state.items.find(i => i.id === move.itemId)
        if (item) {
          pendingDeltaRef.current.itemsUpserted.set(item.id, {
            id: item.id,
            position_x: move.x,
            position_y: move.y,
            sort_order: item.sort_order,
          })
        }
      }
      scheduleSave()
    },
    [pushSnapshot, state, scheduleSave],
  )

  const dragNode = useDragNode({
    camera,
    containerRef,
    selectedItemIds: state.selectedItemIds,
    onMoveEnd: handleMoveEnd,
  })

  // ── Edge creation ────────────────────────────────────────────────────

  const handleEdgeCreated = useCallback(
    (sourceId: string, targetId: string) => {
      const el = containerRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      setEdgeSelector({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        sourceId,
        targetId,
      })
    },
    [containerRef],
  )

  const edgeDrag = useEdgeDrag({
    camera,
    containerRef,
    onEdgeCreated: handleEdgeCreated,
  })

  const handleEdgeTypeSelected = useCallback(
    async (edgeType: EdgeType) => {
      if (!edgeSelector) return
      const { sourceId, targetId } = edgeSelector
      setEdgeSelector(null)

      const result = await runAction(() => onCreateEdge(siteId, {
        playlistId: graph.playlist.id,
        sourceItemId: sourceId,
        targetItemId: targetId,
        edgeType,
      }).catch(unavailable))

      // The edge is already there (an earlier answer was lost): show what the server has.
      if (!result.ok && result.error === 'edge_already_exists') {
        router.refresh()
        settle()
      } else if (!result.ok) {
        toast.error("Couldn't connect these items. Try again.", { id: 'connect-failed' })
        // Only these say the edge was not stored; after any other answer it may have been.
        if (['forbidden', 'cycle_detected', 'not_found'].includes(result.error)) router.refresh()
        else readServer()
        settle()
      } else {
        settle()
        const newEdge: PlaylistEdgeRow = {
          id: result.data.id,
          playlist_id: graph.playlist.id,
          source_item_id: sourceId,
          target_item_id: targetId,
          edge_type: edgeType,
          label: null,
          created_at: new Date().toISOString(),
        }
        ownEdgeIdsRef.current.add(newEdge.id)
        // An end removed meanwhile, or the edge already read from the server: nothing to add.
        const shown = stateRef.current
        const has = (id: string) => shown.items.some(i => i.id === id)
        if (!has(sourceId) || !has(targetId) || shown.edges.some(e => e.id === newEdge.id)) return
        pushSnapshot(shown)
        dispatch({ type: 'ADD_EDGE', edge: newEdge })
      }
    },
    [edgeSelector, onCreateEdge, siteId, graph.playlist.id, pushSnapshot, state, runAction, settle, readServer, router],
  )

  // ── Selection ────────────────────────────────────────────────────────

  const handleNodeClick = useCallback(
    (e: Pick<React.MouseEvent, 'shiftKey'>, itemId: string) => {
      if (e.shiftKey) {
        const newIds = new Set(state.selectedItemIds)
        if (newIds.has(itemId)) newIds.delete(itemId)
        else newIds.add(itemId)
        dispatch({ type: 'SET_SELECTION', itemIds: Array.from(newIds), edgeIds: [] })
      } else {
        dispatch({ type: 'SET_SELECTION', itemIds: [itemId], edgeIds: [] })
      }
    },
    [state.selectedItemIds],
  )

  const handleEdgeSelect = useCallback((edgeId: string) => {
    dispatch({ type: 'SET_SELECTION', itemIds: [], edgeIds: [edgeId] })
  }, [])

  const handleCanvasClick = useCallback(() => {
    dispatch({ type: 'CLEAR_SELECTION' })
    setContextMenu(null)
  }, [])

  // ── Context menu ─────────────────────────────────────────────────────

  const handleContextMenu = useCallback((e: React.MouseEvent, itemId: string) => {
    setContextMenu({ x: e.clientX, y: e.clientY, itemId })
  }, [])

  const handleRemoveItem = useCallback(
    async (itemId: string) => {
      if (isPreviewMode) return

      const item = state.items.find(i => i.id === itemId)
      if (!item) return

      const result = await runAction(() => onGetItemEdgeCount(siteId, graph.playlist.id, itemId).catch(unavailable))
      // Only a read failed: nothing changed here or there.
      if (!result.ok) {
        toast.error("Couldn't remove this item. Try again.", { id: 'remove-failed' })
        settle()
        return
      }

      if (result.data.count > 0) {
        settle()
        setCascadeConfirm({
          itemId,
          itemTitle: item.title,
          edgeCount: result.data.count,
          edges: result.data.edges,
        })
        return
      }

      pushSnapshot(stateRef.current)
      dispatch({ type: 'REMOVE_ITEM', itemId })
      markItemRemoved(itemId)
      const deleteResult = await runAction(() => onRemoveItem(itemId, siteId).catch(unavailable))
      if (deleteResult.ok) confirmRemovals([itemId], [])
      else queueRemovals([itemId], [])
      settle()
    },
    [isPreviewMode, state, siteId, graph.playlist.id, onGetItemEdgeCount, onRemoveItem, pushSnapshot, runAction, settle, markItemRemoved, queueRemovals, confirmRemovals],
  )

  const confirmCascadeRemove = useCallback(async () => {
    if (!cascadeConfirm) return
    const { itemId } = cascadeConfirm
    pushSnapshot(state)
    dispatch({ type: 'REMOVE_ITEM', itemId })
    markItemRemoved(itemId)
    const result = await runAction(() => onRemoveItem(itemId, siteId).catch(unavailable))
    if (result.ok) confirmRemovals([itemId], [])
    else queueRemovals([itemId], [])
    settle()
    setCascadeConfirm(null)
  }, [cascadeConfirm, state, pushSnapshot, onRemoveItem, siteId, runAction, settle, markItemRemoved, queueRemovals, confirmRemovals])

  const handleBatchRemoveItems = useCallback(
    async (itemIds: string[]) => {
      if (isPreviewMode) return
      pushSnapshot(state)
      for (const itemId of itemIds) {
        dispatch({ type: 'REMOVE_ITEM', itemId })
        markItemRemoved(itemId)
      }
      const results = await runAction(() => Promise.all(
        itemIds.map(itemId => onRemoveItem(itemId, siteId).catch(unavailable)),
      ))
      confirmRemovals(itemIds.filter((_, i) => results[i]!.ok), [])
      queueRemovals(itemIds.filter((_, i) => !results[i]!.ok), [])
      settle()
    },
    [isPreviewMode, pushSnapshot, state, onRemoveItem, siteId, runAction, settle, markItemRemoved, queueRemovals, confirmRemovals],
  )

  const handleOpenContent = useCallback((itemId: string) => {
    const item = state.items.find(i => i.id === itemId)
    if (!item) return
    if (item.blog_post_id) router.push(`/cms/blog/${item.blog_post_id}/edit`)
    else if (item.pipeline_id) router.push(`/cms/pipeline/items/${item.pipeline_id}`)
    else if (item.newsletter_edition_id) router.push(`/cms/newsletters/${item.newsletter_edition_id}/edit`)
  }, [state.items, router])

  const handleDeleteSelectedEdges = useCallback(async () => {
    if (state.selectedEdgeIds.size === 0) return
    pushSnapshot(state)
    const edgeIds = Array.from(state.selectedEdgeIds)
    for (const edgeId of edgeIds) {
      dispatch({ type: 'REMOVE_EDGE', edgeId })
      removedEdgeIdsRef.current.add(edgeId)
      ownEdgeIdsRef.current.add(edgeId)
    }
    const results = await runAction(() => Promise.all(
      edgeIds.map(edgeId => onDeleteEdge(edgeId, siteId).catch(unavailable)),
    ))
    confirmRemovals([], edgeIds.filter((_, i) => results[i]!.ok))
    queueRemovals([], edgeIds.filter((_, i) => !results[i]!.ok))
    settle()
  }, [state, pushSnapshot, onDeleteEdge, siteId, runAction, settle, queueRemovals, confirmRemovals])

  // ── Toolbar actions ──────────────────────────────────────────────────

  // Shows an earlier or later state and queues what the server needs to match it.
  const applyHistory = useCallback((target: GraphState) => {
    const pending = pendingDeltaRef.current
    const shownNow = new Map(state.items.map(i => [i.id, i]))
    const targetItemIds = new Set(target.items.map(i => i.id))
    const items = target.items.filter(i => !deletedItemIdsRef.current.has(i.id))
    for (const item of items) {
      removedItemIdsRef.current.delete(item.id)
      pending.itemsRemoved.delete(item.id)
      const now = shownNow.get(item.id)
      if (!now || now.position_x !== item.position_x || now.position_y !== item.position_y || now.sort_order !== item.sort_order) {
        pending.itemsUpserted.set(item.id, {
          id: item.id,
          position_x: item.position_x,
          position_y: item.position_y,
          sort_order: item.sort_order,
        })
      }
    }
    for (const item of state.items) {
      if (targetItemIds.has(item.id)) continue
      if (!ownItemIdsRef.current.has(item.id)) items.push(item)
      else {
        markItemRemoved(item.id)
        pending.itemsRemoved.add(item.id)
      }
    }

    const shown = new Set(items.map(i => i.id))
    const targetEdgeIds = new Set(target.edges.map(e => e.id))
    const edges = target.edges.filter(
      e => !deletedEdgeIdsRef.current.has(e.id) && shown.has(e.source_item_id) && shown.has(e.target_item_id),
    )
    for (const edge of edges) {
      removedEdgeIdsRef.current.delete(edge.id)
      pending.edgesRemoved.delete(edge.id)
    }
    for (const edge of state.edges) {
      if (targetEdgeIds.has(edge.id)) continue
      if (!ownEdgeIdsRef.current.has(edge.id)) edges.push(edge)
      else {
        removedEdgeIdsRef.current.add(edge.id)
        pending.edgesRemoved.add(edge.id)
      }
    }

    warnIrreversible([
      ...target.items.filter(i => deletedItemIdsRef.current.has(i.id)),
      ...target.edges.filter(e => deletedEdgeIdsRef.current.has(e.id)),
    ].map(x => x.id))
    dispatch({ type: 'LOAD', items, edges })
    // Something coming back may no longer exist there (a removal sent and never answered): ask.
    const shownEdgeIds = new Set(state.edges.map(e => e.id))
    if (items.some(i => !shownNow.has(i.id)) || edges.some(e => !shownEdgeIds.has(e.id))) {
      if (navigator.onLine) router.refresh()
    }
    retryCountRef.current = 0
    if (hasPending(pending)) armSave(SAVE_DEBOUNCE_MS)
    settle()
  }, [state, armSave, settle, markItemRemoved, warnIrreversible, router])

  const handleUndo = useCallback(() => {
    if (isPreviewModeRef.current) return
    const prev = undo(state)
    if (prev) applyHistory(prev)
  }, [undo, state, applyHistory])

  const handleRedo = useCallback(() => {
    if (isPreviewModeRef.current) return
    const next = redo(state)
    if (next) applyHistory(next)
  }, [redo, state, applyHistory])

  const handleAutoLayout = useCallback(() => {
    pushSnapshot(state)
    const positions = computeAutoLayout(state.items, state.edges)
    dispatch({ type: 'SET_POSITIONS', positions })
    for (const pos of positions) {
      const item = state.items.find(i => i.id === pos.itemId)
      if (item) {
        pendingDeltaRef.current.itemsUpserted.set(item.id, {
          id: item.id,
          position_x: pos.x,
          position_y: pos.y,
          sort_order: item.sort_order,
        })
      }
    }
    scheduleSave()
  }, [pushSnapshot, state, scheduleSave])

  const handleZoomToFit = useCallback(() => {
    zoomToFit(state.items)
  }, [zoomToFit, state.items])

  const handleZoomIn = useCallback(() => zoomBy(1.25), [zoomBy])
  const handleZoomOut = useCallback(() => zoomBy(0.8), [zoomBy])

  const handleExport = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    const items = state.items
    if (items.length === 0) return

    const pad = 60
    const nodeW = NODE_WIDTH
    const nodeH = NODE_HEIGHT
    const stripeW = 26
    const minX = Math.min(...items.map(i => i.position_x)) - pad
    const minY = Math.min(...items.map(i => i.position_y)) - pad
    const maxX = Math.max(...items.map(i => i.position_x)) + nodeW + pad
    const maxY = Math.max(...items.map(i => i.position_y)) + nodeH + pad
    const w = maxX - minX
    const h = maxY - minY

    const typeColors: Record<string, string> = {
      blog_post: '#6366f1',
      newsletter: '#22c55e',
      pipeline: '#a855f7',
      video: '#ef4444',
    }
    const typeBadges: Record<string, string> = {
      blog_post: 'BLOG',
      newsletter: 'NEWS',
      pipeline: 'PIPE',
      video: 'VIDEO',
    }

    const offscreen = document.createElement('canvas')
    const MAX_DIM = 16_384
    const MAX_PIXELS = 268_435_456
    const scale = Math.min(2, MAX_DIM / w, MAX_DIM / h, Math.sqrt(MAX_PIXELS / (w * h)))
    offscreen.width = Math.round(w * scale)
    offscreen.height = Math.round(h * scale)
    const ctx = offscreen.getContext('2d')
    if (!ctx) return
    ctx.scale(scale, scale)
    ctx.fillStyle = '#0a0a12'
    ctx.fillRect(0, 0, w, h)

    for (const item of items) {
      const x = item.position_x - minX
      const y = item.position_y - minY
      const color = item.content_type ? typeColors[item.content_type] ?? '#6b7280' : '#6b7280'
      const vn = viewNumbers.get(item.id)

      ctx.fillStyle = color + '10'
      ctx.strokeStyle = color + '60'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.roundRect(x, y, nodeW, nodeH, 10)
      ctx.fill()
      ctx.stroke()

      ctx.save()
      ctx.beginPath()
      ctx.roundRect(x, y, stripeW, nodeH, [10, 0, 0, 10])
      ctx.clip()
      ctx.fillStyle = color
      ctx.fillRect(x, y, stripeW, nodeH)
      ctx.restore()

      if (vn != null) {
        ctx.fillStyle = '#fff'
        ctx.font = 'bold 11px system-ui, -apple-system, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(String(vn), x + stripeW / 2, y + nodeH / 2 + 4)
        ctx.textAlign = 'left'
      }

      const badge = item.content_type ? typeBadges[item.content_type] ?? '' : ''
      if (badge) {
        ctx.fillStyle = color
        ctx.font = 'bold 8px system-ui, -apple-system, sans-serif'
        const tw = ctx.measureText(badge).width
        ctx.beginPath()
        ctx.roundRect(x + stripeW + 8, y + 8, tw + 8, 14, 3)
        ctx.fill()
        ctx.fillStyle = '#fff'
        ctx.fillText(badge, x + stripeW + 12, y + 18)
      }

      ctx.fillStyle = '#fff'
      ctx.font = '600 12px system-ui, -apple-system, sans-serif'
      const maxTitleW = nodeW - stripeW - 20
      const title = item.title.length > 28 ? item.title.slice(0, 27) + '…' : item.title
      ctx.fillText(title, x + stripeW + 8, y + 38, maxTitleW)

      ctx.fillStyle = '#ffffff66'
      ctx.font = '10px system-ui, -apple-system, sans-serif'
      ctx.fillText(item.status ?? '', x + stripeW + 8, y + 54)
    }

    const edgeColors: Record<string, string> = {
      sequence: '#818cf8',
      related: '#a855f7',
      prerequisite: '#fbbf24',
      continuation: '#34d399',
    }
    for (const edge of state.edges) {
      const src = items.find(i => i.id === edge.source_item_id)
      const tgt = items.find(i => i.id === edge.target_item_id)
      if (!src || !tgt) continue

      const { sourcePoint, targetPoint } = getConnectionPoints(src, tgt)
      const sx = sourcePoint.x - minX
      const sy = sourcePoint.y - minY
      const tx = targetPoint.x - minX
      const ty = targetPoint.y - minY

      ctx.strokeStyle = edgeColors[edge.edge_type] ?? '#6b7280'
      ctx.lineWidth = 1.5
      const dx = targetPoint.x - sourcePoint.x
      const dy = targetPoint.y - sourcePoint.y
      ctx.beginPath()
      if (Math.abs(dx) >= Math.abs(dy)) {
        const ecp = Math.max(Math.abs(tx - sx) * 0.45, 60)
        const d = tx >= sx ? 1 : -1
        ctx.moveTo(sx, sy)
        ctx.bezierCurveTo(sx + ecp * d, sy, tx - ecp * d, ty, tx, ty)
      } else {
        const ecp = Math.max(Math.abs(ty - sy) * 0.45, 60)
        const d = ty >= sy ? 1 : -1
        ctx.moveTo(sx, sy)
        ctx.bezierCurveTo(sx, sy + ecp * d, tx, ty - ecp * d, tx, ty)
      }
      ctx.stroke()
    }

    offscreen.toBlob(blob => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `playlist-${graph.playlist.slug}.png`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1_000)
    }, 'image/png')
  }, [containerRef, state.items, state.edges, graph.playlist.slug, viewNumbers])

  const handleMinimapNavigate = useCallback(
    (x: number, y: number) => {
      const el = containerRef.current
      if (!el) return
      const { width, height } = el.getBoundingClientRect()
      setCamera(prev => ({
        ...prev,
        x: -x * prev.zoom + width / 2,
        y: -y * prev.zoom + height / 2,
      }))
    },
    [containerRef, setCamera],
  )

  // ── Preview / Restore ──────────────────────────────────────────────

  const handlePreview = useCallback((snapshot: SnapshotRow) => {
    setPreviewSnapshot(snapshot)
    setIsPreviewMode(true)
    isPreviewModeRef.current = true
    const currentItemMap = new Map(graph.items.map(i => [i.id, i]))
    dispatch({
      type: 'LOAD',
      items: snapshot.graph_data.items.map(i => {
        const current = currentItemMap.get(i.id)
        return {
          ...i,
          playlist_id: graph.playlist.id,
          created_at: current?.created_at ?? '',
          content_type: current?.content_type ?? null,
          title: current?.title ?? `[removido] ${i.id.slice(0, 8)}`,
          status: current?.status ?? null,
          category: current?.category ?? null,
          metadata: current?.metadata ?? null,
          is_ghost: current ? current.is_ghost : true,
          other_playlist_count: current?.other_playlist_count ?? 0,
          language: current?.language ?? null,
          tags: current?.tags ?? [],
          hook: current?.hook ?? null,
          synopsis: current?.synopsis ?? null,
        }
      }),
      edges: snapshot.graph_data.edges.map(e => ({
        ...e,
        playlist_id: graph.playlist.id,
        created_at: '',
      })) as PlaylistEdgeRow[],
    })
  }, [graph.playlist.id, graph.items])

  const handleExitPreview = useCallback(() => {
    setIsPreviewMode(false)
    isPreviewModeRef.current = false
    setPreviewSnapshot(null)
    setShowRestoreDialog(false)
    loadServerGraph(graph)
    // The graph in hand is from the last read: what was saved since is only on the server.
    if (navigator.onLine) router.refresh()
    if (hasPending(pendingDeltaRef.current)) armSave(SAVE_DEBOUNCE_MS)
  }, [graph, loadServerGraph, armSave, router])

  const handleRestore = useCallback(async (mode: RestoreMode) => {
    if (!previewSnapshot) return
    const result = await onRestoreSnapshot(siteId, graph.playlist.id, previewSnapshot.id, mode).catch(unavailable)
    if (!result.ok && result.error === 'unavailable') {
      // It may have happened: confirmed removals may be back, and earlier states no longer hold.
      for (const id of deletedItemIdsRef.current) removedItemIdsRef.current.delete(id)
      for (const id of deletedEdgeIdsRef.current) removedEdgeIdsRef.current.delete(id)
      for (const ref of [deletedItemIdsRef, deletedEdgeIdsRef, warnedRef]) ref.current.clear()
      clearHistory()
      toast.error('No answer from the server. Check the canvas to see whether the version was restored.')
      handleExitPreview()
    } else if (!result.ok) {
      toast.error("Couldn't restore this version. Nothing was changed.")
    } else {
      // The restored version replaces whatever was still waiting to be sent.
      epochRef.current++
      pendingDeltaRef.current = emptyDelta()
      inFlightDeltaRef.current = null
      for (const ref of [removedItemIdsRef, removedEdgeIdsRef, deletedItemIdsRef, deletedEdgeIdsRef, ownItemIdsRef, ownEdgeIdsRef, warnedRef]) {
        ref.current.clear()
      }
      // Earlier states describe the playlist before the restore.
      clearHistory()
      retryCountRef.current = 0
      actionFailedRef.current = false
      refusedItemIdsRef.current = []
      unreadRef.current = false
      settle()
      isPreviewModeRef.current = false
      setIsPreviewMode(false)
      setPreviewSnapshot(null)
      setShowRestoreDialog(false)
      router.refresh()
      const skipped = result.data?.skipped ?? 0
      if (skipped > 0) toast.warning(`${skipped} item(s) or connection(s) could not be restored because what they depend on is gone.`)
    }
  }, [previewSnapshot, siteId, graph.playlist.id, onRestoreSnapshot, router, settle, clearHistory, handleExitPreview])

  // ── Reorder ──────────────────────────────────────────────────────────

  const handleSidebarReorder = useCallback((itemIds: string[]) => {
    if (isPreviewModeRef.current) return
    pushSnapshot(state)
    dispatch({ type: 'REORDER_ITEMS', itemIds })
    const orderMap = new Map(itemIds.map((id, i) => [id, (i + 1) * 1000]))
    for (const item of state.items) {
      const newOrder = orderMap.get(item.id)
      if (newOrder !== undefined) {
        pendingDeltaRef.current.itemsUpserted.set(item.id, {
          id: item.id,
          position_x: item.position_x,
          position_y: item.position_y,
          sort_order: newOrder,
        })
      }
    }
    scheduleSave()
  }, [pushSnapshot, state, scheduleSave])

  // ── Keyboard shortcuts ───────────────────────────────────────────────

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement).tagName
      const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' ||
        (e.target as HTMLElement).isContentEditable ||
        (e.target as HTMLElement).closest('[contenteditable]') !== null
      if (isEditable && !e.metaKey && !e.ctrlKey) return

      if (e.key === 'z' && (e.metaKey || e.ctrlKey) && !e.shiftKey) {
        e.preventDefault()
        handleUndo()
      } else if (e.key === 'z' && (e.metaKey || e.ctrlKey) && e.shiftKey) {
        e.preventDefault()
        handleRedo()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !e.metaKey) {
        if (state.selectedItemIds.size === 1) {
          handleRemoveItem(state.selectedItemIds.values().next().value as string)
        } else if (state.selectedItemIds.size > 1) {
          handleBatchRemoveItems(Array.from(state.selectedItemIds))
        }
        if (state.selectedEdgeIds.size > 0) {
          handleDeleteSelectedEdges()
        }
      } else if (e.key === 'Escape') {
        if (isPreviewMode) {
          handleExitPreview()
        } else {
          dispatch({ type: 'CLEAR_SELECTION' })
          setContextMenu(null)
          setEdgeSelector(null)
        }
      } else if (e.key === 'a' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        dispatch({
          type: 'SET_SELECTION',
          itemIds: state.items.map(i => i.id),
          edgeIds: [],
        })
      } else if (e.key === '0' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        handleZoomToFit()
      } else if ((e.key === '=' || e.key === '+') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        handleZoomIn()
      } else if (e.key === '-' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        handleZoomOut()
      }

      // Manual checkpoint
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault()
        if (!isPreviewMode) {
          retryCountRef.current = 0
          flushDelta()
          const now = new Date()
          const label = `Checkpoint ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`
          onCreateSnapshot(siteId, graph.playlist.id, 'manual', label)
        }
      }

      // Toggle history panel
      if ((e.metaKey || e.ctrlKey) && e.key === 'h') {
        e.preventDefault()
        setShowHistory(prev => !prev)
        setShowSettings(false)
      }

      // Print shortcut
      if ((e.metaKey || e.ctrlKey) && e.key === 'p') {
        e.preventDefault()
        handlePrint()
      }

      // Cmd+Enter = open editor
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && state.selectedItemIds.size === 1) {
        e.preventDefault()
        const selectedId = state.selectedItemIds.values().next().value
        if (selectedId) handleOpenContent(selectedId)
      }

      // Single-node shortcuts (only when one node selected and no input focused)
      const target = e.target as HTMLElement
      const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable
      if (!isInput && state.selectedItemIds.size === 1) {
        const selectedId = state.selectedItemIds.values().next().value as string
        if (e.key === 'e' || e.key === 'E') {
          const nodeEl = document.querySelector(`[data-node-id="${selectedId}"]`)
          if (nodeEl) {
            const handles = nodeEl.querySelectorAll('[data-handle-id]')
            const rightHandle = handles[3]
            if (rightHandle) {
              const rect = rightHandle.getBoundingClientRect()
              rightHandle.dispatchEvent(new PointerEvent('pointerdown', {
                clientX: rect.left + rect.width / 2,
                clientY: rect.top + rect.height / 2,
                bubbles: true,
              }))
            }
          }
        } else if (e.key === 'm' || e.key === 'M') {
          const input = window.prompt('Move to position #:', '')
          if (!input) return
          const pos = parseInt(input, 10)
          if (isNaN(pos) || pos < 1) return
          const sorted = [...state.items].sort((a, b) => a.sort_order - b.sort_order)
          const targetIdx = Math.min(pos - 1, sorted.length - 1)
          const newOrder = sorted.map(i => i.id)
          const currentIdx = newOrder.indexOf(selectedId)
          if (currentIdx === -1) return
          newOrder.splice(currentIdx, 1)
          newOrder.splice(targetIdx, 0, selectedId)
          handleSidebarReorder(newOrder)
        } else if (e.key === 'n' || e.key === 'N') {
          const item = state.items.find(i => i.id === selectedId)
          if (item) navigator.clipboard.writeText(`${item.title} (${item.other_playlist_count} other playlists)`)
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    handleUndo,
    handleRedo,
    handleRemoveItem,
    handleBatchRemoveItems,
    handleDeleteSelectedEdges,
    handleZoomToFit,
    handleZoomIn,
    handleZoomOut,
    handleOpenContent,
    handlePrint,
    handleSidebarReorder,
    state.selectedItemIds,
    state.selectedEdgeIds,
    state.items,
    isPreviewMode,
    handleExitPreview,
    flushDelta,
    onCreateSnapshot,
    siteId,
    graph.playlist.id,
  ])

  // ── Viewport persistence (debounced) ─────────────────────────────────

  const viewportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cameraRef = useRef(camera)
  cameraRef.current = camera

  // The camera position is secondary: a save that fails is dropped without a word.
  const saveViewport = useCallback((viewport: Parameters<typeof onSaveViewport>[2]) => {
    void onSaveViewport(graph.playlist.id, siteId, viewport).catch(() => {})
  }, [graph.playlist.id, siteId, onSaveViewport])

  useEffect(() => {
    if (viewportTimerRef.current) clearTimeout(viewportTimerRef.current)
    viewportTimerRef.current = setTimeout(() => {
      saveViewport(camera)
    }, 2000)
    return () => {
      if (viewportTimerRef.current) clearTimeout(viewportTimerRef.current)
    }
  }, [camera, saveViewport])

  useEffect(() => {
    function handleBeforeUnload() {
      saveViewport(cameraRef.current)
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [saveViewport])

  // ── Flush on unmount ─────────────────────────────────────────────────

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current)
        flushDelta()
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Sidebar handlers ─────────────────────────────────────────────────

  const handleSidebarSelectItem = useCallback((itemId: string) => {
    dispatch({ type: 'SET_SELECTION', itemIds: [itemId], edgeIds: [] })
  }, [])

  const handleSidebarWheel = useCallback((deltaY: number) => {
    zoomBy(deltaY > 0 ? 0.95 : 1.05)
  }, [zoomBy])

  // ── Leaving with a change that is not stored ─────────────────────────

  const hasUnsavedChanges =
    saveState !== 'saved' &&
    (isSavingRef.current || actionsInFlightRef.current > 0 || hasPending(pendingDeltaRef.current))

  const hasUnstoredDelta = useCallback(
    () => isSavingRef.current || hasPending(pendingDeltaRef.current),
    [],
  )

  const saveBeforeLeaving = useCallback(async () => {
    retryCountRef.current = 0
    await flushPromiseRef.current
    await flushDelta()
    return { ok: !isSavingRef.current && !hasPending(pendingDeltaRef.current) }
  }, [flushDelta])

  const discardChanges = useCallback(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = null
    pendingDeltaRef.current = emptyDelta()
  }, [])

  // ── Render ───────────────────────────────────────────────────────────

  const itemMap = useMemo(() => new Map(state.items.map(i => [i.id, i])), [state.items])

  return (
    <>
    <NavigationGuard hasUnsavedChanges={hasUnsavedChanges} onSave={saveBeforeLeaving} onDiscard={discardChanges} holdLinksWhen={hasUnstoredDelta} waitingLabel="Saving before leaving…" />
    {needsToaster && <Toaster theme="dark" position="bottom-right" />}
    <div className="flex h-full flex-col bg-[#0a0a12] print:hidden">
      {/* Toolbar */}
      <PlaylistToolbar
        playlistName={graph.playlist.name_en || graph.playlist.name_pt}
        status={graph.playlist.status}
        saveState={saveState}
        canUndo={canUndo()}
        canRedo={canRedo()}
        zoomPercent={Math.round(camera.zoom * 100)}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onAutoLayout={handleAutoLayout}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onZoomToFit={handleZoomToFit}
        onToggleExportMenu={() => setShowExportMenu(prev => !prev)}
        onPrint={handlePrint}
        exportButtonRef={exportBtnRef}
        onToggleSettings={() => setShowSettings(prev => !prev)}
        hasNotes={graph.playlist.notes != null}
        onRefresh={() => router.refresh()}
        onToggleHistory={() => { setShowHistory(prev => !prev); setShowSettings(false) }}
      />

      <FilterBar
        filter={filter}
        counts={typeCounts}
        totalCount={state.items.filter(i => !i.is_ghost).length}
        onChange={setFilter}
      />

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <PlaylistSidebar
          items={state.items}
          selectedItemIds={state.selectedItemIds}
          viewNumbers={viewNumbers}
          filter={filter}
          onSelectItem={handleSidebarSelectItem}
          onRemoveItem={handleRemoveItem}
          onReorder={handleSidebarReorder}
          onAddContent={() => setShowPicker(true)}
          onSearchChange={(search) => setFilter(prev => ({ ...prev, search }))}
          onWheel={handleSidebarWheel}
        />

        {/* Canvas viewport */}
        <div
          ref={containerRef}
          className="relative flex-1 cursor-grab overflow-hidden active:cursor-grabbing"
          onWheel={handleWheel}
          onPointerDown={e => {
            const target = e.target as HTMLElement
            const isBackground = target.dataset.canvasBackground !== undefined
            if (isBackground && e.button === 0 && !e.metaKey) {
              handlePanStart(e, true)
              handleCanvasClick()
            } else {
              handlePanStart(e)
            }
          }}
          onPointerMove={e => {
            handlePanMove(e)
            dragNode.handlePointerMove(e)
            edgeDrag.handleHandlePointerMove(e)
          }}
          onPointerUp={e => {
            handlePanEnd()
            dragNode.handlePointerUp(e)
            edgeDrag.handleHandlePointerUp(e)
          }}
          data-canvas-background
        >
          {/* Transform group */}
          <div
            data-transform-group
            style={{
              transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`,
              transformOrigin: '0 0',
            }}
          >
            {/* SVG edge layer */}
            <svg
              className="pointer-events-none absolute inset-0"
              style={{ overflow: 'visible' }}
            >
              <EdgeArrowDefs />
              {state.edges.map(edge => {
                const source = itemMap.get(edge.source_item_id)
                const target = itemMap.get(edge.target_item_id)
                if (!source || !target) return null

                const sourceHidden = filter.mode === 'hide' && !matchesFilter(source, filter)
                const targetHidden = filter.mode === 'hide' && !matchesFilter(target, filter)
                if (sourceHidden || targetHidden) return null

                const sourceDimmed = filter.mode === 'dim' && !matchesFilter(source, filter)
                const targetDimmed = filter.mode === 'dim' && !matchesFilter(target, filter)
                const edgeOpacity = (sourceDimmed || targetDimmed) ? 0.04 : 1

                return (
                  <PlaylistEdge
                    key={edge.id}
                    edge={edge}
                    sourceItem={source}
                    targetItem={target}
                    isSelected={state.selectedEdgeIds.has(edge.id)}
                    opacity={edgeOpacity}
                    onSelect={handleEdgeSelect}
                  />
                )
              })}

              {/* Drag edge preview */}
              {edgeDrag.dragEdge.active && (
                <path
                  d={edgePath(
                    edgeDrag.dragEdge.sourcePoint,
                    edgeDrag.dragEdge.currentPoint,
                  )}
                  stroke="#818cf8"
                  strokeWidth={2}
                  strokeDasharray="6,3"
                  fill="none"
                  style={{ pointerEvents: 'none' }}
                />
              )}
            </svg>

            {/* DOM node layer */}
            {state.items.map(item => {
              const isDimmed = filter.mode === 'dim' && !matchesFilter(item, filter)
              const isHidden = filter.mode === 'hide' && !matchesFilter(item, filter)
              if (isHidden) return null
              const offsetY = isDimmed ? DIMMED_OFFSET_Y : 0
              const adjustedItem = offsetY > 0 ? { ...item, position_y: item.position_y + offsetY } : item
              return (
                <PlaylistNode
                  key={item.id}
                  item={adjustedItem}
                  isSelected={state.selectedItemIds.has(item.id)}
                  isDropTarget={
                    edgeDrag.dragEdge.active &&
                    edgeDrag.dragEdge.sourceItemId !== item.id
                  }
                  isDimmed={isDimmed}
                  isIdea={!item.is_ghost && item.status === 'idea'}
                  viewNumber={viewNumbers.get(item.id) ?? null}
                  onPointerDown={dragNode.handlePointerDown}
                  onHandlePointerDown={edgeDrag.handleHandlePointerDown}
                  onContextMenu={handleContextMenu}
                  onClick={handleNodeClick}
                  onOpenContent={handleOpenContent}
                />
              )
            })}
          </div>

          {/* Empty state */}
          {state.items.length === 0 && <PlaylistEmptyState />}

          {/* Mini-map */}
          <PlaylistMinimap
            items={state.items}
            camera={camera}
            viewportWidth={containerRef.current?.clientWidth ?? 0}
            viewportHeight={containerRef.current?.clientHeight ?? 0}
            onNavigate={handleMinimapNavigate}
          />
        </div>

        {/* Settings panel */}
        <PlaylistSettings
          playlist={graph.playlist}
          itemCount={state.items.length}
          edgeCount={state.edges.length}
          isOpen={showSettings}
          onClose={() => setShowSettings(false)}
          onUpdate={onUpdate}
          onDelete={onDelete}
        />

        {/* Version history panel */}
        <VersionHistoryPanel
          isOpen={showHistory && !showSettings}
          onClose={() => setShowHistory(false)}
          siteId={siteId}
          playlistId={graph.playlist.id}
          onListSnapshots={onListSnapshots}
          onCreateSnapshot={onCreateSnapshot}
          onRenameSnapshot={onRenameSnapshot}
          onDeleteSnapshot={onDeleteSnapshot}
          onPreview={handlePreview}
        />
      </div>

      {/* Notes drawer — bottom panel */}
      <NotesDrawer
        playlist={graph.playlist}
        playlistName={graph.playlist.name_en || graph.playlist.name_pt || ''}
        onSaveNotes={onSaveNotes}
      />

      {/* Preview mode banner */}
      {isPreviewMode && previewSnapshot && (
        <div className="absolute left-1/2 top-14 z-40 -translate-x-1/2 rounded-lg border border-amber-500/30 bg-amber-950/90 px-4 py-2 text-sm text-amber-200 shadow-lg">
          Preview: &quot;{previewSnapshot.label}&quot; — {new Date(previewSnapshot.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
          <button onClick={() => setShowRestoreDialog(true)} className="ml-3 rounded bg-blue-600 px-2 py-0.5 text-xs text-white hover:bg-blue-700">Restaurar</button>
          <button onClick={handleExitPreview} className="ml-2 rounded bg-white/10 px-2 py-0.5 text-xs text-white/70 hover:bg-white/20">Fechar</button>
        </div>
      )}

      {/* Cascade confirm dialog */}
      {cascadeConfirm && (
        <CascadeConfirmDialog
          itemTitle={cascadeConfirm.itemTitle}
          edgeCount={cascadeConfirm.edgeCount}
          edges={cascadeConfirm.edges}
          onConfirm={confirmCascadeRemove}
          onCancel={() => setCascadeConfirm(null)}
        />
      )}

      {/* Restore mode dialog */}
      {showRestoreDialog && previewSnapshot && (
        <RestoreModeDialog
          snapshot={previewSnapshot}
          currentItemCount={graph.items.length}
          currentEdgeCount={graph.edges.length}
          onRestore={handleRestore}
          onCancel={() => setShowRestoreDialog(false)}
        />
      )}

      {/* Edge type selector popover */}
      {edgeSelector && (
        <EdgeTypeSelector
          x={edgeSelector.x}
          y={edgeSelector.y}
          onSelect={handleEdgeTypeSelected}
          onCancel={() => setEdgeSelector(null)}
        />
      )}

      {/* Context menu */}
      {contextMenu && (() => {
        const item = state.items.find(i => i.id === contextMenu.itemId)
        if (!item) return null
        return (
          <PlaylistContextMenu
            x={contextMenu.x}
            y={contextMenu.y}
            itemId={item.id}
            itemTitle={item.title}
            contentType={item.content_type}
            viewNumber={viewNumbers.get(item.id) ?? null}
            createdAt={item.created_at}
            onClose={() => setContextMenu(null)}
            onOpenEditor={() => {
              setContextMenu(null)
              handleOpenContent(item.id)
            }}
            onCopyId={() => {
              navigator.clipboard.writeText(item.id)
              setContextMenu(null)
            }}
            onAddEdge={() => {
              setContextMenu(null)
              const nodeEl = document.querySelector(`[data-node-id="${item.id}"]`)
              if (nodeEl) {
                const handles = nodeEl.querySelectorAll('[data-handle-id]')
                const rightHandle = handles[3]
                if (rightHandle) {
                  const rect = rightHandle.getBoundingClientRect()
                  rightHandle.dispatchEvent(new PointerEvent('pointerdown', {
                    clientX: rect.left + rect.width / 2,
                    clientY: rect.top + rect.height / 2,
                    bubbles: true,
                  }))
                }
              }
            }}
            onSelectConnected={() => {
              setContextMenu(null)
              const connected = new Set<string>()
              const queue = [item.id]
              while (queue.length > 0) {
                const current = queue.pop()
                if (!current) break
                if (connected.has(current)) continue
                connected.add(current)
                for (const edge of state.edges) {
                  if (edge.source_item_id === current && !connected.has(edge.target_item_id)) queue.push(edge.target_item_id)
                  if (edge.target_item_id === current && !connected.has(edge.source_item_id)) queue.push(edge.source_item_id)
                }
              }
              dispatch({ type: 'SET_SELECTION', itemIds: Array.from(connected), edgeIds: [] })
            }}
            onMoveToPosition={() => {
              setContextMenu(null)
              const input = window.prompt('Move to position #:', '')
              if (!input) return
              const pos = parseInt(input, 10)
              if (isNaN(pos) || pos < 1) return
              const sorted = [...state.items].sort((a, b) => a.sort_order - b.sort_order)
              const targetIdx = Math.min(pos - 1, sorted.length - 1)
              const newOrder = sorted.map(i => i.id)
              const currentIdx = newOrder.indexOf(item.id)
              if (currentIdx === -1) return
              newOrder.splice(currentIdx, 1)
              newOrder.splice(targetIdx, 0, item.id)
              handleSidebarReorder(newOrder)
            }}
            onShowOtherPlaylists={() => {
              setContextMenu(null)
              navigator.clipboard.writeText(`${item.title} (${item.other_playlist_count} other playlists)`)
            }}
            onRemove={() => handleRemoveItem(item.id)}
          />
        )
      })()}

      {/* Export menu */}
      {showExportMenu && (
        <ExportMenu
          anchorRef={exportBtnRef}
          playlistName={graph.playlist.name_en || graph.playlist.name_pt}
          filterLabel={filterLabel}
          items={state.items}
          viewNumbers={viewNumbers}
          onPrint={handlePrint}
          onExportPng={handleExport}
          onClose={() => setShowExportMenu(false)}
        />
      )}

      {/* Content picker */}
      <ContentPicker
        isOpen={showPicker}
        onClose={() => setShowPicker(false)}
        playlistId={graph.playlist.id}
        siteId={siteId}
        onFetchContent={onFetchContent}
        onAddItem={onAddItem}
        onItemAdded={() => router.refresh()}
      />

    </div>

    {/* Print view (hidden on screen, visible only when printing) */}
    <PrintView
      playlist={graph.playlist}
      filterLabel={filterLabel}
      items={state.items}
      edges={state.edges}
      viewNumbers={viewNumbers}
    />
    </>
  )
}
