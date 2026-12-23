// markAsPosted usa o cliente de serviço e social_deliveries não tem site_id:
// sem post do site do contexto, nada pode ser escrito.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeSiteDb, type Row } from '../../helpers/fake-site-db'

const SITE_A = '00000000-0000-4000-a000-00000000000a'
const SITE_B = '00000000-0000-4000-a000-00000000000b'
const POST_A = '00000000-0000-4000-a000-0000000000a2'
const POST_B = '00000000-0000-4000-a000-0000000000b2'

const ctx = vi.hoisted(() => ({ siteId: '', client: vi.fn() }))

vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: ctx.client }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({
  getSiteContext: vi.fn(async () => ({ siteId: ctx.siteId, orgId: 'org-1', defaultLocale: 'pt-BR' })),
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: vi.fn().mockResolvedValue({ ok: true, user: { id: 'user-a' } }),
}))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import { markAsPosted } from '@/lib/social/actions/_legacy'

let tables: Record<string, Row[]>

beforeEach(() => {
  tables = {
    social_posts: [
      { id: POST_A, site_id: SITE_A, status: 'scheduled' },
      { id: POST_B, site_id: SITE_B, status: 'scheduled' },
    ],
    social_deliveries: [
      { id: 'd-a', post_id: POST_A, status: 'pending' },
      { id: 'd-b', post_id: POST_B, status: 'pending' },
    ],
  }
  ctx.siteId = SITE_A
  ctx.client.mockImplementation(() => fakeSiteDb(tables))
})

describe('markAsPosted — separação por site', () => {
  it('não altera post nem entregas de outro site', async () => {
    const before = structuredClone(tables)

    expect(await markAsPosted(POST_B)).toEqual({ ok: false, error: 'Post not found' })

    expect(tables).toEqual(before)
  })

  it('marca o post do próprio site sem tocar o outro', async () => {
    expect(await markAsPosted(POST_A)).toEqual({ ok: true, data: undefined })

    expect(tables.social_posts![0]).toMatchObject({ status: 'completed' })
    // Só quem escreveu a linha segue para as entregas (a releitura de estado não).
    expect(tables.social_deliveries![0]!.status).not.toBe('pending')
    expect(tables.social_posts![1]).toMatchObject({ status: 'scheduled' })
    expect(tables.social_deliveries![1]).toMatchObject({ status: 'pending' })
  })

  it('post próprio já completed responde ok sem tocar as entregas', async () => {
    tables.social_posts![0]!.status = 'completed'
    const before = structuredClone(tables)

    expect(await markAsPosted(POST_A)).toEqual({ ok: true, data: undefined })

    expect(tables).toEqual(before)
  })

  it.each(['failed', 'partial_failure', 'cancelled'])(
    'post próprio %s devolve erro com o estado, sem tocar nada',
    async (status) => {
      tables.social_posts![0]!.status = status
      const before = structuredClone(tables)

      expect(await markAsPosted(POST_A)).toEqual({
        ok: false,
        error: `Failed to mark post as posted: status is ${status}`,
      })

      expect(tables).toEqual(before)
    },
  )

  it('post completed de outro site continua não encontrado', async () => {
    tables.social_posts![1]!.status = 'completed'

    expect(await markAsPosted(POST_B)).toEqual({ ok: false, error: 'Post not found' })
  })
})
