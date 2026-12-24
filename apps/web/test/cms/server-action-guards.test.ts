// @vitest-environment node
// Static ratchet: every function exported by a 'use server' module of these
// areas is reachable from the client, so each one has to check access, either
// by calling a known guard or through a delegation declared below.
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { describe, it, expect } from 'vitest'

const ROOT = join(__dirname, '..', '..', 'src', 'app', 'cms', '(authed)')
const AREAS = ['blog', 'newsletters']

const GUARDS = new Set([
  'requireSiteScope',
  'requireEditScope',
  'requireSiteAdminForRow',
  'requireSiteAdminScope',
  'denyUnlessSiteAdmin',
])

// These return the verdict instead of throwing: a call whose result is dropped
// checks nothing.
const RETURNS_VERDICT = new Set(['requireSiteScope', 'requireSiteAdminScope', 'denyUnlessSiteAdmin'])

// Local helpers that wrap a guard; each one is itself checked below.
const HELPERS: Record<string, string[]> = {
  'newsletters/actions.ts': ['requireAdminForEdition', 'editScopeWithAdminFlag'],
}

// Exports that only forward to another guarded action.
const DELEGATIONS: Record<string, { calls: string; target: [string, string] }> = {
  // forwards to the hub action, which calls requireEditScope
  'blog/[id]/edit/actions.ts#searchPipelineItems': {
    calls: 'search',
    target: ['blog/actions.ts', 'searchPipelineItems'],
  },
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [join(dir, e.name)] : [],
  )
}

interface Module {
  exported: Map<string, ts.Node>
  local: Map<string, ts.Node>
  unsupported: string[]
}

function parse(path: string): Module {
  const sf = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true)
  const mod: Module = { exported: new Map(), local: new Map(), unsupported: [] }
  const isExported = (n: ts.Node) =>
    ts.canHaveModifiers(n) && !!ts.getModifiers(n)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)

  for (const st of sf.statements) {
    if (ts.isFunctionDeclaration(st)) {
      const name = st.name?.text ?? 'default'
      mod.local.set(name, st)
      if (isExported(st)) mod.exported.set(name, st)
    } else if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        const name = d.name.getText(sf)
        if (d.initializer) mod.local.set(name, d.initializer)
        if (isExported(st)) mod.exported.set(name, d.initializer ?? d)
      }
    } else if (ts.isExportDeclaration(st) && !st.isTypeOnly) {
      const named = st.exportClause && ts.isNamedExports(st.exportClause) ? st.exportClause.elements : null
      if (!named || named.some((e) => !e.isTypeOnly)) mod.unsupported.push(st.getText(sf))
    } else if (ts.isExportAssignment(st)) {
      mod.unsupported.push(st.getText(sf))
    }
  }
  return mod
}

function calls(node: ts.Node): { name: string; dropped: boolean }[] {
  const found: { name: string; dropped: boolean }[] = []
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
      const up = ts.isAwaitExpression(n.parent) ? n.parent.parent : n.parent
      found.push({ name: n.expression.text, dropped: ts.isExpressionStatement(up) })
    }
    ts.forEachChild(n, visit)
  }
  visit(node)
  return found
}

const modules = new Map<string, Module>(
  AREAS.flatMap((area) => walk(join(ROOT, area)))
    .filter((f) => /^\s*(['"])use server\1/.test(readFileSync(f, 'utf8')))
    .map((f) => [relative(ROOT, f), parse(f)]),
)

function guarded(file: string, node: ts.Node): boolean {
  const helpers = HELPERS[file] ?? []
  return calls(node).some(
    (c) => helpers.includes(c.name) || (GUARDS.has(c.name) && !(c.dropped && RETURNS_VERDICT.has(c.name))),
  )
}

describe("exported functions of 'use server' modules check access", () => {
  it('finds the modules and their exports (guard against a broken walk)', () => {
    expect(modules.size).toBeGreaterThanOrEqual(5)
    expect(modules.get('newsletters/actions.ts')?.exported.size).toBeGreaterThan(20)
  })

  it('uses only export forms this test can follow', () => {
    expect([...modules].flatMap(([file, m]) => m.unsupported.map((u) => `${file}: ${u}`))).toEqual([])
  })

  it('has no exported function without a guard', () => {
    const offenders: string[] = []
    for (const [file, mod] of modules) {
      for (const [name, node] of mod.exported) {
        const key = `${file}#${name}`
        if (!guarded(file, node) && !DELEGATIONS[key]) offenders.push(key)
      }
    }
    expect(offenders).toEqual([])
  })

  it('keeps the declared helpers and delegations honest', () => {
    for (const [file, names] of Object.entries(HELPERS)) {
      for (const name of names) {
        const node = modules.get(file)?.local.get(name)
        expect(node, `${file}#${name} is gone`).toBeDefined()
        expect(
          calls(node!).some((c) => GUARDS.has(c.name)),
          `${file}#${name} calls no guard`,
        ).toBe(true)
      }
    }
    for (const [key, { calls: callee, target }] of Object.entries(DELEGATIONS)) {
      const [file, name] = key.split('#')
      const node = modules.get(file!)?.exported.get(name!)
      expect(node && calls(node).some((c) => c.name === callee), `${key} no longer delegates`).toBe(true)
      const dest = modules.get(target[0])?.exported.get(target[1])
      expect(dest && guarded(target[0], dest), `${key} target is not guarded`).toBe(true)
    }
  })
})
