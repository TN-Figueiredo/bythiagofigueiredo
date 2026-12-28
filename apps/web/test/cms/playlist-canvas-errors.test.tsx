// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { toast } from 'sonner'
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
  PlaylistToolbar: ({ saveState, onRetry }: { saveState: string; onRetry?: () => void }) => (
    <><output data-testid="save-state">{saveState}</output>{onRetry && <button onClick={onRetry}>retry</button>}</>
  ),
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
  const element = (g: unknown) => <PlaylistCanvas {...({ ...props, graph: g } as unknown as React.ComponentProps<typeof PlaylistCanvas>)} />
  return { ...render(element(props.graph)), element }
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

  it('a failed removal keeps the error while it waits to be sent again', async () => {
    renderCanvas({ onRemoveItem: boom })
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

type Delta = {
  itemsUpserted: Array<{ id: string; position_x: number }>
  itemsRemoved: string[]
}
const move = (id: string, x: number) => act(() => drag.move([{ itemId: id, x, y: 0 }]))
const fail = async () => ({ ok: false as const, error: 'db down' })
const saver = (...results: boolean[]) => {
  const sent: Delta[] = []
  const fn = vi.fn(async (_s: string, d: Delta) => {
    sent.push(d)
    return (results[sent.length - 1] ?? results.at(-1)) ? ok() : fail()
  })
  return { fn, sent }
}
const xs = (d: Delta | undefined) => Object.fromEntries(d!.itemsUpserted.map((i) => [i.id, i.position_x]))
const leaving = () => {
  const e = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(e)
  return e.defaultPrevented
}

describe('PlaylistCanvas: a save that fails keeps the change', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('sends the same change again after a wait and only then says saved', async () => {
    const { fn, sent } = saver(false, true)
    renderCanvas({ onSaveDelta: fn })
    await flush()
    move('i1', 5)
    await flush(1600)
    expect(state()).toBe('error')
    await flush(2100)
    expect(sent).toHaveLength(2)
    expect(xs(sent[1])).toEqual({ i1: 5 })
    expect(state()).toBe('saved')
  })

  it('gives up after three retries, keeps the error, and the next change carries the old one', async () => {
    const { fn, sent } = saver(false, false, false, false, true)
    renderCanvas({ onSaveDelta: fn })
    await flush()
    move('i1', 5)
    await flush(120_000)
    expect(sent).toHaveLength(4)
    expect(state()).toBe('error')
    move('i2', 700)
    await flush(1600)
    expect(xs(sent[4])).toEqual({ i1: 5, i2: 700 })
    expect(state()).toBe('saved')
  })

  it('"Tentar de novo" sends the queued change after the retries are over', async () => {
    let up = false
    const sent: Delta[] = []
    renderCanvas({ onSaveDelta: async (_id: string, d: Delta) => { sent.push(d); return up ? ok() : fail() } })
    await flush()
    move('i1', 5)
    await flush(600_000)
    expect(state()).toBe('error')
    const before = sent.length
    up = true
    fireEvent.click(screen.getByText('retry'))
    await flush()
    expect(sent).toHaveLength(before + 1)
    expect(xs(sent.at(-1))).toEqual({ i1: 5 })
    expect(state()).toBe('saved')
    expect(screen.queryByText('retry')).toBeNull()
  })

  it('a change made while the failing send was in flight wins', async () => {
    let release = () => {}
    const sent: Delta[] = []
    const onSaveDelta = vi.fn((_s: string, d: Delta) => {
      sent.push(d)
      if (sent.length > 1) return ok()
      return new Promise((resolve) => { release = () => resolve({ ok: false, error: 'x' }) })
    })
    renderCanvas({ onSaveDelta })
    await flush()
    move('i1', 5)
    await flush(1600)
    move('i1', 9)
    await act(async () => { release() })
    await flush(5000)
    expect(xs(sent.at(-1))).toEqual({ i1: 9 })
    expect(state()).toBe('saved')
  })

  it('an item removed after the failed send is not sent again', async () => {
    const { fn, sent } = saver(false, true)
    renderCanvas({ onSaveDelta: fn })
    await flush()
    move('i1', 5)
    move('i2', 700)
    await flush(1600)
    fireEvent.click(screen.getByText('remove'))
    await flush(5000)
    expect(xs(sent.at(-1))).toEqual({ i2: 700 })
    expect(state()).toBe('saved')
  })

  it('a failed removal is queued and retried', async () => {
    const { fn, sent } = saver(true)
    renderCanvas({ onSaveDelta: fn, onRemoveItem: boom })
    await flush()
    fireEvent.click(screen.getByText('remove'))
    await flush()
    expect(state()).toBe('error')
    await flush(2100)
    expect(sent[0]!.itemsRemoved).toEqual(['i1'])
    expect(state()).toBe('saved')
  })

  it('a successful position save does not hide a failed edge', async () => {
    renderCanvas({ onCreateEdge: boom })
    await flush()
    move('i1', 5)
    act(() => drag.edge('i1', 'i2'))
    fireEvent.click(screen.getByText('pick type'))
    await flush(1600)
    expect(state()).toBe('error')
  })

  it('asks before leaving only while a change is not stored', async () => {
    renderCanvas({ onSaveDelta: fail })
    await flush()
    expect(leaving()).toBe(false)
    move('i1', 5)
    await flush(120_000)
    expect(leaving()).toBe(true)
  })

  it('a same-address history update does not open the leave dialog', async () => {
    renderCanvas({ onSaveDelta: fail })
    await flush()
    move('i1', 5)
    await flush(1600)
    act(() => window.history.replaceState(null, '', window.location.href))
    await flush()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

const undo = () => fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })
const nodes = () => document.querySelectorAll('[data-node-id]').length
const removedBy = (sent: Delta[]) => sent.flatMap((d) => d.itemsRemoved)
const edgeGraph = {
  ...graph,
  edges: [{ id: 'x1', playlist_id: 'p1', source_item_id: 'i1', target_item_id: 'i2', edge_type: 'sequence', label: null, created_at: '' }],
}
/** A server call that answers only when the test releases it. */
const held = <T,>(answer: T) => {
  let release = () => {}
  const fn = () => new Promise<T>((resolve) => { release = () => resolve(answer) })
  return { fn, release: () => act(async () => { release() }) }
}

describe('PlaylistCanvas: undo cancels a removal', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('undo while the removal is in flight: its failure does not delete the item', async () => {
    const { fn, sent } = saver(true)
    const removal = held({ ok: false, error: 'x' })
    renderCanvas({ onSaveDelta: fn, onRemoveItem: removal.fn })
    await flush()
    fireEvent.click(screen.getByText('remove'))
    await flush()
    undo()
    await removal.release()
    await flush(20_000)
    expect(removedBy(sent)).toEqual([])
    expect(nodes()).toBe(2)
    expect(state()).toBe('saved')
  })

  it('undo while the queued removal is being sent: it is not sent again', async () => {
    const sent: Delta[] = []
    const first = held({ ok: false, error: 'x' })
    renderCanvas({
      onRemoveItem: boom,
      onSaveDelta: (_: string, d: Delta) => { sent.push(d); return sent.length > 1 ? ok() : first.fn() },
    })
    await flush()
    fireEvent.click(screen.getByText('remove'))
    await flush(2100)
    undo()
    await first.release()
    await flush(20_000)
    expect(removedBy(sent.slice(1))).toEqual([])
    expect(nodes()).toBe(2)
  })

  it('undo while an edge removal is in flight: its failure does not delete the edge', async () => {
    const sent: Array<{ edgesRemoved: string[] }> = []
    const removal = held({ ok: false, error: 'x' })
    renderCanvas({
      graph: edgeGraph,
      onDeleteEdge: removal.fn,
      onSaveDelta: (_: string, d: { edgesRemoved: string[] }) => { sent.push(d); return ok() },
    })
    await flush()
    fireEvent.click(screen.getByText('select edge x1'))
    fireEvent.keyDown(document.body, { key: 'Delete' })
    await flush()
    undo()
    await removal.release()
    await flush(20_000)
    expect(sent.flatMap((d) => d.edgesRemoved)).toEqual([])
  })

  it('undo that empties the queue closes the error', async () => {
    renderCanvas({ onRemoveItem: boom })
    await flush()
    fireEvent.click(screen.getByText('remove'))
    await flush(100)
    undo()
    await flush(60_000)
    expect(state()).toBe('saved')
  })

  it('a removal the server confirmed does not come back on screen as saved', async () => {
    renderCanvas({})
    await flush()
    fireEvent.click(screen.getByText('remove'))
    await flush()
    undo()
    await flush(2000)
    expect(nodes()).toBe(1)
    expect(state()).toBe('saved')
  })

  it('undoing a move stores the old position', async () => {
    const { fn, sent } = saver(true)
    renderCanvas({ onSaveDelta: fn })
    await flush()
    move('i1', 5)
    await flush(1600)
    undo()
    await flush(1600)
    expect(xs(sent.at(-1))).toEqual({ i1: 0 })
  })
})

describe('PlaylistCanvas: reload and refusal', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  const base = (over: Record<string, unknown>) => ({
    graph, siteId: 's1', onRemoveItem: ok, onDeleteEdge: ok, onSaveViewport: ok, onSaveDelta: ok,
    onGetItemEdgeCount: async () => ({ ok: true, data: { count: 0, edges: [] } }),
    onCreateSnapshot: async () => ({ ok: true, data: { id: null, deduplicated: true } }),
    ...over,
  }) as unknown as React.ComponentProps<typeof PlaylistCanvas>

  it('a reload does not bring back an item whose removal is queued', async () => {
    const { fn, sent } = saver(false, false, false, true)
    const props = base({ onSaveDelta: fn, onRemoveItem: boom })
    const view = render(<PlaylistCanvas {...props} />)
    await flush()
    fireEvent.click(screen.getByText('remove'))
    await flush(60_000)
    view.rerender(<PlaylistCanvas {...props} graph={{ ...graph }} />)
    await flush()
    expect(nodes()).toBe(1)
    move('i2', 700)
    await flush(1600)
    expect(sent.at(-1)!.itemsRemoved).toEqual(['i1'])
    expect(xs(sent.at(-1))).toEqual({ i2: 700 })
  })

  it('a reload keeps a position that is still waiting to be stored', async () => {
    const { fn, sent } = saver(false, false, false, false, true)
    const props = base({ onSaveDelta: fn })
    const view = render(<PlaylistCanvas {...props} />)
    await flush()
    move('i1', 5)
    await flush(60_000)
    view.rerender(<PlaylistCanvas {...props} graph={{ ...graph }} />)
    await flush()
    move('i2', 700)
    await flush(1600)
    expect(xs(sent.at(-1))).toEqual({ i1: 5, i2: 700 })
    expect(document.querySelector('[data-node-id="i1"]')!.getAttribute('data-pos-x')).toBe('5')
  })

  it('a refusal for an item that no longer exists is not repeated', async () => {
    const onSaveDelta = vi.fn(async (_: string, d: Delta) =>
      d.itemsUpserted.every((i) => i.id === 'i1') ? { ok: false, error: 'not_found' } : ok())
    renderCanvas({ onSaveDelta })
    await flush()
    move('i1', 5)
    await flush(60_000)
    expect(onSaveDelta).toHaveBeenCalledTimes(1)
    expect(state()).toBe('error')
    expect(leaving()).toBe(false)
    move('i2', 700)
    await flush(1600)
    expect(onSaveDelta).toHaveBeenCalledTimes(2)
    expect(state()).toBe('saved')
  })
})

describe('PlaylistCanvas: restore and reorder are stored', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

  const restoreVersion = async () => {
    fireEvent.keyDown(document.body, { key: 'h', ctrlKey: true })
    fireEvent.click(screen.getByText('preview version'))
    fireEvent.click(screen.getByText(/^Restaurar|^Restore/))
    fireEvent.click(screen.getByText('confirm restore'))
    await flush()
  }

  it('saving works again after a version is restored', async () => {
    const { fn } = saver(true)
    renderCanvas({ onSaveDelta: fn })
    await flush()
    await restoreVersion()
    move('i1', 5)
    await flush(1600)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('a send that fails after a restore is not applied over the restored version', async () => {
    const sent: Delta[] = []
    const first = held({ ok: false, error: 'x' })
    renderCanvas({ onSaveDelta: (_: string, d: Delta) => { sent.push(d); return sent.length > 1 ? ok() : first.fn() } })
    await flush()
    move('i1', 5)
    await flush(1600)
    await restoreVersion()
    await first.release()
    await flush(20_000)
    expect(sent).toHaveLength(1)
    expect(state()).toBe('saved')
  })

  it('the M key stores the new order', async () => {
    const { fn, sent } = saver(true)
    renderCanvas({ onSaveDelta: fn })
    await flush()
    vi.spyOn(window, 'prompt').mockReturnValue('2')
    fireEvent.click(document.querySelector('[data-node-id="i1"]')!)
    fireEvent.keyDown(document.body, { key: 'm' })
    await flush(1600)
    expect(sent[0]!.itemsUpserted).toEqual([
      expect.objectContaining({ id: 'i1', sort_order: 2000 }),
      expect.objectContaining({ id: 'i2', sort_order: 1000 }),
    ])
  })
})

describe('PlaylistCanvas: leaving and lost answers', () => {
  // Parte de outro endereço: ir para o endereço atual não é sair da tela.
  beforeEach(() => { vi.useFakeTimers(); window.history.replaceState(null, '', '/') })
  afterEach(() => { vi.useRealTimers() })

  const openLeaveDialog = async () => {
    act(() => window.history.pushState(null, '', '/cms/x'))
    await flush()
  }

  it('save and leave waits for the send in flight', async () => {
    const send = held({ ok: true })
    renderCanvas({ onSaveDelta: send.fn })
    await flush()
    move('i1', 5)
    await flush(1600)
    await openLeaveDialog()
    fireEvent.click(screen.getByText('Salvar e sair'))
    await send.release()
    await flush()
    expect(location.pathname).toBe('/cms/x')
  })

  it('a send that fails after leaving is not tried again', async () => {
    const send = held({ ok: false, error: 'x' })
    const fn = vi.fn(send.fn)
    const view = renderCanvas({ onSaveDelta: fn })
    await flush()
    move('i1', 5)
    await flush(1600)
    view.unmount()
    await send.release()
    await flush(60_000)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('discarding sends nothing on the way out', async () => {
    const { fn } = saver(true)
    const view = renderCanvas({ onSaveDelta: fn })
    await flush()
    move('i1', 5)
    await openLeaveDialog()
    fireEvent.click(screen.getByText('Descartar'))
    view.unmount()
    await flush(60_000)
    expect(fn).not.toHaveBeenCalled()
  })

  it('an edge that already exists is read from the server instead of an error', async () => {
    router.refresh.mockClear()
    renderCanvas({ onCreateEdge: async () => ({ ok: false, error: 'edge_already_exists' }) })
    await flush()
    act(() => drag.edge('i1', 'i2'))
    fireEvent.click(screen.getByText('pick type'))
    await flush()
    expect(router.refresh).toHaveBeenCalled()
    expect(state()).toBe('saved')
  })
})

describe('PlaylistCanvas: the badge and the warning say what happened', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

  const connect = async () => {
    act(() => drag.edge('i1', 'i2'))
    fireEvent.click(screen.getByText('pick type'))
    await flush()
  }
  const connectWarning = ["Não conectou os itens. Tente de novo.", { id: 'connect-failed' }]

  it.each([['before', true], ['after', false]])(
    'undo of a removal the server confirmed %s the refused position leaves no error',
    async (_when, removalFirst) => {
      const removal = held({ ok: true, data: undefined })
      const upsert = held({ ok: false, error: 'not_found' })
      renderCanvas({ onRemoveItem: removal.fn, onSaveDelta: upsert.fn })
      await flush()
      fireEvent.click(screen.getByText('remove'))
      await flush()
      undo()
      await flush(1600)
      for (const step of removalFirst ? [removal, upsert] : [upsert, removal]) await step.release()
      await flush(20_000)
      expect(nodes()).toBe(1)
      expect(state()).toBe('saved')
    },
  )

  it('a refused connection warns and leaves no error', async () => {
    const warn = vi.spyOn(toast, 'error')
    renderCanvas({ onCreateEdge: async () => ({ ok: false, error: 'cycle_detected' }) })
    await flush()
    await connect()
    expect(warn.mock.calls).toEqual([connectWarning])
    expect(state()).toBe('saved')
  })

  it('a database error on connecting reads the server before saying saved', async () => {
    const view = renderCanvas({ onCreateEdge: async () => ({ ok: false, error: 'TypeError: fetch failed' }) })
    await flush()
    router.refresh.mockClear()
    await connect()
    expect(router.refresh).toHaveBeenCalledTimes(1)
    expect(state()).toBe('error')
    view.rerender(view.element({ ...graph }))
    await flush()
    expect(state()).toBe('saved')
  })

  it('a refused move stops being an error once the item is gone from the server', async () => {
    const view = renderCanvas({ onSaveDelta: async () => ({ ok: false, error: 'not_found' }) })
    await flush()
    move('i1', 5)
    await flush(1600)
    view.rerender(view.element({ ...graph }))
    await flush()
    expect(state()).toBe('error')
    view.rerender(view.element({ ...graph, items: graph.items.filter(i => i.id !== 'i1') }))
    await flush()
    expect(state()).toBe('saved')
  })

  it('a connection with no answer warns and keeps the error until the server is read', async () => {
    const warn = vi.spyOn(toast, 'error')
    router.refresh.mockClear()
    const props = { onCreateEdge: boom }
    const view = renderCanvas(props)
    await flush()
    await connect()
    expect(warn.mock.calls).toEqual([connectWarning])
    expect(router.refresh).toHaveBeenCalledTimes(1)
    expect(state()).toBe('error')
    view.rerender(view.element({ ...graph }))
    await flush()
    expect(state()).toBe('saved')
  })

  it('a connection with no answer and no network reads the server when it is back', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    router.refresh.mockClear()
    renderCanvas({ onCreateEdge: boom })
    await flush()
    await connect()
    expect(router.refresh).not.toHaveBeenCalled()
    online.mockReturnValue(true)
    act(() => { window.dispatchEvent(new Event('online')) })
    expect(router.refresh).toHaveBeenCalledTimes(1)
  })

  it('the server read does not say saved while a position is still waiting', async () => {
    const view = renderCanvas({ onCreateEdge: boom, onSaveDelta: fail })
    await flush()
    move('i1', 5)
    await flush(60_000)
    await connect()
    view.rerender(view.element({ ...graph }))
    await flush()
    expect(state()).toBe('error')
  })

  it('a removal that could not start warns and leaves no error', async () => {
    const warn = vi.spyOn(toast, 'error')
    renderCanvas({ onGetItemEdgeCount: boom })
    await flush()
    fireEvent.click(screen.getByText('remove'))
    await flush()
    expect(warn.mock.calls).toEqual([["Não removeu o item. Tente de novo.", { id: 'remove-failed' }]])
    expect(nodes()).toBe(2)
    expect(state()).toBe('saved')
  })
})

describe('PlaylistCanvas: the camera position is secondary', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('a rejected viewport save is silent, on the timer and on leaving', async () => {
    // A plain function: a vi.fn would attach its own handler and hide an unhandled rejection.
    let calls = 0
    const onSaveViewport = () => { calls++; return boom() }
    renderCanvas({ onSaveViewport })
    await flush(2100)
    leaving()
    await flush()
    expect(calls).toBe(2)
    expect(state()).toBe('saved')
  })
})

describe('PlaylistCanvas: a refused restore', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('says nothing changed and lets the person try again', async () => {
    const error = vi.spyOn(toast, 'error')
    renderCanvas({ onRestoreSnapshot: async () => ({ ok: false, error: 'Insufficient permissions' }) })
    await flush()
    fireEvent.keyDown(document.body, { key: 'h', metaKey: true })
    fireEvent.click(screen.getByText('preview version'))
    await flush()
    fireEvent.click(screen.getByRole('button', { name: 'Restaurar' }))
    fireEvent.click(screen.getByText('confirm restore'))
    await flush()
    expect(error).toHaveBeenCalledWith("Couldn't restore this version. Nothing was changed.")
    expect(screen.getByText('confirm restore')).toBeTruthy()
  })
})
