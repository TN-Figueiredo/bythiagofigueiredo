import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const css = readFileSync(resolve(__dirname, '../../../src/app/globals.css'), 'utf8')

function block(start: RegExp): string {
  const m = start.exec(css)
  if (!m) throw new Error(`bloco não achado: ${start}`)
  let i = css.indexOf('{', m.index)
  const from = i
  let depth = 0
  for (; i < css.length; i++) {
    if (css[i] === '{') depth++
    else if (css[i] === '}' && --depth === 0) break
  }
  return css.slice(from, i)
}

const dark = block(/^\[data-theme="dark"\]\s*\{/m)
const light = block(/^\[data-theme="light"\]\s*\{/m)
const print = block(/^@media print\s*\{/m)
const rootScale = block(/^:root\s*\{\s*\n\s*--pb-f1/m)

const themed = [
  'accent-text', 'band', 'on-btn', 'yt-solid', 'focus', 'field', 'ok', 'err', 'ig', 'on-ig',
  'paper-mu', 'polaroid', 'surf-yt', 'on-yt', 'on-mark', 'scrim',
  'tape-photo',
]

function get(b: string, name: string): string | undefined {
  const m = new RegExp(`--pb-${name}:\\s*([^;]+);`).exec(b)
  return m?.[1].trim()
}

function lin(c: number) {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}
function lum(hex: string) {
  const h = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}
export function contrast(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}

// resolve var(--pb-x) um nível para o tema dado
function hexOf(b: string, name: string): string {
  let v = get(b, name)
  const ref = v && /^var\(--pb-([a-z0-9-]+)\)$/.exec(v)
  if (ref) v = get(b, ref[1])
  if (!v || !/^#[0-9a-fA-F]{6}$/.test(v)) throw new Error(`${name} não é hex: ${v}`)
  return v
}

describe('tokens --pb-* da home', () => {
  it.each(themed)('--pb-%s definido nos temas escuro e claro', (n) => {
    expect(get(dark, n), `escuro ${n}`).toBeTruthy()
    expect(get(light, n), `claro ${n}`).toBeTruthy()
  })

  it('print: os 4 tokens redefinidos para o papel', () => {
    expect(get(print, 'accent-text')).toBe('#1a1a1a')
    expect(get(print, 'surf-yt')).toBe('#ffffff')
    expect(get(print, 'polaroid')).toBe('#ffffff')
    expect(get(print, 'field')).toBe('#666666')
  })

  it('capas e letra da capa: invariantes do mockup 01-cheio.html', () => {
    expect(get(rootScale, 'cover-1a')).toBe('linear-gradient(135deg, #6B2C0C, #B84D14 60%, #FF8240)')
    expect(get(rootScale, 'cover-1b')).toBe('linear-gradient(135deg, #3B1E0F, #8A5A2B 60%, #E8B872)')
    expect(get(rootScale, 'cover-2a')).toBe('linear-gradient(135deg, #1F2A30, #3FA9C0 140%)')
    expect(get(rootScale, 'cover-2b')).toBe('linear-gradient(135deg, #2A1F33, #A77CE8 150%)')
    expect(get(rootScale, 'cover-2c')).toBe('linear-gradient(135deg, #33261B, #E8823C 150%)')
    expect(get(rootScale, 'on-cover')).toBe('#FFF4ED')
  })

  it('escala de tipo --pb-f1..f6', () => {
    for (let i = 1; i <= 6; i++) expect(get(rootScale, `f${i}`), `f${i}`).toBeTruthy()
    expect(get(rootScale, 'f1')).toBe('13px')
    expect(get(rootScale, 'f6')).toBe('clamp(2.25rem, 5.4vw + .6rem, 3.75rem)')
  })

  it('sem color-mix nos tokens novos', () => {
    for (const n of themed) {
      expect(get(dark, n) ?? '').not.toContain('color-mix')
      expect(get(light, n) ?? '').not.toContain('color-mix')
    }
  })

  it('contraste WCAG dos pares fixos', () => {
    expect(contrast(hexOf(light, 'accent-text'), hexOf(light, 'surf-yt'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(hexOf(dark, 'on-btn'), hexOf(dark, 'band'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(hexOf(light, 'on-btn'), hexOf(light, 'band'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(hexOf(dark, 'on-yt'), hexOf(dark, 'yt-solid'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(hexOf(light, 'on-yt'), hexOf(light, 'yt-solid'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(get(rootScale, 'on-cover')!, '#B84D14')).toBeGreaterThanOrEqual(4.5)
    for (const [t, b] of [[dark, 'escuro'], [light, 'claro']] as const) {
      for (const base of ['bg', 'paper']) {
        expect(contrast(hexOf(t, 'ok'), hexOf(t, base)), `ok/${base} ${b}`).toBeGreaterThanOrEqual(4.5)
        expect(contrast(hexOf(t, 'err'), hexOf(t, base)), `err/${base} ${b}`).toBeGreaterThanOrEqual(4.5)
      }
      expect(contrast(hexOf(t, 'on-mark'), hexOf(t, 'marker')), `on-mark ${b}`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(hexOf(t, 'on-ig'), hexOf(t, 'ig')), `on-ig ${b}`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(hexOf(t, 'focus'), hexOf(t, 'bg')), `focus ${b}`).toBeGreaterThanOrEqual(3)
      expect(contrast(hexOf(t, 'field'), hexOf(t, 'bg')), `field/bg ${b}`).toBeGreaterThanOrEqual(3)
      expect(contrast(hexOf(t, 'field'), hexOf(t, 'paper')), `field/paper ${b}`).toBeGreaterThanOrEqual(3)
    }
  })
})
