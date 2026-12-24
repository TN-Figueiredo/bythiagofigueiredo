// @vitest-environment node
// Sem CRON_SECRET, `Bearer ${process.env.CRON_SECRET}` vira o texto "Bearer undefined".
// Cada rota abaixo tem de recusar isso, sem tocar no banco.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { db } = vi.hoisted(() => ({
  db: vi.fn(() => {
    throw new Error('banco tocado sem autorização')
  }),
}))
vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: db }))
vi.mock('../../../lib/supabase/service', () => ({ getSupabaseServiceClient: db }))

type Handler = (req: Request) => Promise<Response>
const modulos = import.meta.glob<Record<string, unknown>>([
  '../../../src/app/api/cron/{ab-evaluate,ab-rotate,ab-watchdog,expire-notifications,instagram-sync,instagram-token-refresh}/route.ts',
  '../../../src/app/api/cron/{links-aggregate-metrics,links-check-alerts,links-check-expiry,linktree-aggregate-metrics}/route.ts',
  '../../../src/app/api/cron/{optimization-monitor,research-digest,snapshot-cleanup,sync-analytics-metrics}/route.ts',
  '../../../src/app/api/cron/{weekly-grade-snapshot,youtube-intelligence-dispatch}/route.ts',
  '../../../src/app/api/health/{route.ts,media/route.ts}',
  '../../../src/app/api/social/pipeline/run/route.ts',
])

const anterior = process.env.CRON_SECRET
beforeEach(() => {
  db.mockClear()
})
afterEach(() => {
  if (anterior === undefined) delete process.env.CRON_SECRET
  else process.env.CRON_SECRET = anterior
})

describe('rotas de cron com CRON_SECRET ausente ou vazio', () => {
  it('cobre as 19 rotas', () => {
    expect(Object.keys(modulos)).toHaveLength(19)
  })

  for (const [caminho, carregar] of Object.entries(modulos)) {
    it(`401 em ${caminho.split('/api/')[1]}`, async () => {
      const rota = await carregar()
      const handlers = (['GET', 'POST'] as const).filter((m) => typeof rota[m] === 'function')
      expect(handlers.length).toBeGreaterThan(0)

      for (const [valor, header] of [
        [undefined, 'Bearer undefined'],
        ['', 'Bearer '],
      ] as const) {
        if (valor === undefined) delete process.env.CRON_SECRET
        else process.env.CRON_SECRET = valor
        for (const metodo of handlers) {
          const req = new Request('http://localhost/api/x', { method: metodo, headers: { authorization: header } })
          const res = await (rota[metodo] as Handler)(req)
          expect(res.status).toBe(401)
        }
      }
      expect(db).not.toHaveBeenCalled()
    }, 30_000)
  }
})
