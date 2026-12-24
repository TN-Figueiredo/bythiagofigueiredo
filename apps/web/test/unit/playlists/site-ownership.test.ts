// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeSupabase, type Row } from '../../helpers/filtering-supabase'

const SITE = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const MINE = id(1), THEIRS = id(2)
const MY_ITEM = id(11), MY_ITEM_2 = id(12), THEIR_ITEM = id(13), THEIR_ITEM_2 = id(14)
const MY_EDGE = id(21), THEIR_EDGE = id(22)
const MY_SNAP = id(31), THEIR_SNAP = id(32)
const MY_POST = id(41), THEIR_POST = id(42)
const MY_PIPE = id(51), THEIR_PIPE = id(52)
const MY_NEWS = id(61), THEIR_NEWS = id(62)

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({ getSiteContext: vi.fn(async () => ({ siteId: SITE })) }))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: vi.fn(async () => ({ ok: true, user: { id: 'u1' } })),
}))
vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: vi.fn() }))

import { getSupabaseServiceClient } from '@/lib/supabase/service'
import * as actions from '@/app/cms/(authed)/playlists/actions'
import { playlistBelongsToSite, itemsBelongToPlaylist, contentBelongsToSite } from '@/lib/playlists/ownership'
import { rowInSite } from '@/lib/cms/row-in-site'
import { addItemService, bulkAddItemsService } from '@/lib/pipeline/services/playlists'

let db: ReturnType<typeof fakeSupabase>

function seed(): Record<string, Row[]> {
  const playlist = (pid: string, site: string) => ({ id: pid, site_id: site, slug: pid, name_en: 'n' })
  const item = (iid: string, pid: string) => ({ id: iid, playlist_id: pid, sort_order: 1, position_x: 0, position_y: 0 })
  const edge = (eid: string, pid: string) => ({ id: eid, playlist_id: pid, source_item_id: MY_ITEM, target_item_id: MY_ITEM_2 })
  const snap = (sid: string, pid: string, site: string) => ({ id: sid, playlist_id: pid, site_id: site, type: 'manual', label: 'l' })
  return {
    playlists: [playlist(MINE, SITE), playlist(THEIRS, OTHER)],
    playlist_items: [item(MY_ITEM, MINE), item(MY_ITEM_2, MINE), item(THEIR_ITEM, THEIRS), item(THEIR_ITEM_2, THEIRS)],
    playlist_edges: [edge(MY_EDGE, MINE), edge(THEIR_EDGE, THEIRS)],
    playlist_snapshots: [snap(MY_SNAP, MINE, SITE), snap(THEIR_SNAP, THEIRS, OTHER)],
    blog_posts: [{ id: MY_POST, site_id: SITE }, { id: THEIR_POST, site_id: OTHER }],
    content_pipeline: [{ id: MY_PIPE, site_id: SITE }, { id: THEIR_PIPE, site_id: OTHER }],
    newsletter_editions: [{ id: MY_NEWS, site_id: SITE }, { id: THEIR_NEWS, site_id: OTHER }],
  }
}

beforeEach(() => {
  db = fakeSupabase(seed())
  vi.mocked(getSupabaseServiceClient).mockReturnValue(db.client as never)
})

const delta = (playlistId: string, over: Record<string, unknown>) => ({
  playlistId, itemsUpserted: [], itemsRemoved: [], edgesCreated: [], edgesRemoved: [], ...over,
})
const position = (iid: string) => ({ id: iid, position_x: 9, position_y: 9, sort_order: 9 })

type Call = () => Promise<{ ok: boolean }>

const onForeignPlaylist: [string, Call][] = [
  ['updatePlaylist', () => actions.updatePlaylist(THEIRS, SITE, { name_en: 'x' })],
  ['deletePlaylist', () => actions.deletePlaylist(THEIRS, SITE)],
  ['updatePlaylistStatus', () => actions.updatePlaylistStatus(THEIRS, SITE, 'archived')],
  ['addItemToPlaylist', () => actions.addItemToPlaylist(SITE, { playlistId: THEIRS, blogPostId: MY_POST })],
  ['removeItemFromPlaylist', () => actions.removeItemFromPlaylist(THEIR_ITEM, SITE)],
  ['createEdge', () => actions.createEdge(SITE, { playlistId: THEIRS, sourceItemId: THEIR_ITEM, targetItemId: THEIR_ITEM_2, edgeType: 'sequence' })],
  ['deleteEdge', () => actions.deleteEdge(THEIR_EDGE, SITE)],
  ['savePlaylistDelta', () => actions.savePlaylistDelta(SITE, delta(THEIRS, { itemsRemoved: [THEIR_ITEM] }))],
  ['saveViewportState', () => actions.saveViewportState(THEIRS, SITE, { zoom: 2, x: 1, y: 1 })],
  ['reorderPlaylistItems', () => actions.reorderPlaylistItems(SITE, THEIRS, [THEIR_ITEM])],
  ['getAvailableContent', () => actions.getAvailableContent(SITE, THEIRS)],
  ['updatePlaylistNotes', () => actions.updatePlaylistNotes(THEIRS, SITE, { a: 1 })],
  ['getReuseCandidates', () => actions.getReuseCandidates(SITE, THEIRS)],
  ['getPlaylistWithItems', () => actions.getPlaylistWithItems(THEIRS, SITE)],
  ['createPlaylistSnapshot', () => actions.createPlaylistSnapshot(SITE, THEIRS, 'manual', 'x')],
  ['restorePlaylistSnapshot', () => actions.restorePlaylistSnapshot(SITE, THEIRS, THEIR_SNAP, 'full' as never)],
  ['renamePlaylistSnapshot', () => actions.renamePlaylistSnapshot(SITE, THEIR_SNAP, 'x')],
  ['deletePlaylistSnapshot', () => actions.deletePlaylistSnapshot(SITE, THEIR_SNAP)],
  ['getItemEdgeCount', () => actions.getItemEdgeCount(SITE, THEIRS, THEIR_ITEM)],
  ['ensureSessionSnapshot', () => actions.ensureSessionSnapshot(SITE, THEIRS)],
]

describe('playlist actions: rows of another site', () => {
  it.each(onForeignPlaylist)('%s refuses and changes nothing', async (_name, call) => {
    const before = structuredClone(db.tables)
    expect((await call()).ok).toBe(false)
    expect(db.tables).toEqual(before)
    expect(db.rpcCalls).toEqual([])
  })

  it.each([
    ['createPlaylist', () => actions.createPlaylist(OTHER, { name_en: 'a', name_pt: 'a', slug: 'a', status: 'draft' })],
    ['updatePlaylist', () => actions.updatePlaylist(THEIRS, OTHER, { name_en: 'x' })],
    ['getAvailableContent', () => actions.getAvailableContent(OTHER, THEIRS)],
    ['getPlaylistWithItems', () => actions.getPlaylistWithItems(THEIRS, OTHER)],
  ] as [string, Call][])('%s refuses a siteId other than the authorized one', async (_name, call) => {
    expect(await call()).toEqual({ ok: false, error: 'forbidden' })
    expect(db.queries).toEqual([])
  })

  it.each([
    ['blogPostId', THEIR_POST],
    ['newsletterEditionId', THEIR_NEWS],
    ['pipelineId', THEIR_PIPE],
  ])('addItemToPlaylist refuses a foreign %s', async (key, value) => {
    expect((await actions.addItemToPlaylist(SITE, { playlistId: MINE, [key]: value })).ok).toBe(false)
    expect(db.writes()).toEqual([])
  })

  it.each([
    ['createEdge', () => actions.createEdge(SITE, { playlistId: MINE, sourceItemId: MY_ITEM, targetItemId: THEIR_ITEM, edgeType: 'sequence' })],
    ['savePlaylistDelta (edges)', () => actions.savePlaylistDelta(SITE, delta(MINE, { edgesCreated: [{ source_item_id: MY_ITEM, target_item_id: THEIR_ITEM, edge_type: 'sequence' }] }))],
  ] as [string, Call][])('%s refuses a foreign item inside an own playlist', async (_name, call) => {
    expect((await call()).ok).toBe(false)
    expect(db.writes()).toEqual([])
  })
})

// An item may already be gone (removed, undone, another tab): the rest of the batch is still saved.
describe('playlist actions: batch with an item that is not in the playlist', () => {
  const GONE = id(99)
  const row = (iid: string) => db.tables.playlist_items!.find((r) => r.id === iid)
  const writers: [string, (ids: string[]) => Promise<unknown>, Record<string, unknown>][] = [
    ['savePlaylistDelta', (ids) => actions.savePlaylistDelta(SITE, delta(MINE, { itemsUpserted: ids.map(position) })), { position_x: 9, sort_order: 9 }],
    ['reorderPlaylistItems', (ids) => actions.reorderPlaylistItems(SITE, MINE, ids), { sort_order: 1000 }],
  ]

  it.each(writers)('%s writes only the own item', async (_name, call, written) => {
    const before = structuredClone(row(THEIR_ITEM))
    expect(await call([MY_ITEM, THEIR_ITEM, GONE])).toMatchObject({ ok: true })
    expect(row(MY_ITEM)).toMatchObject(written)
    expect(row(THEIR_ITEM)).toEqual(before)
    expect(row(GONE)).toBeUndefined()
  })

  it.each(writers)('%s answers not_found when no item matches', async (_name, call) => {
    const before = structuredClone(db.tables)
    expect(await call([THEIR_ITEM, GONE])).toEqual({ ok: false, error: 'not_found' })
    expect(db.tables).toEqual(before)
  })

  it('savePlaylistDelta keeps positions and valid edges when an edge points to a gone item', async () => {
    const edge = (target: string) => ({ source_item_id: MY_ITEM_2, target_item_id: target, edge_type: 'sequence' })
    const before = db.tables.playlist_edges!.length
    const result = await actions.savePlaylistDelta(SITE, delta(MINE, {
      itemsUpserted: [position(MY_ITEM)],
      edgesCreated: [edge(MY_ITEM), edge(GONE)],
    }))
    expect(result).toEqual({ ok: false, error: 'not_found' })
    expect(row(MY_ITEM)).toMatchObject({ position_x: 9, sort_order: 9 })
    expect(db.tables.playlist_edges!.length).toBe(before + 1)
    expect(db.tables.playlist_edges!.some((e) => e.target_item_id === GONE)).toBe(false)
  })

  it('savePlaylistDelta still applies the removals when every position is stale', async () => {
    await actions.savePlaylistDelta(SITE, delta(MINE, { itemsUpserted: [position(GONE)], itemsRemoved: [MY_ITEM] }))
    expect(row(MY_ITEM)).toBeUndefined()
  })
})

describe('playlist ownership checks: a failed query is not an answer', () => {
  const failing = () => {
    const result = { data: null, error: { message: 'db down' } }
    const chain: Record<string, unknown> = {
      maybeSingle: async () => result,
      then: (ok: (v: unknown) => unknown) => Promise.resolve(result).then(ok),
    }
    for (const m of ['select', 'eq', 'in']) chain[m] = () => chain
    return { from: () => chain } as never
  }

  it.each([
    ['playlistBelongsToSite', () => playlistBelongsToSite(failing(), MINE, SITE)],
    ['itemsBelongToPlaylist', () => itemsBelongToPlaylist(failing(), MINE, [MY_ITEM])],
    ['contentBelongsToSite', () => contentBelongsToSite(failing(), SITE, { blogPostId: MY_POST })],
    ['rowInSite', () => rowInSite(failing(), 'authors', MINE, SITE)],
  ] as [string, () => Promise<boolean>][])('%s throws', async (_name, call) => {
    await expect(call()).rejects.toThrow('db down')
  })
})

describe('playlist actions: own site keeps working', () => {
  const own: [string, Call][] = [
    ['updatePlaylist', () => actions.updatePlaylist(MINE, SITE, { name_en: 'x' })],
    ['deletePlaylist', () => actions.deletePlaylist(MINE, SITE)],
    ['addItemToPlaylist', () => actions.addItemToPlaylist(SITE, { playlistId: MINE, blogPostId: MY_POST })],
    ['removeItemFromPlaylist', () => actions.removeItemFromPlaylist(MY_ITEM, SITE)],
    ['createEdge', () => actions.createEdge(SITE, { playlistId: MINE, sourceItemId: MY_ITEM_2, targetItemId: MY_ITEM, edgeType: 'sequence' })],
    ['deleteEdge', () => actions.deleteEdge(MY_EDGE, SITE)],
    ['savePlaylistDelta', () => actions.savePlaylistDelta(SITE, delta(MINE, { itemsUpserted: [position(MY_ITEM)], edgesRemoved: [MY_EDGE] }))],
    ['saveViewportState', () => actions.saveViewportState(MINE, SITE, { zoom: 2, x: 1, y: 1 })],
    ['reorderPlaylistItems', () => actions.reorderPlaylistItems(SITE, MINE, [MY_ITEM_2, MY_ITEM])],
    ['getAvailableContent', () => actions.getAvailableContent(SITE, MINE)],
    ['updatePlaylistNotes', () => actions.updatePlaylistNotes(MINE, SITE, { a: 1 })],
    ['getReuseCandidates', () => actions.getReuseCandidates(SITE, MINE)],
    ['createPlaylistSnapshot', () => actions.createPlaylistSnapshot(SITE, MINE, 'manual', 'x')],
    ['restorePlaylistSnapshot', () => actions.restorePlaylistSnapshot(SITE, MINE, MY_SNAP, 'full' as never)],
    ['renamePlaylistSnapshot', () => actions.renamePlaylistSnapshot(SITE, MY_SNAP, 'x')],
    ['deletePlaylistSnapshot', () => actions.deletePlaylistSnapshot(SITE, MY_SNAP)],
    ['getItemEdgeCount', () => actions.getItemEdgeCount(SITE, MINE, MY_ITEM)],
    ['ensureSessionSnapshot', () => actions.ensureSessionSnapshot(SITE, MINE)],
  ]
  it.each(own)('%s succeeds', async (_name, call) => {
    expect(await call()).toMatchObject({ ok: true })
  })
})

describe('pipeline playlist services: content references', () => {
  const ctx = { siteId: SITE } as never
  const foreign = [
    { blog_post_id: THEIR_POST },
    { newsletter_edition_id: THEIR_NEWS },
    { pipeline_id: THEIR_PIPE },
  ]

  it.each(foreign)('addItemService refuses %o', async (ref) => {
    await expect(addItemService(ctx, MINE, ref)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(db.writes()).toEqual([])
  })

  it('addItemService adds own content', async () => {
    const { data } = await addItemService(ctx, MINE, { blog_post_id: MY_POST })
    expect(data.already_existed).toBe(false)
  })

  it('bulkAddItemsService adds own content and rejects foreign references', async () => {
    const { data } = await bulkAddItemsService(ctx, MINE, { items: [{ pipeline_id: MY_PIPE }, ...foreign] })
    expect(data.added).toBe(1)
    expect(data.errors.map((e) => [e.index, e.code])).toEqual([1, 2, 3].map((i) => [i, 'INVALID_REFERENCE']))
    expect(db.tables.playlist_items!.filter((r) => r.blog_post_id === THEIR_POST || r.pipeline_id === THEIR_PIPE)).toEqual([])
  })
})
