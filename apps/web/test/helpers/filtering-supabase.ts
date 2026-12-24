// In-memory Supabase double that honours the filters of each query, so tests can
// assert on what was read, changed or deleted.
export type Row = Record<string, unknown>

export interface Query {
  table: string
  op: 'select' | 'insert' | 'upsert' | 'update' | 'delete'
  filters: [string, string, unknown][]
}

export function fakeSupabase(tables: Record<string, Row[]>) {
  const queries: Query[] = []
  const rpc: string[] = []

  function from(table: string) {
    const q: Query = { table, op: 'select', filters: [] }
    let payload: Row | undefined
    const rows = () => (tables[table] ??= [])
    // A dotted column reads the embedded row, as in `content_pipeline.site_id`.
    const get = (r: Row, col: string) => col.split('.').reduce<unknown>((v, k) => (v as Row | undefined)?.[k], r) as never
    const match = (r: Row) =>
      q.filters.every(([op, col, val]) => {
        if (op === 'eq') return get(r, col) === val
        if (op === 'in') return (val as unknown[]).includes(get(r, col))
        if (op === 'is') return (get(r, col) ?? null) === val
        if (op === 'gt') return String(get(r, col)) > String(val)
        return true
      })
    const run = (): { data: Row[] | null; error: { code: string; message: string } | null } => {
      queries.push(q)
      if (q.op === 'upsert') {
        rows().push({ ...payload })
        return { data: [payload!], error: null }
      }
      if (q.op === 'insert') {
        const added: Row[] = []
        for (const value of [payload!].flat() as Row[]) {
          if (value.id && rows().some((r) => r.id === value.id)) {
            return { data: null, error: { code: '23505', message: 'duplicate key' } }
          }
          const row = { id: `new-${table}-${rows().length}`, ...value }
          rows().push(row)
          added.push(row)
        }
        return { data: added, error: null }
      }
      const found = rows().filter(match)
      if (q.op === 'update') found.forEach((r) => Object.assign(r, payload))
      if (q.op === 'delete') tables[table] = rows().filter((r) => !found.includes(r))
      return { data: found.map((r) => ({ ...r })), error: null }
    }
    const one = (required: boolean) => {
      const { data, error } = run()
      if (error) return Promise.resolve({ data: null, error })
      const first = data![0] ?? null
      const missing = required && !first ? { code: 'PGRST116', message: 'no rows' } : null
      return Promise.resolve({ data: first, error: missing })
    }
    const chain: Record<string, unknown> = {
      single: () => one(true),
      maybeSingle: () => one(false),
      then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, ko),
    }
    chain.select = () => chain
    for (const m of ['order', 'limit', 'or', 'not', 'lt', 'like', 'ilike', 'range']) chain[m] = () => chain
    for (const op of ['eq', 'in', 'is', 'gt']) {
      chain[op] = (col: string, val: unknown) => {
        q.filters.push([op, col, val])
        return chain
      }
    }
    for (const op of ['insert', 'upsert', 'update'] as const) {
      chain[op] = (value: Row) => {
        q.op = op
        payload = value
        return chain
      }
    }
    chain.delete = () => {
      q.op = 'delete'
      return chain
    }
    return chain
  }

  return {
    client: {
      from,
      rpc: (name: string) => {
        rpc.push(name)
        return Promise.resolve({ data: null, error: null })
      },
    },
    tables,
    queries,
    rpcCalls: rpc,
    writes: () => queries.filter((x) => x.op !== 'select'),
  }
}
