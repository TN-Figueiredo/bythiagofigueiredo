// @vitest-environment node
/**
 * H4 T1: `newsletter_types.is_internal` (tipo de teste fora da home pública), contra o banco local `bythiago_int`:
 *   HAS_LOCAL_DB=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421 SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54422/postgres \
 *   npx vitest run test/integration/newsletter-types-is-internal.test.ts --no-file-parallelism
 * O teste estático (b) roda sempre, sem banco.
 * Depende de --no-file-parallelism: o id fixo test-daily-validation é compartilhado com outros testes de integração (T5).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { Client } from 'pg'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { skipIfNoLocalDb } from '../helpers/db-skip'

const PG_URL = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const DIR = resolve(__dirname, '../../../../supabase/migrations')
const ARQUIVO = readdirSync(DIR).filter((f) => f.endsWith('_newsletter_types_is_internal.sql'))

describe('H4 T1: migration is_internal (estático)', () => {
  it('há exatamente um arquivo e ele marca o tipo de teste', () => {
    expect(ARQUIVO).toHaveLength(1)
    const sql = readFileSync(resolve(DIR, ARQUIVO[0]), 'utf8').replace(/\s+/g, ' ').toLowerCase()
    expect(sql).toContain(
      "update public.newsletter_types set is_internal = true where id = 'test-daily-validation'",
    )
    expect(sql).toContain('add column if not exists is_internal boolean not null default false')
  })
})

describe.skipIf(skipIfNoLocalDb())('H4 T1: newsletter_types.is_internal (banco local)', () => {
  let pg: Client
  const ids = ['test-daily-validation', 'main-x', 'h4t1-novo']
  let siteId: string

  beforeAll(async () => {
    pg = new Client({ connectionString: PG_URL })
    await pg.connect()
    const s = await pg.query<{ site_id: string }>('select site_id from public.newsletter_types where site_id is not null limit 1')
    siteId = s.rows[0].site_id
    await pg.query('delete from public.newsletter_types where id = any($1::text[])', [ids])
  })
  afterAll(async () => {
    await pg.query('delete from public.newsletter_types where id = any($1::text[])', [ids])
    await pg.end()
  })

  it('coluna boolean not null default false', async () => {
    const r = await pg.query(
      `select data_type, is_nullable, column_default from information_schema.columns
       where table_schema = 'public' and table_name = 'newsletter_types' and column_name = 'is_internal'`,
    )
    expect(r.rows).toEqual([{ data_type: 'boolean', is_nullable: 'NO', column_default: 'false' }])
  })

  it('insert novo nasce false; reexecutar a migration marca só o tipo de teste', async () => {
    for (const id of ids) {
      await pg.query(
        `insert into public.newsletter_types (id, locale, name, site_id, slug) values ($1, 'pt-BR', $1, $2, $1)`,
        [id, siteId],
      )
    }
    const antes = await pg.query('select id, is_internal from public.newsletter_types where id = any($1::text[])', [ids])
    expect(antes.rows.every((x) => x.is_internal === false)).toBe(true)

    await pg.query(readFileSync(resolve(DIR, ARQUIVO[0]), 'utf8'))

    const depois = await pg.query<{ id: string; is_internal: boolean }>(
      'select id, is_internal from public.newsletter_types where id = any($1::text[])', [ids])
    const por = Object.fromEntries(depois.rows.map((x) => [x.id, x.is_internal]))
    expect(por['test-daily-validation']).toBe(true)
    expect(por['main-x']).toBe(false)
    expect(por['h4t1-novo']).toBe(false)
  })
})
