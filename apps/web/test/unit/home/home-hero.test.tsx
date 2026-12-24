// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { vi } from 'vitest'
import { HomeSubscribeForm, type FormKey } from '../../../src/app/(public)/components/home/home-subscribe-form'
import ptBr from '../../../src/locales/pt-BR.json'
import { HomeHero } from '../../../src/app/(public)/components/home/home-hero'
import type { HomeNewsletter } from '../../../lib/home/types'

const t: Record<string, string> = {
  'home.v2.hero.title1': 'Construindo em público.',
  'home.v2.hero.title2': 'Aprendendo em voz alta.',
  'home.v2.hero.lead': 'Anoto o que deu certo.',
  'home.v2.hero.fine': '{name}, no seu e-mail. Grátis.',
  'home.v2.portrait.name': 'Thiago Figueiredo',
  'home.v2.portrait.tagline': 'Viagem, idiomas e IA, em público.',
  'home.v2.portrait.latest': 'Última carta, {date}',
  'home.v2.portrait.read': 'Ler a carta',
}

const nl: HomeNewsletter = {
  id: 'n1', slug: 'caderno', name: 'Caderno de Campo', tagline: null, cadence: null, color: '#fff', locale: 'pt-BR',
}

const form = (
  <form data-testid="stub-form">
    <input aria-label="e-mail" />
    <button type="submit">Quero receber</button>
  </form>
)

function setup(over: Partial<React.ComponentProps<typeof HomeHero>> = {}) {
  return render(
    <HomeHero locale="pt-BR" t={t} newsletter={nl} letter={null} form={form} {...over} />,
  )
}

describe('HomeHero', () => {
  it('h1 com as duas frases separadas por <br>', () => {
    const { container } = setup()
    const h1 = container.querySelector('h1')!
    expect(h1.textContent).toBe('Construindo em público.Aprendendo em voz alta.')
    expect(h1.querySelector('br')).not.toBeNull()
    expect(h1.querySelectorAll('.hm-nw')).toHaveLength(2)
  })

  it('ordem no DOM: h1, parágrafo, campo, botão', () => {
    const { container } = setup()
    const seq = container.querySelectorAll('h1, .hm-hero-lead, input, button')
    expect(Array.from(seq).map((e) => e.tagName.toLowerCase())).toEqual(['h1', 'p', 'input', 'button'])
  })

  it('linha miúda usa o nome da newsletter do banco; some sem newsletter', () => {
    const { container, rerender } = setup()
    expect(container.querySelector('.hm-hero-fine')?.textContent).toBe('Caderno de Campo, no seu e-mail. Grátis.')
    rerender(<HomeHero locale="pt-BR" t={t} newsletter={null} letter={null} form={form} />)
    expect(container.querySelector('.hm-hero-fine')).toBeNull()
  })

  it('retrato de /profile.png com dimensão, prioridade e sizes só >= 901; avatar de 56 px', () => {
    const { container } = setup()
    const ret = container.querySelector('.hm-hero-ret img')!
    expect(ret.getAttribute('src')).toContain('profile.png')
    expect(ret.getAttribute('width')).toBe('680')
    expect(ret.getAttribute('height')).toBe('680')
    expect(ret.getAttribute('loading')).not.toBe('lazy') // priority: sem lazy
    expect(ret.getAttribute('sizes')).toMatch(/^\(min-width: 901px\)/)
    expect(ret.getAttribute('alt')).toBe('Thiago Figueiredo')
    const av = container.querySelector('.hm-hero-av')!
    expect(av.getAttribute('width')).toBe('56')
    expect(av.getAttribute('height')).toBe('56')
    expect(av.getAttribute('alt')).toBe('')
    expect(av.getAttribute('loading')).toBe('lazy')
  })

  it('sem carta: legenda com nome e tagline; tagline vazia não renderiza', () => {
    const { container, rerender } = setup()
    const cap = container.querySelector('.hm-hero-cap')!
    expect(cap.querySelector('strong')?.textContent).toBe('Thiago Figueiredo')
    expect(cap.textContent).toContain('Viagem, idiomas e IA, em público.')
    expect(container.querySelector('.hm-hero-link')).toBeNull()
    rerender(<HomeHero locale="pt-BR" t={{ ...t, 'home.v2.portrait.tagline': '' }} newsletter={nl} letter={null} form={form} />)
    expect(container.querySelector('.hm-hero-tagline')).toBeNull()
    expect(container.querySelector('.hm-hero-cap strong')?.textContent).toBe('Thiago Figueiredo')
  })

  it('com carta: data no fuso de São Paulo, título e link do arquivo', () => {
    const { container } = setup({ letter: { id: 'ed-9', subject: 'Carta de dezembro', sentAt: '2026-12-11T01:30:00Z' } })
    const cap = container.querySelector('.hm-hero-cap')!
    expect(cap.textContent).toContain('Última carta, 10 dez. 2026')
    expect(cap.textContent).toContain('Carta de dezembro')
    const a = container.querySelector('a.hm-hero-link')!
    expect(a.getAttribute('href')).toBe('/pt/newsletter/archive/ed-9')
    expect(a.textContent).toBe('Ler a carta')
    expect(container.querySelector('.hm-hero-tagline')).toBeNull()
  })

  it('link em EN sem prefixo', () => {
    const { container } = setup({ locale: 'en', letter: { id: 'ed-9', subject: 'x', sentAt: '2026-12-11T12:00:00Z' } })
    expect(container.querySelector('a.hm-hero-link')?.getAttribute('href')).toBe('/newsletter/archive/ed-9')
  })

  it('nome da newsletter com $& ou $\' não vira padrão de substituição', () => {
    const { container } = setup({ newsletter: { ...nl, name: "A$&B$'C" } })
    expect(container.querySelector('.hm-hero-fine')?.textContent).toContain("A$&B$'C")
  })

  it('data inválida: legenda sem a data, sem "Invalid Date"', () => {
    const { container } = setup({ letter: { id: 'ed-9', subject: 'Carta', sentAt: 'lixo' } })
    const cap = container.querySelector('.hm-hero-cap')!
    expect(cap.textContent).toContain('Última carta')
    expect(cap.textContent).not.toMatch(/Invalid|\{date\}|,\s*$/)
  })

  it('texto longo sem espaço: título e nome da newsletter ficam em elementos que quebram', () => {
    const long = 'A'.repeat(200)
    const { container } = setup({
      newsletter: { ...nl, name: long },
      letter: { id: 'ed-9', subject: long, sentAt: '2026-12-11T12:00:00Z' },
    })
    const title = container.querySelector('.hm-hero-letter-title')!
    expect(title.textContent).toBe(long)
    expect(container.querySelector('.hm-hero-fine')?.textContent).toContain(long)
    // a regra de quebra mora em home.css (overflow-wrap:anywhere) para estas classes
    const css = require('node:fs').readFileSync(
      require('node:path').resolve(__dirname, '../../../src/app/(public)/components/home/home.css'), 'utf8')
    for (const cls of ['.hm-hero-letter-title', '.hm-hero-fine']) {
      const rule = css.split('}').find((r: string) => r.includes(cls + ' ') || r.includes(cls + '{') || r.includes(cls + ','))
      expect(rule, cls).toMatch(/overflow-wrap:\s*anywhere/)
    }
  })
})

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn() }),
}))
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }))

describe('HomeHero com o formulário real no slot (T14)', () => {
  // o jsdom não tem matchMedia; o formulário o usa para pôr a frase de consentimento no lugar
  window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia

  it('ordem de Tab: h1, parágrafo, e-mail, botão, antes da linha miúda', () => {
    const fm = Object.fromEntries(
      Object.entries(ptBr as Record<string, string>)
        .filter(([k]) => k.startsWith('home.v2.form.'))
        .map(([k, v]) => [k.replace('home.v2.form.', ''), v]),
    ) as Record<FormKey, string>
    const real = (
      <HomeSubscribeForm variant="hero" locale="pt-BR" newsletterId="n1" status="ready"
        hasSentLetter={false} action={async () => ({ success: true })} t={fm}
        consent={{ text: 'Aceita a Política.', linkLabel: 'Política', href: '/pt/privacy' }} />
    )
    const { container } = setup({ form: real })
    const seq = container.querySelectorAll('h1, .hm-hero-lead, input:not([type="hidden"]), button, .hm-hero-fine')
    expect(Array.from(seq).map((e) => e.tagName.toLowerCase() + (e.classList.contains('hm-hero-fine') ? '.fine' : '')))
      .toEqual(['h1', 'p', 'input', 'button', 'p.fine'])
    expect(container.querySelector('.hm-hero-l .hm-form--hero')).not.toBeNull()
  })
})
