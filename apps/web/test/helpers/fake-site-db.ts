/**
 * Cliente Supabase em memória que aplica de verdade os filtros sobre as linhas,
 * para provar a separação entre sites nas ações que usam o cliente de serviço.
 */
export type Row = Record<string, unknown>

export function fakeSiteDb(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      const all = (tables[table] ??= [])
      const filters: Array<(r: Row) => boolean> = []
      let patch: Row | null = null
      let inserted: Row | null = null
      let insertError: { code: string; message: string } | null = null

      let selected = false

      const run = () => {
        if (insertError) return { data: null, error: insertError }
        // Como no PostgREST: escrita sem .select() não devolve linhas.
        if (inserted && !selected) return { data: null, error: null }
        if (inserted) return { data: [{ ...inserted }], error: null }
        const rows = all.filter((r) => filters.every((f) => f(r)))
        if (patch) for (const r of rows) Object.assign(r, patch)
        if (patch && !selected) return { data: null, error: null }
        return { data: rows.map((r) => ({ ...r })), error: null, count: rows.length }
      }
      const one = async () => {
        const { data, error } = run()
        return { data: data?.[0] ?? null, error }
      }

      const query = {
        select: () => {
          selected = true
          return query
        },
        order: () => query,
        limit: () => query,
        eq: (col: string, value: unknown) => {
          filters.push((r) => r[col] === value)
          return query
        },
        or: (expr: string) => {
          const parts = expr.split(',').map((p) => p.split('.'))
          if (parts.some(([, op]) => op !== 'eq')) throw new Error(`fake: or(${expr}) não suportado`)
          filters.push((r) => parts.some(([col, , value]) => r[col!] === value))
          return query
        },
        gte: (col: string, value: string) => {
          filters.push((r) => String(r[col]) >= value)
          return query
        },
        lt: (col: string, value: string) => {
          filters.push((r) => String(r[col]) < value)
          return query
        },
        lte: (col: string, value: string) => {
          filters.push((r) => String(r[col]) <= value)
          return query
        },
        is: (col: string, value: unknown) => {
          filters.push((r) => (r[col] ?? null) === value)
          return query
        },
        in: (col: string, values: unknown[]) => {
          filters.push((r) => values.includes(r[col]))
          return query
        },
        not: (col: string, op: string, list: string) => {
          if (op !== 'in') throw new Error(`fake: not.${op} não suportado`)
          const values = list.replace(/[()"]/g, '').split(',')
          filters.push((r) => !values.includes(r[col] as string))
          return query
        },
        update: (values: Row) => {
          patch = values
          return query
        },
        insert: (values: Row | Row[]) => {
          if (Array.isArray(values)) {
            all.push(...values.map((v) => ({ id: crypto.randomUUID(), ...v })))
            return query
          }
          // id e social_posts.idempotency_key são únicos, como no banco.
          const taken = (col: string) => values[col] !== undefined && all.some((r) => r[col] === values[col])
          if (taken('id') || taken('idempotency_key')) {
            insertError = { code: '23505', message: 'duplicate key value violates unique constraint' }
          } else {
            inserted = { id: crypto.randomUUID(), ...values }
            all.push(inserted)
          }
          return query
        },
        maybeSingle: one,
        single: one,
        then: (resolve: (v: unknown) => unknown) => Promise.resolve(run()).then(resolve),
      }
      return query
    },
  }
}
