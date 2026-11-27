// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { rpc, from, del } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), del: vi.fn() }))

vi.mock('../lib/supabase/service', () => ({ getSupabaseServiceClient: () => ({ rpc, from }) }))
vi.mock('../lib/logger', () => ({
  newRunId: () => 'run',
  withCronLock: async (_s: unknown, _k: string, _r: string, _j: string, fn: () => Promise<unknown>) => {
    const out = await fn()
    return Response.json(out)
  },
}))
vi.mock('@vercel/blob', () => ({ del }))
vi.mock('@/lib/cron-health', () => ({ recordCronSuccess: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import { recordCronSuccess } from '@/lib/cron-health'
import { POST } from '../src/app/api/cron/media-cleanup/route'

const req = () =>
  new Request('http://x/api/cron/media-cleanup', { method: 'POST', headers: { authorization: 'Bearer s' } })

describe('media-cleanup: válvula MEDIA_CLEANUP_ENABLED', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.CRON_SECRET = 's'
    rpc.mockResolvedValue({ data: ['a1'], error: null })
  })
  afterEach(() => {
    delete process.env.MEDIA_CLEANUP_ENABLED
  })

  it('sem a variável (padrão): não apaga nada', async () => {
    delete process.env.MEDIA_CLEANUP_ENABLED
    const res = await POST(req())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ skipped: 'disabled' })
    expect(recordCronSuccess).toHaveBeenCalledWith('media-cleanup')
    expect(rpc).not.toHaveBeenCalled()
    expect(from).not.toHaveBeenCalled()
    expect(del).not.toHaveBeenCalled()
  })

  it('valor diferente de "true" também não apaga', async () => {
    process.env.MEDIA_CLEANUP_ENABLED = '1'
    await POST(req())
    expect(rpc).not.toHaveBeenCalled()
  })

  it('com "true" executa a limpeza', async () => {
    process.env.MEDIA_CLEANUP_ENABLED = 'true'
    const chain: Record<string, unknown> = {}
    chain.update = () => chain
    chain.in = () => Promise.resolve({ error: null })
    chain.select = () => chain
    chain.lt = () => chain
    chain.limit = () => Promise.resolve({ data: [], error: null })
    from.mockReturnValue(chain)
    const res = await POST(req())
    expect(rpc).toHaveBeenCalled()
    expect((await res.json()).softDeleted).toBe(1)
  })

  it('sem Authorization devolve 401', async () => {
    const res = await POST(new Request('http://x', { method: 'POST' }))
    expect(res.status).toBe(401)
  })
})
