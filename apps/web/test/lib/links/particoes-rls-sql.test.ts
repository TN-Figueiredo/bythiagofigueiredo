// Sem banco: toda função que cria partição liga o RLS dela (link_clicks_2027_01 nasceu aberta para anon).
import { describe, it, expect } from 'vitest'
import { lerMigrations } from '../../helpers/migrations'

const migs = lerMigrations()
const semComentario = (sql: string) => sql.replace(/--[^\n]*/g, '')

/** A definição vigente (a última, na ordem das migrations) de cada função, pelo nome qualificado. */
function funcoesVigentes(): Map<string, string> {
  const re = /create\s+(?:or\s+replace\s+)?function\s+((?:"?\w+"?\.)?"?\w+"?)\s*\(/gi
  const fora = new Map<string, string>()
  for (const { sql } of migs) {
    const s = semComentario(sql)
    for (const hit of s.matchAll(re)) {
      const resto = s.slice(hit.index)
      const marca = resto.match(/\$[a-z_]*\$/i)
      if (!marca) continue
      const fim = resto.indexOf(marca[0], (marca.index ?? 0) + marca[0].length)
      const nome = (hit[1] ?? '').replace(/"/g, '').toLowerCase()
      fora.set(nome.includes('.') ? nome : `public.${nome}`, resto.slice(0, fim < 0 ? undefined : fim))
    }
  }
  return fora
}

const criam = [...funcoesVigentes()].filter(([, corpo]) => /create\s+table\b[^;]*?\bpartition\s+of\b/i.test(corpo))

describe('partições nascem com RLS (texto das migrations)', () => {
  it('acha as funções conhecidas que criam partição (a varredura não é vazia)', () => {
    expect(criam.map(([n]) => n)).toEqual(expect.arrayContaining([
      'public.create_link_clicks_partition', 'public.create_linktree_events_partition',
      'public.create_monthly_partitions', 'obs_part.criar_particao',
    ]))
  })

  it.each(criam)('%s liga o RLS a cada partição que cria', (_nome, corpo) => {
    const cria = corpo.match(/create\s+table\b[^;]*?\bpartition\s+of\b/gi)?.length ?? 0
    const liga = corpo.match(/enable\s+row\s+level\s+security/gi)?.length ?? 0
    expect(liga).toBeGreaterThanOrEqual(cria)
  })

  it('a migration liga o RLS nas partições já criadas, pelo catálogo', () => {
    const m = migs.find(x => x.arquivo.endsWith('_particoes_com_rls.sql'))
    const laco = semComentario(m?.sql ?? '').match(/do \$\$[\s\S]*?end \$\$;/i)?.[0] ?? ''
    expect(laco).toMatch(/pg_inherits/)
    expect(laco).toMatch(/public\.link_clicks'/)
    expect(laco).toMatch(/public\.linktree_events'/)
    expect(laco).toMatch(/not c\.relrowsecurity/)
    expect(laco).toMatch(/enable row level security/)
  })
})
