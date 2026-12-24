// @vitest-environment jsdom
/**
 * Seeded random sequences of create, change, remove, undo, redo, reload, failure and
 * lost answer, against a server held in memory: in the end screen and server match.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import { PlaylistCanvas } from '@/app/cms/(authed)/playlists/[id]/_components/playlist-canvas'

const hooks = vi.hoisted(() => ({
  move: (_m: Array<{ itemId: string; x: number; y: number }>) => {},
  edge: (_s: string, _t: string) => {},
  refreshAsked: false,
}))
const router = vi.hoisted(() => ({ push: () => {}, refresh: () => { hooks.refreshAsked = true } }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/lib/playlists/canvas', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDragNode: (opts: { onMoveEnd: typeof hooks.move }) => {
    hooks.move = opts.onMoveEnd
    return { handlePointerDown: vi.fn(), handlePointerMove: vi.fn(), handlePointerUp: vi.fn(), dragState: { active: false } }
  },
  useEdgeDrag: (opts: { onEdgeCreated: typeof hooks.edge }) => {
    hooks.edge = opts.onEdgeCreated
    return {
      dragEdge: { active: false, sourceItemId: null, sourcePoint: { x: 0, y: 0 }, currentPoint: { x: 0, y: 0 } },
      handleHandlePointerDown: vi.fn(), handleHandlePointerMove: vi.fn(), handleHandlePointerUp: vi.fn(),
    }
  },
}))
vi.mock('@/app/cms/(authed)/playlists/[id]/_components/playlist-toolbar', () => ({
  PlaylistToolbar: ({ saveState }: { saveState: string }) => <output data-testid="save-state">{saveState}</output>,
}))
vi.mock('@/app/cms/(authed)/playlists/[id]/_components/playlist-sidebar', () => ({
  PlaylistSidebar: ({ items }: { items: Array<{ id: string; position_x: number; sort_order: number }> }) => (
    <ul>{items.map((i) => <li key={i.id} data-row={`${i.id}:${i.position_x}:${i.sort_order}`} />)}</ul>
  ),
}))
vi.mock('@/app/cms/(authed)/playlists/[id]/_components/playlist-edge', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  PlaylistEdge: ({ edge, onSelect }: { edge: { id: string; source_item_id: string; target_item_id: string }; onSelect: (id: string) => void }) => (
    <g data-edge={`${edge.source_item_id}>${edge.target_item_id}`} data-edge-id={edge.id} onClick={() => onSelect(edge.id)} />
  ),
}))
vi.mock('@/app/cms/(authed)/playlists/[id]/_components/edge-type-selector', () => ({
  EdgeTypeSelector: ({ onSelect }: { onSelect: (t: string) => void }) => (
    <button onClick={() => onSelect('sequence')}>pick type</button>
  ),
}))

type Item = { id: string; position_x: number; position_y: number; sort_order: number }
type Edge = { id: string; source_item_id: string; target_item_id: string }

function world(seed: number) {
  let s = seed
  // mulberry32
  const random = () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const pick = <T,>(list: T[]): T | undefined => list[Math.floor(random() * list.length)]
  const items = new Map<string, Item>(
    [1, 2, 3, 4, 5].map((n) => [`i${n}`, { id: `i${n}`, position_x: n * 300, position_y: 0, sort_order: n * 1000 }]),
  )
  const edges = new Map<string, Edge>()
  let nextEdge = 0
  let healthy = false

  // The answer comes later; it may be a plain failure or a write whose answer is lost.
  const call = async <T,>(write: () => T) => {
    const roll = healthy ? 1 : random()
    const delay = healthy ? 0 : Math.floor(random() * 3000)
    await new Promise((resolve) => setTimeout(resolve, delay))
    if (roll < 0.2) return { ok: false as const, error: 'db down' }
    const result = write()
    if (roll < 0.35) throw new Error('answer lost')
    return result
  }
  const done = { ok: true as const, data: undefined }
  const missing = { ok: false as const, error: 'not_found' }
  const removeItem = (id: string) => {
    for (const [edgeId, e] of edges) if (e.source_item_id === id || e.target_item_id === id) edges.delete(edgeId)
    return items.delete(id)
  }

  const actions = {
    onRemoveItem: (id: string) => call(() => (removeItem(id) ? done : missing)),
    onDeleteEdge: (id: string) => call(() => (edges.delete(id) ? done : missing)),
    onCreateEdge: (_: string, input: { sourceItemId: string; targetItemId: string }) =>
      call(() => {
        const { sourceItemId: a, targetItemId: b } = input
        if (!items.has(a) || !items.has(b)) return missing
        if ([...edges.values()].some((e) => e.source_item_id === a && e.target_item_id === b)) {
          return { ok: false as const, error: 'edge_already_exists' }
        }
        const id = `e${++nextEdge}`
        edges.set(id, { id, source_item_id: a, target_item_id: b })
        return { ok: true as const, data: { id } }
      }),
    onSaveDelta: (_: string, d: { itemsUpserted: Item[]; itemsRemoved: string[]; edgesRemoved: string[] }) =>
      call(() => {
        let positioned = 0
        for (const u of d.itemsUpserted) if (items.has(u.id)) { items.set(u.id, { ...u }); positioned++ }
        for (const id of d.itemsRemoved) removeItem(id)
        for (const id of d.edgesRemoved) edges.delete(id)
        return d.itemsUpserted.length > 0 && positioned === 0 ? missing : done
      }),
  }
  const graph = () => ({
    playlist: { id: 'p1', site_id: 's1', name_en: 'n', name_pt: 'n', slug: 'n', status: 'draft', notes: null, viewport_state: null },
    items: [...items.values()].map((i) => ({
      ...i, playlist_id: 'p1', blog_post_id: null, newsletter_edition_id: null, pipeline_id: null, created_at: '',
      content_type: null, title: i.id, status: null, category: null, metadata: null, is_ghost: false,
      other_playlist_count: 0, language: null, tags: [], hook: null, synopsis: null,
    })),
    edges: [...edges.values()].map((e) => ({ ...e, playlist_id: 'p1', edge_type: 'sequence', label: null, created_at: '' })),
  })
  return {
    random, pick, actions, graph,
    heal: () => { healthy = true },
    rows: () => [...items.values()].map((i) => `${i.id}:${i.position_x}:${i.sort_order}`).sort(),
    links: () => [...edges.values()].map((e) => `${e.source_item_id}>${e.target_item_id}`).sort(),
  }
}

const flush = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const all = (selector: string) => [...document.querySelectorAll(selector)]
const shownRows = () => all('[data-row]').map((el) => el.getAttribute('data-row')!).sort()
const shownLinks = () => all('[data-edge]').map((el) => el.getAttribute('data-edge')!).sort()
const key = (k: string, more: Record<string, boolean> = {}) => fireEvent.keyDown(document.body, { key: k, ...more })

async function run(seed: number) {
  const server = world(seed)
  const { random, pick } = server
  const props = {
    siteId: 's1', ...server.actions, onSaveViewport: async () => ({ ok: true }),
    onGetItemEdgeCount: async () => ({ ok: true, data: { count: 0, edges: [] } }),
    onCreateSnapshot: async () => ({ ok: true, data: { id: null, deduplicated: true } }),
  }
  const element = () =>
    <PlaylistCanvas {...(props as unknown as Omit<React.ComponentProps<typeof PlaylistCanvas>, 'graph'>)} graph={server.graph() as never} />
  hooks.refreshAsked = false
  const view = render(element())
  await flush()
  const reload = async () => { hooks.refreshAsked = false; view.rerender(element()); await flush() }

  const nodeIds = () => all('[data-node-id]').map((el) => el.getAttribute('data-node-id')!)
  const select = (id: string) => fireEvent.click(document.querySelector(`[data-node-id="${id}"]`)!)
  const change = async () => {
    const id = pick(nodeIds())
    if (id) act(() => hooks.move([{ itemId: id, x: Math.floor(random() * 900), y: 0 }]))
    await flush()
  }
  const ops: Array<[number, string, () => unknown]> = [
    [4, 'move', change],
    [2, 'reorder', () => {
      const id = pick(nodeIds())
      if (!id) return
      vi.mocked(window.prompt).mockReturnValue(String(1 + Math.floor(random() * 5)))
      select(id)
      key('m')
    }],
    [2, 'create edge', () => {
      const ids = nodeIds()
      const a = pick(ids)
      const b = pick(ids.filter((x) => x !== a))
      if (!a || !b || shownLinks().some((l) => l === `${a}>${b}` || l === `${b}>${a}`)) return
      act(() => hooks.edge(a, b))
      fireEvent.click(screen.getByText('pick type'))
    }],
    [2, 'remove item', () => {
      const id = pick(nodeIds())
      if (!id || nodeIds().length < 3) return
      select(id)
      key('Delete')
    }],
    [1, 'remove edge', () => {
      const edge = pick(all('[data-edge-id]'))
      if (!edge) return
      fireEvent.click(edge)
      key('Delete')
    }],
    [3, 'undo', () => key('z', { ctrlKey: true })],
    [1, 'redo', () => key('z', { ctrlKey: true, shiftKey: true })],
    [2, 'reload', reload],
    [3, 'wait', () => flush(Math.floor(random() * 6000))],
  ]
  const bag = ops.flatMap((op) => Array.from({ length: op[0] }, () => op))
  const log: string[] = []
  for (let step = 0; step < 30; step++) {
    const [, name, op] = pick(bag)!
    log.push(name)
    await op()
    await flush(Math.floor(random() * 400))
    if (hooks.refreshAsked) await reload()
  }

  // The network comes back, everything in flight is answered, and one last change is made.
  server.heal()
  await flush(60_000)
  await change()
  key('s', { ctrlKey: true })
  await flush(60_000)
  if (hooks.refreshAsked) await reload()

  const where = `seed ${seed}: ${log.join(', ')}`
  expect(screen.getByTestId('save-state').textContent, where).toBe('saved')
  expect(shownRows(), where).toEqual(server.rows())
  expect(shownLinks(), where).toEqual(server.links())
}

describe('PlaylistCanvas: random sequences end with screen and server equal', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.spyOn(window, 'prompt').mockReturnValue(null) })
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

  it.each(Array.from({ length: 40 }, (_, i) => i + 1))('seed %i', async (seed) => {
    await run(seed)
  })
})
