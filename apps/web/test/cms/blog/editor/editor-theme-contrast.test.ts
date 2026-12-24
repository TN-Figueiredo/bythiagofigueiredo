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

/** `rgba(...)` painted over an opaque hex background, as hex. */
function composite(rgba: string, bg: string): string {
  const m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(rgba)
  if (!m) throw new Error(`cor não é rgba: ${rgba}`)
  const alpha = Number(m[4])
  return `#${[0, 1, 2]
    .map((i) => {
      const under = parseInt(bg.slice(1 + i * 2, 3 + i * 2), 16)
      return Math.round(Number(m[i + 1]) * alpha + under * (1 - alpha))
        .toString(16)
        .padStart(2, '0')
    })
    .join('')}`
}

/** Value of `prop` in the light-only rule `[data-theme="light"] .blog-editor <selector>`. */
function lightDecl(selector: string, prop: string): string | undefined {
  const clean = editorCss.replace(/\/\*[\s\S]*?\*\//g, '')
  for (const [, sel, body] of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (sel!.trim() !== `[data-theme="light"] .blog-editor ${selector}`) continue
    const m = new RegExp(`(?<![-\\w])${prop}\\s*:\\s*([^;!}]+)`).exec(body!)
    if (m) return m[1]!.trim()
  }
  return undefined
}

/** A CSS color value as hex, following `var(--x)` through the light tokens. */
function hex(value: string): string {
  const ref = /^var\((--[\w-]+)\)$/.exec(value)
  return ref ? resolve(light, `--ed-${ref[1]!.slice(2)}`) : value
}

/** `selector => color` of every text color declared in the panels section. */
function panelColors(): string[] {
  const section = editorCss.slice(editorCss.indexOf('/* ---- SEO: auditoria')).replace(/\/\*[\s\S]*?\*\//g, '')
  const out: string[] = []
  for (const [, sel, body] of section.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const [, value] of body!.matchAll(/(?<![-\w])color\s*:\s*([^;}]+)/g)) out.push(`${sel!.trim()} => ${value!.trim()}`)
  }
  return out
}

/** Which token each panel text uses: a swap changes the dark theme too. */
const PANEL_COLORS = [
  '.seo-audit .sa-score.ok => var(--ok)',
  '.seo-audit .sa-score.warn => var(--warn)',
  '.seo-audit .sa-score.bad => var(--danger)',
  '.seo-audit .sa-kick => var(--ed-panel-strong)',
  '.seo-audit .sa-sub => var(--ed-panel-sub)',
  '.seo-audit .sev-critical .sa-sev, .seo-audit .sev-high .sa-sev => var(--danger)',
  '.seo-audit .sev-medium .sa-sev => var(--warn)',
  '.seo-audit .sev-low .sa-sev => var(--ed-panel-low)',
  '.seo-audit .sa-check => var(--ed-panel-body)',
  '.seo-audit .sa-msg => var(--ed-panel-msg)',
  '.seo-audit .sa-fix => var(--ed-panel-fix)',
  '.seo-audit .sa-empty p => var(--ed-panel-empty)',
  '.ss-title => var(--ed-panel-strong)',
  '.ss-why => var(--ed-panel-sub)',
  '.ss-use => var(--ed-panel-orange)',
  '.ss-use.alt => var(--ed-panel-msg)',
  '.prompt-card .pc-head => var(--ed-panel-orange-soft)',
  '.prompt-card .pc-copy, .pc-mini .pc-copy => var(--ed-panel-orange)',
  '.prompt-card .pc-text => var(--ed-panel-body)',
  '.prompt-card .pc-hint => var(--ed-panel-hint)',
  '.pc-mini .pc-mini-text => var(--ed-panel-mini)',
  '.idea-direction .id-kick => var(--danger)',
  '.idea-direction .id-sub => var(--ed-panel-note)',
  '.idea-direction .id-body => var(--ed-panel-strong)',
  ".idea-direction .id-body[data-empty='true'] => var(--ed-panel-hint)",
  '.idea-alts .ia-kick => var(--ed-panel-label)',
  '.idea-alts .ia-empty => var(--ed-panel-hint)',
  '.idea-alts .ia-alt => var(--ed-panel-body)',
  '.draft-chooser .dch-blank => var(--ed-panel-body)',
  '.draft-chooser .dch-sub => var(--ed-panel-note-2)',
]

describe('editor do blog: contraste no tema claro', () => {
  it('o corpo do texto do editor usa a cor do tema claro', () => {
    expect(editorCss).toMatch(
      /^\[data-theme="light"\] \.blog-editor \.newsletter-editor \{[^}]*(?<![-\w])color: var\(--text\) !important;/m,
    )
  })

  it.each(['--ed-c-links', '--ed-c-pipeline'])('%s legível sobre os fundos e sobre o próprio tingido', (name) => {
    for (const b of BACKGROUNDS) {
      const bg = resolve(light, b)
      expect(contrast(resolve(light, name), bg)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(resolve(light, name), composite(resolve(light, `${name}-s`), bg))).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('o selo da nota de SEO não perde contraste por opacidade no claro', () => {
    expect(editorCss).toMatch(/^\[data-theme="light"\] \.blog-editor \.sa-grade \{ opacity: 1; \}/m)
  })

  /* fundo real do canvas: --ed-bg, com o degradê começando em --ed-elev */
  const CANVAS = ['--ed-bg', '--ed-elev']

  it.each(CANVAS)('"Type / for commands" (opacity-50 no componente) >= 4,5:1 sobre %s', (b) => {
    const bg = resolve(light, b)
    const opacity = Number(lightDecl('.newsletter-editor > div.sticky .opacity-50', 'opacity') ?? '0.5')
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(resolve(light, '--ed-text-dim').slice(i, i + 2), 16))
    expect(contrast(composite(`rgba(${r}, ${g}, ${bl}, ${opacity})`, bg), bg)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(CANVAS)('contador de palavras da barra (#6b7280 no componente) >= 4,5:1 sobre %s', (b) => {
    const color = lightDecl('.newsletter-editor > .flex > span.tabular-nums', 'color') ?? '#6b7280'
    expect(contrast(hex(color), resolve(light, b))).toBeGreaterThanOrEqual(4.5)
  })

  it.each(CANVAS)('.id-sub >= 4,5:1 sobre o tingido de .idea-direction em %s', (b) => {
    const tint = /\.idea-direction \{[^}]*background: (rgba\([^)]+\))/.exec(editorCss)![1]!
    const color = lightDecl('.idea-direction .id-sub', 'color') ?? 'var(--text-dim)'
    expect(contrast(hex(color), composite(tint, resolve(light, b)))).toBeGreaterThanOrEqual(4.5)
  })

  it('cada texto dos painéis usa o seu token', () => {
    expect(panelColors()).toEqual(PANEL_COLORS)
  })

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
