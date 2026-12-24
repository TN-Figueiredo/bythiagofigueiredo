// @vitest-environment node
// Guardião: nenhuma rota compara o header com `Bearer ${X}` sem exigir que X exista.
// Ausente, a variável vira o texto "Bearer undefined", que qualquer um manda.
// Para cron, usar `isCronAuthorized` (src/lib/cron/auth.ts).
import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const APPS = join(__dirname, '..', '..', '..')
const ROOTS = ['web/src', 'web/lib', 'api/src']

const TEMPLATE = '`Bearer \\$\\{\\s*([^}]+?)\\s*\\}`'
const COMPARACOES = [
  new RegExp(`[!=]==?\\s*${TEMPLATE}`, 'g'),
  new RegExp(`${TEMPLATE}\\s*[!=]==?`, 'g'),
  new RegExp(`Buffer\\.from\\(\\s*${TEMPLATE}`, 'g'),
]

export function semGuarda(fonte: string): string[] {
  const achados: string[] = []
  for (const re of COMPARACOES) {
    for (const m of fonte.matchAll(re)) {
      const nome = m[1]!
      const guardado = !nome.startsWith('process.env') && new RegExp(`!${nome.replace(/[^\w]/g, '\\$&')}\\b`).test(fonte)
      if (!guardado) achados.push(nome)
    }
  }
  return achados
}

function arquivos(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return e.name === '__tests__' || e.name === 'node_modules' ? [] : arquivos(p)
    return /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : []
  })
}

describe('guardião de autorização por Bearer', () => {
  it('reconhece o padrão inseguro e aceita o guardado', () => {
    expect(semGuarda('if (h !== `Bearer ${process.env.CRON_SECRET}`) {}')).toHaveLength(1)
    expect(semGuarda('const s = process.env.X\nif (h !== `Bearer ${s}`) {}')).toHaveLength(1)
    expect(semGuarda('const s = process.env.X\nif (!s || h !== `Bearer ${s}`) {}')).toHaveLength(0)
    expect(semGuarda('fetch(u, { headers: { Authorization: `Bearer ${token}` } })')).toHaveLength(0)
  })

  it('não há comparação sem guarda no web nem na api', () => {
    const todos = ROOTS.flatMap((r) => arquivos(join(APPS, r)))
    expect(todos.length).toBeGreaterThan(100)
    const ruins = todos
      .filter((f) => semGuarda(readFileSync(f, 'utf8')).length > 0)
      .map((f) => relative(APPS, f))
    expect(ruins).toEqual([])
  })

  it('toda rota de cron tem autorização reconhecida', () => {
    const rotas = arquivos(join(APPS, 'web/src/app/api/cron')).filter((f) => /\/route\.tsx?$/.test(f))
    expect(rotas.length).toBeGreaterThan(40)
    const sem = rotas.filter((f) => {
      const s = readFileSync(f, 'utf8')
      return !/if \(!isCronAuthorized\(req\)\)/.test(s) && !/!(secret|expected)\b/.test(s)
    })
    expect(sem.map((f) => relative(APPS, f))).toEqual([])
  })
})
