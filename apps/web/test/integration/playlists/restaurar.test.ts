// @vitest-environment node
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest'
import { Client } from 'pg'
import { skipIfNoLocalDb, localDbUrl } from '../../helpers/db-skip'
import { seedSite, insertAuthUser, deleteAuthUser } from '../../helpers/db-seed'
import { apagarSitesDeTeste } from '../../helpers/limpa-cena'

const ctx = vi.hoisted(() => ({ siteId: '', userId: '' }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({ getSiteContext: vi.fn(async () => ({ siteId: ctx.siteId })) }))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: vi.fn(async () => ({ ok: true, user: { id: ctx.userId } })),
}))

import * as actions from '@/app/cms/(authed)/playlists/actions'
import { getSupabaseServiceClient } from '@/lib/supabase/service'

type Row = Record<string, unknown>
const FN = 'public.restore_playlist_snapshot(uuid, uuid, text)'

describe.skipIf(skipIfNoLocalDb())('restaurar versão de playlist', () => {
  let pg: Client
  let otherSiteId: string
  let authorId: string
  let playlistId: string
  let snapshotId: string
  let ids: { post: string; news: string; pipe: string; items: string[] }
  let before: { items: Row[]; edges: Row[] }
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  let seq = 0

  const one = async (sql: string, params: unknown[] = []) => (await pg.query(sql, params)).rows[0].id as string
  const read = async () => ({
    items: (await pg.query('select * from playlist_items where playlist_id = $1 order by id', [playlistId])).rows as Row[],
    edges: (await pg.query('select * from playlist_edges where playlist_id = $1 order by id', [playlistId])).rows as Row[],
  })
  const restore = (mode: 'full' | 'edges_only' | 'positions_only', snap = snapshotId) =>
    actions.restorePlaylistSnapshot(ctx.siteId, playlistId, snap, mode)
  const rpc = (mode: string) =>
    getSupabaseServiceClient().rpc('restore_playlist_snapshot', { p_playlist_id: playlistId, p_snapshot_id: snapshotId, p_mode: mode })

  beforeAll(async () => {
    pg = new Client({ connectionString: localDbUrl() })
    await pg.connect()
    const db = getSupabaseServiceClient()
    ctx.siteId = (await seedSite(db)).siteId
    otherSiteId = (await seedSite(db)).siteId
    ctx.userId = await insertAuthUser(`restaurar-${suffix}@example.test`)
    const author = await db.from('authors').insert({ site_id: ctx.siteId, name: 'Restaurar', slug: `restaurar-${suffix}` }).select('id').single()
    if (author.error) throw author.error
    authorId = author.data.id as string
  })

  afterAll(async () => {
    // não caem em cascata com o site
    for (const table of ['playlists', 'blog_posts', 'newsletter_editions']) await pg.query(`delete from ${table} where site_id = $1`, [ctx.siteId])
    await apagarSitesDeTeste('id = any($1::uuid[])', [[ctx.siteId, otherSiteId]])
    await deleteAuthUser(ctx.userId)
    await pg.end()
  })

  beforeEach(async () => {
    const n = `${suffix}-${++seq}`
    playlistId = await one('insert into playlists (site_id, name_pt, slug) values ($1, $2, $2) returning id', [ctx.siteId, n])
    const { data: blog, error } = await getSupabaseServiceClient().from('blog_posts')
      .insert({ site_id: ctx.siteId, author_id: authorId, status: 'draft' }).select('id').single()
    if (error) throw error
    const post = blog.id as string
    const news = await one('insert into newsletter_editions (site_id, subject) values ($1, $2) returning id', [ctx.siteId, n])
    const pipe = await one(`insert into content_pipeline (site_id, code, format, stage) values ($1, $2, 'video', 'idea') returning id`, [ctx.siteId, n])
    const item = (col: string, ref: string, k: number) => one(
      `insert into playlist_items (playlist_id, ${col}, sort_order, position_x, position_y, created_at)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [playlistId, ref, k * 10, k * 100.5, k * 50.25, `2026-01-0${k}T12:00:00.123456Z`])
    const items = [await item('blog_post_id', post, 1), await item('newsletter_edition_id', news, 2), await item('pipeline_id', pipe, 3)]
    const edge = (a: number, b: number, type: string, label: string | null) => pg.query(
      `insert into playlist_edges (playlist_id, source_item_id, target_item_id, edge_type, label, created_at)
       values ($1, $2, $3, $4, $5, '2026-02-01T00:00:00.654321Z')`, [playlistId, items[a], items[b], type, label])
    await edge(0, 1, 'sequence', 'primeiro')
    await edge(1, 2, 'related', null)
    ids = { post, news, pipe, items }
    before = await read()
    const snap = await actions.createPlaylistSnapshot(ctx.siteId, playlistId, 'manual', 'marco')
    if (!snap.ok || !snap.data.id) throw new Error('sem snapshot')
    snapshotId = snap.data.id
  })

  it('full: todas as colunas de itens e ligações voltam, inclusive de item removido', async () => {
    await pg.query('delete from playlist_items where id = $1', [ids.items[2]])
    await pg.query('update playlist_items set position_x = 7, position_y = 8, sort_order = 999 where playlist_id = $1', [playlistId])
    await pg.query(`update playlist_edges set label = 'trocado', edge_type = 'continuation' where playlist_id = $1`, [playlistId])
    expect(await restore('full')).toEqual({ ok: true, data: { skipped: 0 } })
    expect(await read()).toEqual(before)
  })

  it('full: versão gravada sem created_at mantém o do item que ainda existe', async () => {
    await pg.query(`update playlist_snapshots set graph_data = jsonb_build_object(
        'items', (select jsonb_agg(i - 'created_at') from jsonb_array_elements(graph_data->'items') i),
        'edges', (select jsonb_agg(e - 'created_at') from jsonb_array_elements(graph_data->'edges') e))
      where id = $1`, [snapshotId])
    expect(await restore('full')).toEqual({ ok: true, data: { skipped: 0 } })
    expect(await read()).toEqual(before)
  })

  it('edges_only: repõe as ligações e não mexe nos itens', async () => {
    await pg.query('delete from playlist_edges where playlist_id = $1', [playlistId])
    await pg.query('update playlist_items set position_x = 7 where playlist_id = $1', [playlistId])
    const moved = (await read()).items
    expect(await restore('edges_only')).toEqual({ ok: true, data: { skipped: 0 } })
    expect(await read()).toEqual({ items: moved, edges: before.edges })
  })

  it('positions_only: repõe posição e ordem, sem recriar ligação', async () => {
    await pg.query('delete from playlist_edges where playlist_id = $1', [playlistId])
    await pg.query('update playlist_items set position_x = 7, position_y = 8, sort_order = 999 where playlist_id = $1', [playlistId])
    expect(await restore('positions_only')).toEqual({ ok: true, data: { skipped: 0 } })
    expect(await read()).toEqual({ items: before.items, edges: [] })
  })

  it('item cujo conteúdo foi apagado não volta e é contado', async () => {
    await pg.query('delete from content_pipeline where id = $1', [ids.pipe])
    await pg.query('delete from newsletter_editions where id = $1', [ids.news])
    const { data, error } = await rpc('full')
    expect(error).toBeNull()
    expect(data).toBe(2)
    const after = await read()
    expect(after.items.map(i => i.id)).toEqual([ids.items[0]])
    expect(after.edges).toEqual([])
  })

  it('recusa versão com site diferente do da playlist, sem mudar nada', async () => {
    await pg.query('update playlist_snapshots set site_id = $1 where id = $2', [otherSiteId, snapshotId])
    await pg.query('update playlist_items set position_x = 7 where playlist_id = $1', [playlistId])
    const changed = await read()
    for (const mode of ['full', 'edges_only', 'positions_only'] as const) {
      expect((await restore(mode)).ok, mode).toBe(false)
    }
    expect((await rpc('full')).error?.message).toContain('site')
    expect(await read()).toEqual(changed)
  })

  it('erro no meio desfaz tudo', async () => {
    await pg.query(`update playlist_snapshots set graph_data = jsonb_set(graph_data, '{edges,0,edge_type}', '"invalido"') where id = $1`, [snapshotId])
    expect((await restore('full')).ok).toBe(false)
    expect(await read()).toEqual(before)
  })

  it('espera a trava da linha da playlist', async () => {
    const other = new Client({ connectionString: localDbUrl() })
    await other.connect()
    let done = false
    let running: Promise<unknown> = Promise.resolve()
    try {
      await other.query('begin')
      await other.query('select 1 from playlists where id = $1 for update', [playlistId])
      // positions_only não insere nada: só a trava explícita pode segurá-la
      running = Promise.resolve(rpc('positions_only')).then(r => { done = true; return r })
      await new Promise(r => setTimeout(r, 700))
      expect(done).toBe(false)
    } finally {
      await other.query('commit')
      await running
      await other.end()
    }
    expect(done).toBe(true)
  })

  it('a action devolve quantos itens não voltaram', async () => {
    await pg.query('delete from content_pipeline where id = $1', [ids.pipe])
    expect(await restore('full')).toEqual({ ok: true, data: { skipped: 1 } })
  })

  const copies = async () => (await pg.query(
    `select count(*)::int as n from playlist_snapshots where playlist_id = $1 and type = 'pre_destructive'`, [playlistId])).rows[0].n as number

  it('mudar só o rótulo gera outra cópia de segurança', async () => {
    expect((await restore('full')).ok).toBe(true)
    expect(await copies()).toBe(1)
    await pg.query(`update playlist_edges set label = 'só o rótulo' where playlist_id = $1`, [playlistId])
    expect((await restore('full')).ok).toBe(true)
    expect(await copies()).toBe(2)
  })

  it('modo inválido é recusado sem gravar cópia', async () => {
    expect(await restore('x' as 'full')).toEqual({ ok: false, error: 'invalid_mode' })
    expect(await copies()).toBe(0)
    expect((await rpc('x')).error?.message).toContain('Invalid restore mode')
  })

  it.each(['{}', '{"items": []}', '{"edges": []}', '{"items": null, "edges": []}'])(
    'recusa graph_data %s sem apagar nada', async graph => {
      await pg.query('update playlist_snapshots set graph_data = $1::jsonb where id = $2', [graph, snapshotId])
      for (const mode of ['full', 'edges_only', 'positions_only']) {
        expect((await rpc(mode)).error?.message, mode).toContain('Invalid snapshot data')
      }
      expect(await read()).toEqual(before)
    })

  it('edges_only: ligação sem uma das pontas não volta e é contada', async () => {
    await pg.query('delete from playlist_items where id = $1', [ids.items[2]])
    expect(await restore('edges_only')).toEqual({ ok: true, data: { skipped: 1 } })
    expect((await read()).edges).toEqual([before.edges.find(e => e.target_item_id === ids.items[1])])
  })

  it('cópia de segurança reaproveitada ganha validade nova', async () => {
    expect((await restore('full')).ok).toBe(true)
    await pg.query(`update playlist_snapshots set expires_at = now() + interval '1 day' where playlist_id = $1 and type = 'pre_destructive'`, [playlistId])
    expect((await restore('full')).ok).toBe(true)
    expect(await copies()).toBe(1)
    const { rows } = await pg.query(
      `select expires_at > now() + interval '89 days' as renewed from playlist_snapshots where playlist_id = $1 and type = 'pre_destructive'`, [playlistId])
    expect(rows).toEqual([{ renewed: true }])
  })

  it('só o service_role executa', async () => {
    const { rows } = await pg.query(
      `select has_function_privilege('anon', '${FN}', 'execute') as anon,
              has_function_privilege('authenticated', '${FN}', 'execute') as authenticated,
              has_function_privilege('service_role', '${FN}', 'execute') as service,
              exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                       where p.oid = '${FN}'::regprocedure and a.grantee = 0) as public`)
    expect(rows[0]).toEqual({ anon: false, authenticated: false, service: true, public: false })
  })
})
