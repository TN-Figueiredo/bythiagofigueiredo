import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import postcss, { type Root, type Rule, type AtRule } from 'postcss'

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
  })
  it('5º polaroid some no celular', () => {
    expect(css).toMatch(/@media \(max-width:760px\)\s*\{[^@]*\.hm-ig-pola--extra\s*\{\s*display:\s*none/)
  })
  it('impressão: miniatura sem imagem some', () => {
    expect(has('.hm-thumb:not(:has(img))', /display:\s*none/)).toBe(true)
    expect(css).toMatch(/@media print\s*\{\s*\.hm-thumb:not\(:has\(img\)\)\s*\{\s*display:\s*none/)
  })
  it('polaroid, folha do blog e faixa de e-mail do mural; widget do Turnstile com regra', () => {
    expect(has('.hm-ig-pola', /flex:\s*0 1 218px/)).toBe(true)
    expect(has('.hm-post', /linear-gradient\(var\(--pb-tapeR\),var\(--pb-tapeR\)\)/)).toBe(true)
    expect(has('#carta', /scroll-margin-top:\s*130px/)).toBe(true)
    expect(css).toContain('[data-theme=dark] :is(.hm-frame,.hm-post,.hm-mail)')
    expect(has('.hm-widget', /max-width:\s*100%/)).toBe(true)
  })
  it('widget reserva altura', () => {
    expect(has(".hm-widget[data-size='normal']", /min-height:\s*65px/)).toBe(true)
    expect(has(".hm-widget[data-size='compact']", /min-height:\s*140px/)).toBe(true)
  })
})

// ─── T14: ritmo, H7 e responsivo (lido com o parser postcss; nada de regex sobre o texto) ───
const root: Root = postcss.parse(css)
const bare = (s: string) => s.replace(/\s+/g, ' ').trim()
const inMedia = (r: Rule): string | null => {
  let p = r.parent
  while (p && p.type !== 'root') {
    if (p.type === 'atrule' && (p as AtRule).name === 'media') return bare((p as AtRule).params)
    p = p.parent
  }
  return null
}
/** Declarações de `sel` (seletor exato numa lista) dentro de `media` (null = fora de @media). */
function decls(sel: string, media: string | null = null): Record<string, string> {
  const out: Record<string, string> = {}
  root.walkRules((r) => {
    if (inMedia(r) !== media) return
    if (!r.selectors.map(bare).includes(sel)) return
    r.walkDecls((d) => { out[d.prop] = bare(d.value) })
  })
  return out
}

describe('home.css T14 (parser postcss)', () => {
  it('nenhum overflow-x: hidden em body/html', () => {
    root.walkRules((r) => {
      if (r.selectors.some((s) => /(^|[\s>+~,])(body|html)\b/.test(s))) {
        r.walkDecls('overflow-x', (d) => expect(d.value, r.selector).not.toMatch(/hidden|clip/))
      }
    })
  })
  it('nenhuma largura fixa > 320 px fora de @media (min-width)', () => {
    const bad: string[] = []
    root.walkDecls(/^(width|min-width)$/, (d) => {
      const m = /^(\d+(?:\.\d+)?)px$/.exec(d.value.trim())
      if (!m || Number(m[1]) <= 320) return
      const med = d.parent?.type === 'rule' ? inMedia(d.parent as Rule) : null
      if (!med || !/min-width/.test(med)) bad.push(`${(d.parent as Rule).selector} ${d.prop}:${d.value}`)
    })
    expect(bad).toEqual([])
  })
  it('contêiner 1180 px e gutter 16 px no celular', () => {
    expect(decls('.hm-page')['--w']).toBe('1180px')
    expect(decls('.hm-sec')['max-width']).toBe('var(--w)')
    expect(decls('.hm-sec', '(max-width:760px)')['padding-left']).toBe('16px')
  })
  it('grades e cartões com min-width: 0', () => {
    for (const s of ['.hm-frame', '.hm-body', '.hm-post', '.hm-ig-pola', '.hm-mail .hm-form'])
      expect(decls(s)['min-width'], s).toBe('0')
  })
  it('polaroids sem sobreposição abaixo de 761 px (sem margem negativa nos .hm-ig-*)', () => {
    root.walkDecls(/^margin/, (d) => {
      const sel = (d.parent as Rule).selector
      if (/\.hm-ig/.test(sel) && !/::?(before|after)/.test(sel)) expect(d.value, sel).not.toMatch(/(^|\s)-\d/)
    })
    expect(decls('.hm-ig-polas', '(max-width:760px)')['grid-template-columns']).toBe('repeat(2,minmax(0,1fr))')
    expect(decls('.hm-ig-pola--extra', '(max-width:760px)').display).toBe('none')
  })
  it('foco: 3px solid --pb-focus', () => {
    for (const s of ['.hm-ghost:focus-visible', '.hm-more:focus-visible'])
      expect(decls(s).outline, s).toBe('3px solid var(--pb-focus)')
  })
  it('toda classe de home.css começa com .hm-', () => {
    const bad: string[] = []
    root.walkRules((r) => {
      if (r.parent?.type === 'atrule' && /keyframes$/.test((r.parent as AtRule).name)) return
      for (const s of r.selectors) for (const c of s.match(/\.[A-Za-z_][\w-]*/g) ?? [])
        if (!c.startsWith('.hm-') && c !== '.has-err') bad.push(`${s} -> ${c}`)
    })
    expect(bad).toEqual([])
  })
  it('Turnstile: sem zoom nem rolagem/corte no widget e nos pais (o tamanho vem do size do render)', () => {
    root.walkDecls('zoom', (d) => expect.fail(`zoom em ${(d.parent as Rule).selector}`))
    root.walkRules((r) => {
      if (!r.selectors.some((s) => /\.hm-(widget|mail|form)\b/.test(s))) return
      r.walkDecls(/^overflow(-x|-y)?$/, (d) => {
        if (/\.hm-sr\b/.test(r.selector)) return
        expect(d.value, `${r.selector} ${d.prop}`).not.toMatch(/hidden|clip|auto|scroll/)
      })
    })
  })
  it('títulos da home em Fraunces 600, numa regra só', () => {
    const d = decls('.hm-top h1')
    expect(d['font-family']).toBe('var(--ser)')
    expect(d['font-weight']).toBe('600')
    for (const s of ['.hm-head h2', '.hm-frame h3', '.hm-post h3', '.hm-mail h2']) expect(decls(s)['font-family'], s).toBe('var(--ser)')
    expect(decls('.hm-page h1')).toEqual({})
  })
  it('cabeçalho de seção: nada da regra antiga por cima do desenho', () => {
    expect(decls('.hm-head')).toEqual({ display: 'flex', 'align-items': 'baseline', 'flex-wrap': 'wrap', gap: '4px 16px', 'margin-bottom': '26px' })
    expect(decls('.hm-head h2')['font-size']).toBe('28px')
    expect(decls('.hm-head h2', '(max-width:760px)')['font-size']).toBe('20px')
    expect(decls('.hm-meta')).toEqual({})
  })
  it('o campo quebra linha em vez de ser esmagado', () => {
    expect(decls('.hm-nl')['flex-wrap']).toBe('wrap')
  })
})

describe('home.css × .tsx: nada sobrando', () => {
  const inCss = new Set<string>()
  root.walkRules((r) => {
    for (const s of r.selectors) for (const c of s.match(/\.hm-[\w-]+/g) ?? []) inCss.add(c.slice(1))
  })
  const inTsx = new Set<string>()
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.tsx'))) {
    // ids e referências a ids também começam com hm-, mas não são classes
    const src = readFileSync(resolve(dir, f), 'utf8').replace(/\b(id|aria-labelledby)="[^"]*"/g, '')
    for (const c of src.match(/(?<![\w-])hm-[\w-]+/g) ?? []) inTsx.add(c)
  }
  it('toda classe do CSS aparece em algum .tsx da pasta', () => {
    expect([...inCss].filter((c) => !inTsx.has(c))).toEqual([])
  })
  it('toda classe dos .tsx existe no CSS', () => {
    expect([...inTsx].filter((c) => !inCss.has(c))).toEqual([])
  })
})
