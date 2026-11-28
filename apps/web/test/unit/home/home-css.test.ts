import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

const dir = resolve(__dirname, '../../../src/app/(public)/components/home')
const css = readFileSync(resolve(dir, 'home.css'), 'utf8')

/** Corpos das regras cujo seletor (lista separada por vírgula) contém exatamente `sel`. */
function rules(sel: string): string[] {
  const out: string[] = []
  const re = /([^{}]+)\{([^{}]*)\}/g
  let m: RegExpExecArray | null
  while ((m = re.exec(css))) {
    const sels = m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((s) => s.trim())
    if (sels.includes(sel)) out.push(m[2])
  }
  return out
}
const has = (sel: string, decl: RegExp) => rules(sel).some((b) => decl.test(b))

describe('home.css (estático)', () => {
  it('a pasta só tem .tsx e .css (nada de backup do sed)', () => {
    const bad = readdirSync(dir).filter((f) => !/\.(tsx|css)$/.test(f))
    expect(bad).toEqual([])
  })
  it('nenhuma cor literal em arquivo da pasta', () => {
    for (const f of readdirSync(dir)) {
      const src = readFileSync(resolve(dir, f), 'utf8')
      expect(src, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    }
  })
  it('nenhum gradiente usa --pb-cover-* como parada de cor (os tokens já são gradientes)', () => {
    const bad = css.match(/linear-gradient\([^;]*var\(--pb-cover-[^;]*/g)
    expect(bad).toBeNull()
    expect(has('.hm-yt-cover', /background:\s*var\(--pb-cover-2a\)/)).toBe(true)
  })
  it('moldura do retrato: aspect-ratio e fundo de capa (sem buraco)', () => {
    expect(has('.hm-hero-ret', /aspect-ratio/)).toBe(true)
    expect(has('.hm-hero-ret', /background:\s*var\(--pb-cover-/)).toBe(true)
  })
  it('cartão do destaque/blog quebra palavra longa e não estoura a grade', () => {
    expect(has('.hm-card-title', /overflow-wrap:\s*anywhere/)).toBe(true)
    expect(has('.hm-grid2', /min-width:\s*0/)).toBe(true)
    expect(has('.hm-card', /min-width:\s*0/)).toBe(true)
  })
  it('5º polaroid some no celular', () => {
    expect(css).toMatch(/@media \(max-width: 760px\)\s*\{[^@]*\.hm-ig-pola--extra\s*\{\s*display:\s*none/)
  })
  it('letra da capa em Fraunces, não em variável inexistente', () => {
    expect(has('.hm-cover-letter', /var\(--font-fraunces\), Georgia, serif/)).toBe(true)
    expect(css).not.toContain('--font-serif')
  })
  it('impressão: capa sem imagem some, inclusive a do YouTube', () => {
    expect(has('.hm-cover:not(:has(img))', /display:\s*none/)).toBe(true)
    expect(has('.hm-yt-cover:not(:has(img))', /display:\s*none/)).toBe(true)
  })
  it('fecho: mensagens empilhadas na caixa ganham separador; seletor morto saiu', () => {
    expect(has('.hm-form--close .hm-box .on-band.hm-msg:not(:first-child)', /border-top:\s*1px solid var\(--pb-on-btn\)/)).toBe(true)
    expect(css).not.toContain('.hm-form--close .hm-box .hm-msg--err')
  })
  it('seção do Instagram e widget do Turnstile têm regra', () => {
    expect(has('.hm-ig', /padding:\s*56px 0/)).toBe(true)
    expect(has('.hm-widget', /max-width:\s*100%/)).toBe(true)
  })
})
