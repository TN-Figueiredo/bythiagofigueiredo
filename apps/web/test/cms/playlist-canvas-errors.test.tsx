// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { PlaylistCanvas } from '@/app/cms/(authed)/playlists/[id]/_components/playlist-canvas'
import type { PlaylistGraph } from '@/lib/playlists/types'

const drag = vi.hoisted(() => ({
  move: (_m: Array<{ itemId: string; x: number; y: number }>) => {},
  edge: (_s: string, _t: string) => {},
}))

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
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

function renderCanvas(over: Record<string, unknown>) {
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
  return render(<PlaylistCanvas {...(props as unknown as React.ComponentProps<typeof PlaylistCanvas>)} />)
}

const flush = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const state = () => screen.getByTestId('save-state').textContent

describe('PlaylistCanvas: a server action that throws', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('autosave shows the error state', async () => {
    renderCanvas({ onSaveDelta: boom })
    await flush()
    act(() => drag.move([{ itemId: 'i1', x: 5, y: 5 }]))
    await flush(1600)
    expect(state()).toBe('error')
  })

  it('creating an edge shows the error state', async () => {
    renderCanvas({ onCreateEdge: boom })
    await flush()
    act(() => drag.edge('i1', 'i2'))
    fireEvent.click(screen.getByText('pick type'))
    await flush()
    expect(state()).toBe('error')
  })

  it.each([
    ['the edge count', { onGetItemEdgeCount: boom }],
    ['the removal', { onRemoveItem: boom }],
  ])('removing an item shows the error state when %s throws', async (_name, over) => {
    renderCanvas(over)
    await flush()
    fireEvent.click(screen.getByText('remove'))
    await flush()
    expect(state()).toBe('error')
  })

  it('confirming a cascade removal shows the error state and closes the dialog', async () => {
    renderCanvas({
      onGetItemEdgeCount: async () => ({ ok: true, data: { count: 1, edges: [] } }),
      onRemoveItem: boom,
    })
    await flush()
    fireEvent.click(screen.getByText('remove'))
    await flush()
    fireEvent.click(screen.getByText('confirm cascade'))
    await flush()
    expect(state()).toBe('error')
    expect(screen.queryByText('confirm cascade')).toBeNull()
  })
})
