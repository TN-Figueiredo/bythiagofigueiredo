// @vitest-environment jsdom
/** Leaving with a change queued, and undo after a removal or a restore. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import { Toaster, toast } from 'sonner'
import { PlaylistCanvas } from '@/app/cms/(authed)/playlists/[id]/_components/playlist-canvas'
import type { PlaylistGraph } from '@/lib/playlists/types'

const drag = vi.hoisted(() => ({
  move: (_m: Array<{ itemId: string; x: number; y: number }>) => {},
  edge: (_s: string, _t: string) => {},
}))

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/lib/playlists/canvas', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/playlists/canvas')>()
  return {
    ...real,
    useDragNode: (opts: { onMoveEnd: typeof drag.move }) => {
      drag.move = opts.onMoveEnd
      return { handlePointerDown: vi.fn(), handlePointerMove: vi.fn(), handlePointerUp: vi.fn(), dragState: { active: false } }
    },
    useEdgeDrag: (opts: { onEdgeCreated: typeof drag.edge }) => {
      drag.edge = opts.onEdgeCreated
      return {
        dragEdge: { active: false, sourceItemId: null, sourcePoint: { x: 0, y: 0 }, currentPoint: { x: 0, y: 0 } },
        handleHandlePointerDown: vi.fn(), handleHandlePointerMove: vi.fn(), handleHandlePointerUp: vi.fn(),
      }
    },
  }
})

vi.mock('@/app/cms/(authed)/playlists/[id]/_components/playlist-toolbar', () => ({
  PlaylistToolbar: ({ saveState }: { saveState: string }) => <output data-testid="save-state">{saveState}</output>,
}))
vi.mock('@/app/cms/(authed)/playlists/[id]/_components/playlist-sidebar', () => ({
  PlaylistSidebar: ({ onRemoveItem }: { onRemoveItem: (id: string) => void }) => (
    <button onClick={() => onRemoveItem('i1')}>remove</button>
  ),
}))
vi.mock('@/app/cms/(authed)/playlists/[id]/_components/edge-type-selector', () => ({
  EdgeTypeSelector: ({ onSelect }: { onSelect: (t: string) => void }) => (
    <button onClick={() => onSelect('sequence')}>pick type</button>
  ),
}))
vi.mock('@/app/cms/(authed)/playlists/[id]/_components/cascade-confirm-dialog', () => ({
  CascadeConfirmDialog: ({ onConfirm }: { onConfirm: () => Promise<void> }) => (
    <button onClick={() => void onConfirm()}>confirm cascade</button>
  ),
}))

vi.mock('@/app/cms/(authed)/playlists/[id]/_components/playlist-edge', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  PlaylistEdge: ({ edge, onSelect }: { edge: { id: string }; onSelect: (id: string) => void }) => (
    <g><foreignObject><button onClick={() => onSelect(edge.id)}>select edge {edge.id}</button></foreignObject></g>
  ),
}))

vi.mock('@/app/cms/(authed)/playlists/[id]/_components/version-history-panel', () => ({
  VersionHistoryPanel: ({ onPreview }: { onPreview: (s: unknown) => void }) => (
    <button onClick={() => onPreview({ id: 'snap', graph_data: { items: graph.items, edges: [] } })}>preview version</button>
  ),
}))
vi.mock('@/app/cms/(authed)/playlists/[id]/_components/restore-mode-dialog', () => ({
  RestoreModeDialog: ({ onRestore }: { onRestore: (m: string) => void }) => (
    <button onClick={() => onRestore('full')}>confirm restore</button>
  ),
}))

const item = (id: string, x: number) => ({
  id, playlist_id: 'p1', blog_post_id: null, newsletter_edition_id: null, pipeline_id: null,
  sort_order: 1, position_x: x, position_y: 0, created_at: '2026-01-01T00:00:00Z',
  content_type: null, title: id, status: null, category: null, metadata: null, is_ghost: false,
  other_playlist_count: 0, language: null, tags: [], hook: null, synopsis: null,
})

const graph = {
  playlist: { id: 'p1', site_id: 's1', name_en: 'n', name_pt: 'n', slug: 'n', status: 'draft', notes: null, viewport_state: null },
  items: [item('i1', 0), item('i2', 600)],
  edges: [],
} as unknown as PlaylistGraph

const boom = () => Promise.reject(new Error('db down'))
const ok = async () => ({ ok: true as const, data: undefined })

function renderCanvas(over: Record<string, unknown>, above?: React.ReactNode) {
  const props = {
    graph, siteId: 's1',
    onSaveDelta: ok, onRemoveItem: ok, onDeleteEdge: ok, onSaveViewport: ok,
    onCreateEdge: async () => ({ ok: true as const, data: { id: 'e1' } }),
    onUpdate: boom, onDelete: ok, onAddItem: boom, onFetchContent: boom, onSaveNotes: ok,
    onGetItemEdgeCount: async () => ({ ok: true as const, data: { count: 0, edges: [] } }),
    onCreateSnapshot: async () => ({ ok: true as const, data: { id: null, deduplicated: true } }),
    onListSnapshots: boom, onRestoreSnapshot: ok, onRenameSnapshot: ok, onDeleteSnapshot: ok,
    ...over,
  }
  return render(<>{above}<PlaylistCanvas {...(props as unknown as React.ComponentProps<typeof PlaylistCanvas>)} /></>)
}

const flush = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const state = () => screen.getByTestId('save-state').textContent

const edged = { ...graph, edges: [{ id: 'e1', playlist_id: 'p1', source_item_id: 'i1', target_item_id: 'i2', edge_type: 'sequence', label: null, created_at: '' }] }
const undoKey = () => fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })
const WARNING = 'This removal was already saved and can\'t be undone. Add it again.'
const slow = (log: unknown[]) => async (_: string, d: unknown) => {
  log.push(d)
  await new Promise(r => setTimeout(r, 5000))
  return { ok: true, data: undefined }
}

describe('PlaylistCanvas: leaving and undoing', () => {
  beforeEach(() => { vi.useFakeTimers(); router.refresh.mockClear() })
  afterEach(async () => {
    await act(async () => { toast.dismiss(); await vi.advanceTimersByTimeAsync(10_000) })
    cleanup()
    vi.useRealTimers()
  })

  it('sends the change waiting behind a request in flight when the screen is left', async () => {
    const log: unknown[] = []
    const view = renderCanvas({ onSaveDelta: slow(log) })
    await flush()
    act(() => drag.move([{ itemId: 'i1', x: 1, y: 0 }])); await flush(1600)
    act(() => drag.move([{ itemId: 'i2', x: 2, y: 0 }])); await flush(100)
    view.unmount(); await flush(60_000)
    expect(log).toHaveLength(2)
    expect(log[1]).toMatchObject({ itemsUpserted: [{ id: 'i2', position_x: 2 }] })
  })

  it('announces in the language of the screen that leaving waits for the save', async () => {
    renderCanvas({ onSaveDelta: slow([]) }, <a key="a" href="/cms/blog" onClick={(e) => e.preventDefault()}>Blog</a>)
    await flush()
    act(() => drag.move([{ itemId: 'i1', x: 1, y: 0 }])); await flush(100)
    fireEvent.click(screen.getByRole('link', { name: 'Blog' })); await flush()
    expect(screen.getByText('Saving before leaving…').getAttribute('role')).toBe('status')
  })

  it('asks the server what exists after undoing a removal left in the queue', async () => {
    renderCanvas({ graph: edged, onDeleteEdge: boom })
    await flush()
    fireEvent.click(screen.getByText('select edge e1'))
    fireEvent.keyDown(document.body, { key: 'Delete' }); await flush(100)
    router.refresh.mockClear()
    undoKey(); await flush()
    expect(router.refresh).toHaveBeenCalled()
  })

  it('does not write the old state over a restored version on undo', async () => {
    const save = vi.fn(ok)
    renderCanvas({ onSaveDelta: save })
    await flush()
    act(() => drag.move([{ itemId: 'i1', x: 111, y: 0 }])); await flush(1600)
    act(() => drag.move([{ itemId: 'i1', x: 222, y: 0 }])); await flush(1600)
    fireEvent.keyDown(document.body, { key: 'h', ctrlKey: true }); await flush()
    fireEvent.click(screen.getByText('preview version')); await flush()
    fireEvent.click(screen.getByText('Restaurar')); await flush()
    fireEvent.click(screen.getByText('confirm restore')); await flush()
    save.mockClear()
    undoKey(); await flush(3000)
    expect(save).not.toHaveBeenCalled()
  })

  it.each([[2, true], [0, false]])('warns about items that did not come back (%i)', async (skipped, warned) => {
    const warning = vi.spyOn(toast, 'warning')
    renderCanvas({ onRestoreSnapshot: async () => ({ ok: true, data: { skipped } }) })
    await flush()
    fireEvent.keyDown(document.body, { key: 'h', ctrlKey: true }); await flush()
    fireEvent.click(screen.getByText('preview version')); await flush()
    fireEvent.click(screen.getByText('Restaurar')); await flush()
    fireEvent.click(screen.getByText('confirm restore')); await flush()
    const message = `${skipped} item(s) or connection(s) could not be restored because what they depend on is gone.`
    expect(warning.mock.calls.filter(c => c[0] === message)).toHaveLength(warned ? 1 : 0)
    warning.mockRestore()
  })

  it('leaves the preview and asks the server when the restore answer is lost', async () => {
    renderCanvas({ onRestoreSnapshot: boom })
    await flush()
    fireEvent.keyDown(document.body, { key: 'h', ctrlKey: true }); await flush()
    fireEvent.click(screen.getByText('preview version')); await flush()
    fireEvent.click(screen.getByText('Restaurar')); await flush()
    router.refresh.mockClear()
    fireEvent.click(screen.getByText('confirm restore')); await flush()
    expect(router.refresh).toHaveBeenCalled()
    expect(screen.queryByText('Restaurar')).toBeNull()
  })

  it('says once that the restore got no answer', async () => {
    renderCanvas({ onRestoreSnapshot: boom })
    await flush()
    fireEvent.keyDown(document.body, { key: 'h', ctrlKey: true }); await flush()
    fireEvent.click(screen.getByText('preview version')); await flush()
    fireEvent.click(screen.getByText('Restaurar')); await flush()
    fireEvent.click(screen.getByText('confirm restore')); await flush(100)
    expect(screen.getAllByText('No answer from the server. Check the canvas to see whether the version was restored.')).toHaveLength(1)
  })

  it('asks the server again when the preview is closed', async () => {
    renderCanvas({})
    await flush()
    fireEvent.keyDown(document.body, { key: 'h', ctrlKey: true }); await flush()
    fireEvent.click(screen.getByText('preview version')); await flush()
    router.refresh.mockClear()
    fireEvent.click(screen.getByText('Fechar')); await flush()
    expect(router.refresh).toHaveBeenCalled()
  })

  it.each([['', undefined], [' with a toaster already above', <Toaster key="t" />]])(
    'says once that a saved removal does not come back%s',
    async (_, above) => {
      renderCanvas({}, above)
      await flush()
      act(() => drag.move([{ itemId: 'i2', x: 700, y: 0 }])); await flush(1600)
      fireEvent.click(screen.getByText('remove')); await flush()
      undoKey(); await flush(100)
      undoKey(); await flush(100)
      expect(screen.getAllByText(WARNING)).toHaveLength(1)
    },
  )

  it('says it when the removal is confirmed after the undo', async () => {
    renderCanvas({ onRemoveItem: async () => { await new Promise(r => setTimeout(r, 1000)); return { ok: true, data: undefined } } })
    await flush()
    fireEvent.click(screen.getByText('remove')); await flush(100)
    undoKey(); await flush(100)
    expect(screen.queryByText(WARNING)).toBeNull()
    await flush(1500)
    expect(screen.getAllByText(WARNING)).toHaveLength(1)
  })
})
