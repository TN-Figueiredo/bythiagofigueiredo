// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(__dirname, '../../../../src/app')
const editorCss = readFileSync(join(root, 'cms/(authed)/blog/[id]/edit/editor-theme.css'), 'utf8')
const globalsCss = readFileSync(join(root, 'globals.css'), 'utf8')

/** Custom properties of every block whose selector is exactly `selector`. */
function tokens(css: string, selector: string): Record<string, string> {
  const out: Record<string, string> = {}
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  for (const [, sel, body] of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (sel!.trim() !== selector) continue
    for (const [, name, value] of body!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[name!] = value!.trim()
  }
  return out
}

const dark = tokens(editorCss, '.blog-editor')
const light: Record<string, string> = {
  ...tokens(globalsCss, '[data-theme="light"]'),
  ...dark,
  ...tokens(editorCss, '[data-theme="light"] .blog-editor'),
}

function resolve(vars: Record<string, string>, name: string): string {
  const value = vars[name]
  if (!value) throw new Error(`token ausente: ${name}`)
  const ref = /^var\((--[\w-]+)(?:,\s*(.+))?\)$/.exec(value)
  if (!ref) return value
  return vars[ref[1]!] ? resolve(vars, ref[1]!) : ref[2]!
}

function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!m) throw new Error(`cor não é hex: ${hex}`)
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(m[1]!.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

const TEXTS = ['--ed-text', '--ed-text-muted', '--ed-text-dim', '--ed-text-faint']
const BACKGROUNDS = ['--ed-bg', '--ed-elev', '--ed-surface', '--ed-surface-2', '--ed-surface-hover']

/** Token → the literal it replaced; dark theme must stay identical. */
const DARK_LITERALS: Record<string, string> = {
  '--ed-panel-strong': '#e8e6e3',
  '--ed-panel-body': '#d8d6d2',
  '--ed-panel-msg': 'rgba(216, 214, 210, 0.8)',
  '--ed-panel-mini': 'rgba(216, 214, 210, 0.75)',
  '--ed-panel-empty': 'rgba(216, 214, 210, 0.7)',
  '--ed-panel-label': 'rgba(232, 230, 227, 0.55)',
  '--ed-panel-sub': 'rgba(232, 230, 227, 0.5)',
  '--ed-panel-note': 'rgba(232, 230, 227, 0.45)',
  '--ed-panel-note-2': 'rgba(232, 230, 227, 0.42)',
  '--ed-panel-hint': 'rgba(232, 230, 227, 0.4)',
  '--ed-panel-low': '#8a8782',
  '--ed-panel-fix': 'rgba(34, 197, 94, 0.85)',
  '--ed-panel-orange': '#ff8240',
  '--ed-panel-orange-soft': 'rgba(255, 130, 64, 0.8)',
  '--ed-panel-fill-faint': 'rgba(255, 255, 255, 0.02)',
  '--ed-panel-fill': 'rgba(255, 255, 255, 0.04)',
  '--ed-panel-fill-strong': 'rgba(255, 255, 255, 0.06)',
  '--ed-panel-line': 'rgba(255, 255, 255, 0.08)',
  '--ed-panel-line-mid': 'rgba(255, 255, 255, 0.12)',
  '--ed-panel-line-alt': 'rgba(255, 255, 255, 0.14)',
  '--ed-panel-line-hover': 'rgba(255, 255, 255, 0.25)',
  '--ed-ok': '#22c55e',
  '--ed-warn': '#f59e0b',
  '--ed-danger': '#f43f5e',
}

describe('editor do blog: contraste no tema claro', () => {
  it.each(TEXTS.flatMap((t) => BACKGROUNDS.map((b) => [t, b] as const)))('%s sobre %s >= 4,5:1', (t, b) => {
    expect(contrast(resolve(light, t), resolve(light, b))).toBeGreaterThanOrEqual(4.5)
  })

  const panelText = Object.keys(DARK_LITERALS).filter((n) => !/-(fill|line)/.test(n))
  it.each(panelText)('painel %s legível sobre os fundos', (name) => {
    for (const b of BACKGROUNDS) {
      expect(contrast(resolve(light, name), resolve(light, b))).toBeGreaterThanOrEqual(4.5)
    }
  })

  it.each(Object.entries(DARK_LITERALS))('escuro: %s continua %s', (name, literal) => {
    expect(dark[name]).toBe(literal)
  })

  it('painéis não têm cor neutra fixa', () => {
    const panels = editorCss.slice(editorCss.indexOf('/* ---- SEO: auditoria'))
    expect(panels).not.toMatch(/#(e8e6e3|d8d6d2|8a8782|22c55e|f59e0b|f43f5e|ff8240)\b/i)
    expect(panels).not.toMatch(/rgba\((255, 255, 255|232, 230, 227|216, 214, 210)/)
  })
})
