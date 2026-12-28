import { describe, it, expect } from 'vitest'
import ptBR from '../../../src/locales/pt-BR.json'
import en from '../../../src/locales/en.json'

describe('locale keys — nav rename', () => {
  it('pt-BR has nav.blog, not nav.writing', () => {
    const t = ptBR as Record<string, unknown>
    expect(t['nav.blog']).toBe('Blog')
    expect(t['nav.writing']).toBeUndefined()
  })

  it('en has nav.blog, not nav.writing', () => {
    const t = en as Record<string, unknown>
    expect(t['nav.blog']).toBe('Blog')
    expect(t['nav.writing']).toBeUndefined()
  })

  it('neither locale has nav.devSite', () => {
    const tPt = ptBR as Record<string, unknown>
    const tEn = en as Record<string, unknown>
    expect(tPt['nav.devSite']).toBeUndefined()
    expect(tEn['nav.devSite']).toBeUndefined()
  })
})

describe('locale keys — section strings', () => {
  const requiredKeys = [
    'home.stats.subscribers', 'home.stats.posts', 'home.stats.youtube',
    'home.blog.title', 'home.blog.subtitle', 'home.blog.viewAll',
    'home.blog.emptyTitle', 'home.blog.emptyBody',
    'home.youtube.title', 'home.youtube.subtitle', 'home.youtube.viewAll', 'home.youtube.subscribe',
    'home.mostRead.title', 'home.mostRead.subtitle', 'home.tags.title',
    'home.subscribe.headline', 'home.subscribe.subheadline',
    'home.subscribe.nlKicker', 'home.subscribe.nlTitle', 'home.subscribe.nlSubtitle',
    'home.subscribe.ytKicker', 'home.subscribe.ytTitle', 'home.subscribe.ytSubtitle',
  ]

  it.each(requiredKeys)('pt-BR has key "%s"', (key) => {
    expect((ptBR as Record<string, unknown>)[key]).toBeDefined()
  })

  it.each(requiredKeys)('en has key "%s"', (key) => {
    expect((en as Record<string, unknown>)[key]).toBeDefined()
  })
})

describe('locale keys — home.v2', () => {
  const keys = (l: Record<string, unknown>) =>
    Object.keys(l).filter((k) => k.startsWith('home.v2.'))
  const required = [
    'hero.title1', 'hero.title2', 'top.lead', 'portrait.name',
    'videos.title', 'videos.note', 'videos.duration', 'youtube.cta',
    'ig.title', 'ig.cta', 'blog.title', 'blog.all', 'blog.minutes',
    'mail.title', 'mail.titleNoName', 'mail.fine',
    'form.label', 'form.placeholder', 'form.submit', 'form.submitNext',
    'form.sending', 'form.retry', 'form.loading', 'form.noscript',
    'form.success', 'form.resend', 'form.resendIn', 'form.resent',
    'form.resendFailed', 'form.invalidEmail', 'form.networkError',
    'form.verification', 'form.rateLimited', 'form.paused', 'form.loadFailed',
  ].map((k) => `home.v2.${k}`)

  it.each(required)('both locales have "%s"', (key) => {
    expect((ptBR as Record<string, string>)[key]).toBeTruthy()
    expect((en as Record<string, string>)[key]).toBeTruthy()
  })

  it('nenhuma chave home.v2 sobrando (fora do formulário)', () => {
    const used = keys(ptBR).filter((k) => !k.startsWith('home.v2.form.')).sort()
    expect(used).toEqual(required.filter((k) => !k.startsWith('home.v2.form.')).sort())
  })

  it('same key set in both locales', () => {
    expect(keys(ptBR).sort()).toEqual(keys(en).sort())
  })

  it('no banned words in home.v2 values (spec §9)', () => {
    const banned = /sem afiliado|sozinho|quinze dias|two weeks|Caderno de Campo|Field Notes/i
    for (const l of [ptBR, en] as Record<string, string>[]) {
      for (const k of keys(l)) expect(l[k], k).not.toMatch(banned)
    }
  })
})
