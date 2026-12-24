// `tracked_links` fake that refuses what the real table refuses: a row without
// `code`, a repeated (site_id, code) and an ON CONFLICT target with no unique index.
export type TrackedRow = Record<string, unknown>

export interface FakeTrackedLinks {
  rows: TrackedRow[]
  /** Errors returned by the next inserts, in order. */
  insertErrors: Array<{ code: string; message: string }>
  selectError: { code: string; message: string } | null
  insertCalls: number
  from: () => unknown
}

export function fakeTrackedLinks(): FakeTrackedLinks {
  const fake: FakeTrackedLinks = {
    rows: [],
    insertErrors: [],
    selectError: null,
    insertCalls: 0,
    from: () => {
      const filters: Array<(row: TrackedRow) => boolean> = []
      let outcome: (() => unknown) | null = null
      const select = () => {
        if (fake.selectError) return { data: null, error: fake.selectError }
        return { data: fake.rows.filter((row) => filters.every((f) => f(row))), error: null }
      }
      const chain: Record<string, unknown> = {
        select: () => chain,
        order: () => chain,
        eq: (column: string, value: unknown) => (filters.push((r) => r[column] === value), chain),
        is: (column: string, value: unknown) => (filters.push((r) => (r[column] ?? null) === value), chain),
        in: (column: string, values: unknown[]) => (filters.push((r) => values.includes(r[column])), chain),
        contains: (column: string, values: unknown[]) =>
          (filters.push((r) => values.every((v) => ((r[column] as unknown[] | undefined) ?? []).includes(v))), chain),
        insert: (row: TrackedRow) => {
          outcome = () => {
            fake.insertCalls++
            const forced = fake.insertErrors.shift()
            if (forced) return { data: null, error: forced }
            if (!row.code) return { data: null, error: { code: '23502', message: 'null value in column "code"' } }
            if (fake.rows.some((r) => r.site_id === row.site_id && r.code === row.code)) {
              return { data: null, error: { code: '23505', message: 'duplicate key' } }
            }
            fake.rows.push({ active: true, ...row })
            return { data: null, error: null }
          }
          return chain
        },
        upsert: () => {
          outcome = () => ({ data: null, error: { code: '42P10', message: 'no unique constraint matching ON CONFLICT' } })
          return chain
        },
        then: (resolve: (v: unknown) => void) => resolve((outcome ?? select)()),
      }
      return chain
    },
  }
  return fake
}
