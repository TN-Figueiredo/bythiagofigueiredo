// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeSupabase } from '../../helpers/filtering-supabase'

const SITE = '11111111-1111-4111-8111-111111111111'
const PLAYLIST = '00000000-0000-4000-8000-000000000001'
const SNAP = '00000000-0000-4000-8000-000000000031'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({ getSiteContext: vi.fn(async () => ({ siteId: SITE })) }))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: vi.fn(async () => ({ ok: true, user: { id: 'u1' } })),
}))
vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: vi.fn() }))
vi.mock('@/lib/playlists/snapshot-middleware', () => ({ createSnapshot: vi.fn(), withSnapshot: vi.fn() }))

import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { createSnapshot } from '@/lib/playlists/snapshot-middleware'
import * as actions from '@/app/cms/(authed)/playlists/actions'
import type { RestoreMode } from '@/lib/playlists/types'

let db: ReturnType<typeof fakeSupabase>

beforeEach(() => {
  vi.clearAllMocks()
  db = fakeSupabase({ playlists: [{ id: PLAYLIST, site_id: SITE }] })
  vi.mocked(getSupabaseServiceClient).mockReturnValue(db.client as never)
  vi.mocked(createSnapshot).mockResolvedValue({ id: 'safety', deduplicated: false })
})

const restore = (mode: string = 'full') => actions.restorePlaylistSnapshot(SITE, PLAYLIST, SNAP, mode as RestoreMode)

describe('restorePlaylistSnapshot', () => {
  it('does not restore when the safety copy was not saved', async () => {
    vi.mocked(createSnapshot).mockResolvedValue({ id: null, deduplicated: false })
    expect(await restore()).toEqual({ ok: false, error: 'snapshot_failed' })
    expect(db.rpcCalls).toEqual([])
  })

  it('restores when the safety copy already existed', async () => {
    vi.mocked(createSnapshot).mockResolvedValue({ id: null, deduplicated: true })
    expect((await restore()).ok).toBe(true)
    expect(db.rpcCalls).toHaveLength(1)
  })

  it('counts nothing skipped when the database function returns nothing (old version)', async () => {
    expect(await restore()).toEqual({ ok: true, data: { skipped: 0 } })
  })

  it('refuses an unknown mode before saving any copy', async () => {
    expect(await restore('x')).toEqual({ ok: false, error: 'invalid_mode' })
    expect(createSnapshot).not.toHaveBeenCalled()
    expect(db.rpcCalls).toEqual([])
  })
})
