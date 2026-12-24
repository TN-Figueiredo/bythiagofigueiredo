import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const css = fs.readFileSync(path.resolve(__dirname, '../../src/app/globals.css'), 'utf8')
const printAt = css.indexOf('@media print')
const screenCss = css.slice(0, printAt)
const printCss = css.slice(printAt)

describe('faixa do idioma no globals.css', () => {
  it('define faixa e pílula nos dois temas, antes do bloco de impressão', () => {
    expect(screenCss).toMatch(
      /:root, \[data-theme="dark"\] \{ --pb-strip: rgba\(26,23,20,\.94\); --pb-pill: rgba\(245,239,230,\.08\); \}/,
    )
    expect(screenCss).toMatch(
      /\[data-theme="light"\]\s+\{ --pb-strip: rgba\(247,241,232,\.94\); --pb-pill: rgba\(31,27,23,\.08\); \}/,
    )
  })

  it('na impressão a faixa fica clara', () => {
    expect(printCss).toMatch(/--pb-strip:\s+#ffffff;/)
    expect(printCss).toMatch(/--pb-pill:\s+rgba\(0,0,0,\.06\);/)
  })

  it('no foco o link fica opaco, para o anel não herdar a opacidade', () => {
    expect(css).toContain('.top-strip-bar a:focus-visible { opacity: 1 !important; }')
  })

  it('o contorno de foco é desenhado dentro da faixa, depois da regra global', () => {
    const own = css.indexOf('.top-strip-bar a:focus-visible')
    expect(own).toBeGreaterThan(css.indexOf('\na:focus-visible,'))
    expect(css).toContain('.top-strip-bar a:focus-visible { outline: 2px solid transparent; }')
    expect(css).toMatch(
      /\.top-strip-bar a:focus-visible::after \{\s*content: ''; position: absolute; inset: 7\.25px 2\.5px 8\.25px;\s*border: 2px solid var\(--pb-accent\); border-radius: 999px; pointer-events: none;\s*\}/,
    )
  })
})
