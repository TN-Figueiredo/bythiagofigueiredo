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
  it('h1 da home: clamp com teto de 56 px (folga até o polaroid) e widget reserva altura', () => {
    expect(css).toContain('.hm-hero-h1 { font-size: clamp(2.125rem, 4.2vw, 3.5rem); }')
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
  it('contêiner 1120 px e gutter 16 px no celular', () => {
    expect(decls('.hm-wrap')['max-width']).toBe('1120px')
    expect(decls('.hm-wrap', '(max-width: 760px)').padding).toBe('0 16px')
  })
  it('grades e cartões com min-width: 0', () => {
    for (const s of ['.hm-grid2', '.hm-card', '.hm-yt-card', '.hm-yt-link', '.hm-hero-l', '.hm-band-form', '.hm-ig-pola'])
      expect(decls(s)['min-width'], s).toBe('0')
  })
  it('respiros: destaque 72, blog 56/40, YouTube 64; 1 item 40/32', () => {
    expect(decls('.hm-featured').padding).toBe('72px 0 56px')
    expect(decls('.hm-featured:has(.hm-one)').padding).toBe('48px 0 40px')
    expect(decls('.hm-featured', '(max-width: 760px)').padding).toBe('36px 0 32px')
    expect(decls('.hm-blog').padding).toBe('56px 0')
    expect(decls('.hm-blog:has(.hm-one)').padding).toBe('40px 0')
    expect(decls('.hm-blog', '(max-width: 760px)').padding).toBe('40px 0')
    expect(decls('.hm-blog:has(.hm-one)', '(max-width: 760px)').padding).toBe('32px 0')
    expect(decls('.hm-yt').padding).toBe('64px 0')
    expect(decls('.hm-yt', '(max-width: 760px)').padding).toBe('40px 0')
    expect(decls('.hm-ig', '(max-width: 760px)').padding).toBe('40px 0')
  })
  it('polaroids sem sobreposição abaixo de 761 px (sem margem negativa nos .hm-ig-*)', () => {
    root.walkDecls(/^margin/, (d) => {
      const sel = (d.parent as Rule).selector
      if (/\.hm-ig/.test(sel) && !/::?(before|after)/.test(sel)) expect(d.value, sel).not.toMatch(/(^|\s)-\d/)
    })
    expect(decls('.hm-ig-pola', '(max-width: 760px)').width).toBe('calc(50% - 10px)')
    expect(decls('.hm-ig-pola--extra', '(max-width: 760px)').display).toBe('none')
  })
  it('foco: 3px solid --pb-focus; no fecho, outline-color --pb-on-btn', () => {
    expect(decls('.hm-ghost:focus-visible').outline).toBe('3px solid var(--pb-focus)')
    expect(decls('.hm-form--close .hm-ghost:focus-visible')['outline-color']).toBe('var(--pb-on-btn)')
  })
  it('toda classe de home.css começa com .hm-', () => {
    const bad: string[] = []
    root.walkRules((r) => {
      if (r.parent?.type === 'atrule' && /keyframes$/.test((r.parent as AtRule).name)) return
      for (const s of r.selectors) for (const c of s.match(/\.[A-Za-z_][\w-]*/g) ?? [])
        if (!c.startsWith('.hm-') && !['.has-err', '.on-band'].includes(c)) bad.push(`${s} -> ${c}`)
    })
    expect(bad).toEqual([])
  })
  it('Turnstile: sem zoom nem rolagem/corte no widget e nos pais (o tamanho vem do size do render)', () => {
    root.walkDecls('zoom', (d) => expect.fail(`zoom em ${(d.parent as Rule).selector}`))
    root.walkRules((r) => {
      if (!r.selectors.some((s) => /\.hm-(widget|band-form|form)\b/.test(s))) return
      r.walkDecls(/^overflow(-x|-y)?$/, (d) => {
        if (/\.hm-sr\b/.test(r.selector)) return
        expect(d.value, `${r.selector} ${d.prop}`).not.toMatch(/hidden|clip|auto|scroll/)
      })
    })
  })
  it('títulos da home em Fraunces 600 (voz do mockup 01-cheio)', () => {
    const found: Record<string, string> = {}
    root.walkRules((r) => {
      if (inMedia(r) === null && r.selectors.map(bare).join() === '.hm-page h1,.hm-page h2,.hm-page h3') r.walkDecls((x) => { found[x.prop] = bare(x.value) })
    })
    expect(found['font-family']).toMatch(/^var\(--font-fraunces\)/)
    expect(found['font-weight']).toBe('600')
  })
  it('legenda do retrato: cor do papel claro (não troca com o tema) e filhos herdam', () => {
    expect(decls('.hm-hero-side').color).toBe('var(--pb-ink-on-accent)')
    expect(decls('.hm-hero-cap strong').color).toBe('inherit')
    expect(decls('.hm-hero-link').color).toBe('inherit')
  })
  it('fecho: coluna única até 1023 px e o formulário quebra linha em vez de esmagar o campo', () => {
    expect(decls('.hm-band', '(max-width: 1023px)')['grid-template-columns']).toBe('minmax(0, 1fr)')
    expect(decls('.hm-nl')['flex-wrap']).toBe('wrap')
    expect(decls('.hm-band .hm-nl input[type="email"]').flex).toBe('1 1 200px')
  })
})

describe('home.css: consentimento e campo do fecho', () => {
  it('a frase ganha alvo de 44 px no link sem abrir a entrelinha', () => {
    expect(has('.hm-consent a', /padding-block:\s*15px/)).toBe(true)
    expect(has('.hm-consent a', /white-space:\s*nowrap/)).toBe(true)
  })
  it('no fecho usa a cor sobre o botão', () => {
    expect(has('.hm-form--close .hm-consent', /color:\s*var\(--pb-on-btn\)/)).toBe(true)
  })
  it('até 760 px o campo do fecho não estica (flex: none, depois da regra flex de 200px)', () => {
    expect(decls('.hm-band .hm-nl input[type="email"]', '(max-width: 760px)').flex).toBe('none')
  })

  it('order: dentro do form, a frase vai para o fim acima de 760 px e fica no lugar no celular', () => {
    expect(decls('.hm-nl .hm-consent').order).toBe('1')
    expect(decls('.hm-nl .hm-consent', '(max-width: 760px)').order).toBe('0')
  })
})
