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

const sourceOf = (path: string, src: string) => ts.createSourceFile(path, src, ts.ScriptTarget.Latest, true)

/** The directive is read from the syntax tree: comments before it do not count. */
function isServerModule(src: string): boolean {
  for (const st of sourceOf('x.tsx', src).statements) {
    if (!ts.isExpressionStatement(st) || !ts.isStringLiteral(st.expression)) return false
    if (st.expression.text === 'use server') return true
  }
  return false
}

function parse(path: string, src = readFileSync(path, 'utf8')): Module {
  const sf = sourceOf(path, src)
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

function calls(node: ts.Node): { name: string; call: ts.CallExpression }[] {
  const found: { name: string; call: ts.CallExpression }[] = []
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) found.push({ name: n.expression.text, call: n })
    ts.forEachChild(n, visit)
  }
  visit(node)
  return found
}

/** `a || b || c` as a list; anything else is a single condition. */
function alternatives(e: ts.Expression): ts.Expression[] {
  if (ts.isParenthesizedExpression(e)) return alternatives(e.expression)
  if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.BarBarToken) {
    return [...alternatives(e.left), ...alternatives(e.right)]
  }
  return [e]
}

function exits(st: ts.Statement): boolean {
  if (ts.isBlock(st)) return st.statements.some(exits)
  if (ts.isReturnStatement(st) || ts.isThrowStatement(st)) return true
  if (!ts.isExpressionStatement(st) || !ts.isCallExpression(st.expression)) return false
  return ['redirect', 'notFound'].includes(st.expression.expression.getText())
}

/** `const x = await guard()` followed, in the same block, by an `if` that leaves on refusal. */
function verdictChecked(name: string, call: ts.CallExpression): boolean {
  const decl = ts.isAwaitExpression(call.parent) ? call.parent.parent : undefined
  if (!decl || !ts.isVariableDeclaration(decl) || !ts.isIdentifier(decl.name)) return false
  const statement = decl.parent.parent
  const block = statement.parent
  if (!ts.isVariableStatement(statement) || !(ts.isBlock(block) || ts.isSourceFile(block))) return false
  // denyUnlessSiteAdmin returns the refusal itself; the others return `{ ok }`.
  const refusal = name === 'denyUnlessSiteAdmin' ? decl.name.text : `!${decl.name.text}.ok`
  return block.statements
    .slice(block.statements.indexOf(statement) + 1)
    .some(
      (st) => ts.isIfStatement(st) && alternatives(st.expression).some((c) => c.getText() === refusal) && exits(st.thenStatement),
    )
}

/** A guard call that does check: a returned verdict has to be acted on. */
function checks({ name, call }: { name: string; call: ts.CallExpression }): boolean {
  return GUARDS.has(name) && (!RETURNS_VERDICT.has(name) || verdictChecked(name, call))
}

const modules = new Map<string, Module>(
  AREAS.flatMap((area) => walk(join(ROOT, area)))
    .filter((f) => isServerModule(readFileSync(f, 'utf8')))
    .map((f) => [relative(ROOT, f), parse(f)]),
)

function guarded(file: string, node: ts.Node): boolean {
  const helpers = HELPERS[file] ?? []
  return calls(node).some((c) => helpers.includes(c.name) || checks(c))
}

describe('the checker itself', () => {
  const action = (body: string) =>
    parse('x.ts', `'use server'\nexport async function act() {\n${body}\n}\n`).exported.get('act')!

  it.each([
    'const access = await requireSiteScope(input)\n  return read()',
    'const access = await requireSiteScope(input)\n  const readOnly = !access.ok\n  return read(readOnly)',
    'const access = await requireSiteScope(input)\n  if (!access.ok) log()\n  return read()',
    'const access = await requireSiteScope(input)\n  if (!access.ok && strict) return null\n  return read()',
    'const denied = await denyUnlessSiteAdmin(siteId)\n  return read()',
    'await requireSiteAdminScope(siteId)\n  return read()',
  ])('rejects a verdict that is not acted on: %s', (body) => {
    expect(guarded('x.ts', action(body))).toBe(false)
  })

  it.each([
    "const access = await requireSiteScope(input)\n  if (!access.ok) throw new Error('forbidden')",
    'const access = await requireSiteAdminScope(siteId)\n  if (!id || !access.ok) {\n    return null\n  }',
    'const denied = await denyUnlessSiteAdmin(siteId)\n  if (denied) return denied',
    'await requireEditScope(siteId)\n  return read()',
  ])('accepts a checked guard: %s', (body) => {
    expect(guarded('x.ts', action(body))).toBe(true)
  })

  it('sees the directive after comments', () => {
    expect(isServerModule("// note\n/* block */\n'use server'\nexport async function a() {}")).toBe(true)
    expect(isServerModule("export const s = 'use server'")).toBe(false)
  })
})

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
          calls(node!).some(checks),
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
