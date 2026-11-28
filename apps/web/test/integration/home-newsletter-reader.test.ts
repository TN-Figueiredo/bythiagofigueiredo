// @vitest-environment node
/**
 * H4 T5: leitor de newsletters da home contra o banco local (`bythiago_int`):
 *   HAS_LOCAL_DB=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421 SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54422/postgres \
 *   npx vitest run test/integration/home-newsletter-reader --no-file-parallelism
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { Client } from 'pg'
import { randomUUID } from 'node:crypto'
import { skipIfNoLocalDb } from '../helpers/db-skip'
import { seedSite } from '../helpers/db-seed'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { apagarSites } from '../helpers/limpa-cena'

vi.setConfig({ testTimeout: 60_000 })
const PG_URL = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'

describe.skipIf(skipIfNoLocalDb())('H4 T5: getHomeNewsletters no banco local', () => {
  let pg: Client
  let siteA: string
  let siteB: string
  const tag = randomUUID().slice(0, 8)
  const ids = { a2: `t5a2-${tag}`, a1: `t5a1-${tag}`, aInt: `test-daily-validation-${tag}`, b: `t5b-${tag}` }

  async function tipo(id: string, site: string, extra = '') {
    await pg.query(
      `insert into public.newsletter_types (id, locale, name, color, active, sort_order, site_id, slug ${extra ? ', is_internal' : ''})
       values ($1, 'pt-BR', $1, '#C14513', true, 99, $2, $3 ${extra ? ', true' : ''})`,
      [id, site, `slug-${id}`],
    )
  }

  beforeAll(async () => {
    const sb = getSupabaseServiceClient()
    pg = new Client({ connectionString: PG_URL }); await pg.connect()
    siteA = (await seedSite(sb)).siteId
    siteB = (await seedSite(sb)).siteId
    // inseridos fora de ordem de id, com sort_order empatado (99)
    await tipo(ids.a2, siteA)
    await tipo(ids.a1, siteA)
    await tipo(ids.aInt, siteA, 'internal')
    await tipo(ids.b, siteB)
  })

  afterAll(async () => {
    await pg.query(`delete from public.newsletter_types where id = any($1)`, [Object.values(ids)])
    await apagarSites(pg, 'id = any($1)', [[siteA, siteB]])
    await pg.end()
  })

  it('select real roda sem 42703, só do siteId, sem interno, ordem por id no empate', async () => {
    vi.resetModules()
    const { getHomeNewsletters } = await import('@/lib/home/last-letter')
    const out = await getHomeNewsletters(siteA, 'pt-BR')
    expect(out).not.toBeNull()
    expect(out!.map(n => n.id)).toEqual([ids.a1, ids.a2])
    expect(out!.some(n => n.id.startsWith('test-daily-validation'))).toBe(false)
    expect(out!.some(n => n.id === ids.b)).toBe(false)
  })
})
