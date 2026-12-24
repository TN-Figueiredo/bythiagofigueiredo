import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToString } from 'react-dom/server'
import type { HomePost, HomeVideo, HomeChannel, HomeNewsletter, HomeInstagramPost } from '../../../lib/home/types'

const m = vi.hoisted(() => ({
  getFeaturedPost: vi.fn(),
  getLatestPosts: vi.fn(),
  getHomeNewsletters: vi.fn(),
  getHomeChannels: vi.fn(),
  getWeeklyPick: vi.fn(),
  getHomeVideos: vi.fn(),
  getHomeInstagram: vi.fn(),
  getLatestPublicEdition: vi.fn(),
}))

vi.mock('../../../lib/home/queries', () => ({
  getFeaturedPost: m.getFeaturedPost,
  getLatestPosts: m.getLatestPosts,
  getHomeChannels: m.getHomeChannels,
  getWeeklyPick: m.getWeeklyPick,
  getHomeVideos: m.getHomeVideos,
}))
vi.mock('../../../lib/home/instagram', () => ({ getHomeInstagram: m.getHomeInstagram }))
vi.mock('../../../lib/home/last-letter', async () => {
  const real = await vi.importActual<typeof import('../../../lib/home/last-letter')>('../../../lib/home/last-letter')
  return { ...real, getHomeNewsletters: m.getHomeNewsletters, getLatestPublicEdition: m.getLatestPublicEdition }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn(), captureException: vi.fn() }))

import { HomePage } from '../../../src/app/(public)/components/home/home-page'

const iso = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()
const post = (i: number): HomePost => ({
  id: `p${i}`, slug: `post-${i}`, locale: 'pt-BR', title: `Post ${i}`, excerpt: 'resumo', publishedAt: iso(i),
  category: null, readingTimeMin: 3, coverImageUrl: null, isFeatured: i === 0, tagName: null, tagBadge: null,
  tagColor: null, tagColorDark: null,
})
const video = (i: number): HomeVideo => ({
  id: `v${i}`, locale: 'pt-BR', title: `Video ${i}`, description: '', thumbnailUrl: null, duration: '10:00',
  viewCount: 1, publishedAt: iso(i), categoryName: null, categoryColor: null, youtubeUrl: `https://youtu.be/${i}`,
  channelHandle: '@canal', youtubeVideoId: `yt${i}`, isPinned: false,
})
const channel: HomeChannel = {
  id: 'c1', locale: 'pt-BR', handle: '@canal', url: 'https://www.youtube.com/@canal', flag: 'x', name: 'Canal Teste',
  subscriberCount: 1, thumbnailUrl: null, scheduleLabel: null,
}
const nl: HomeNewsletter = { id: 'n1', slug: 'caderno', name: 'Caderno', tagline: null, cadence: null, color: 'x', locale: 'pt-BR' }
const ig = (i: number, ageDays: number): HomeInstagramPost => ({
  id: `i${i}`, cachedImageUrl: `https://img/${i}.jpg`, caption: 'legenda', permalink: `https://instagram.com/p/${i}`,
  likeCount: 0, igTimestamp: iso(ageDays), pinned: false,
})

const action = vi.fn()
const props = (locale: 'en' | 'pt-BR' = 'pt-BR') => ({ locale, siteId: 's1', action })
const render = async (locale: 'en' | 'pt-BR' = 'pt-BR') => renderToString(await HomePage(props(locale)))
const h2s = (html: string) => [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map((x) => x[1])

beforeEach(() => {
  vi.clearAllMocks()
  m.getFeaturedPost.mockResolvedValue(post(0))
  m.getLatestPosts.mockResolvedValue([post(0), post(1), post(2)])
  m.getHomeNewsletters.mockResolvedValue([nl])
  m.getHomeChannels.mockResolvedValue([channel])
  m.getWeeklyPick.mockResolvedValue(video(1))
  m.getHomeVideos.mockResolvedValue([video(1), video(2), video(3), video(4)])
  m.getHomeInstagram.mockResolvedValue({ posts: [ig(1, 3), ig(2, 4)], profileUrl: 'https://instagram.com/x' })
  m.getLatestPublicEdition.mockResolvedValue(null)
})

describe('HomePage', () => {
  it.each([
    ['pt-BR', 'Ao se inscrever você concorda com nossa ', '/pt/privacy', 'Política de Privacidade'],
    ['en', 'By subscribing you agree to our ', '/privacy', 'Privacy Policy'],
  ] as const)('%s: frase de consentimento com link', async (locale, before, href, label) => {
    const html = (await render(locale)).replace(/<!-- -->/g, '')
    expect(html).toContain(`${before}<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>.`)
  })

  it('<main id="main-content"> é o alvo do link de pular', async () => {
    expect(await render()).toMatch(/<main[^>]*id="main-content"/)
  })

  it('ordem: topo, destaque, blog, YouTube, Instagram, fecho', async () => {
    const html = await render()
    const idx = ['hm-hero"', 'id="destaque"', 'id="posts"', 'id="youtube"', 'id="instagram"', 'hm-close"'].map((s) => html.indexOf(s))
    expect(idx.every((i) => i >= 0), JSON.stringify(idx)).toBe(true)
    expect([...idx].sort((a, b) => a - b)).toEqual(idx)
  })

  it('a faixa do YouTube mostra 3 cartões (4 lidos, o pick sai)', async () => {
    const html = await render()
    const sec = html.slice(html.indexOf('id="youtube"'), html.indexOf('id="instagram"'))
    expect(sec.match(/class="hm-yt-card/g)?.length ?? 0).toBe(3)
    expect(m.getHomeVideos).toHaveBeenCalledWith('s1', 'pt-BR', 4)
    expect(sec).not.toContain('Video 1<')
  })

  it('EN de produção (1 post, 0 vídeo, Instagram de 92 dias): só topo, destaque e fecho', async () => {
    m.getFeaturedPost.mockResolvedValue(post(0))
    m.getLatestPosts.mockResolvedValue([post(0)])
    m.getWeeklyPick.mockResolvedValue(null)
    m.getHomeVideos.mockResolvedValue([])
    m.getHomeInstagram.mockResolvedValue({ posts: [ig(1, 92)], profileUrl: null })
    const html = await render('en')
    expect(html).toContain('id="destaque"')
    expect(html).toContain('hm-hero"')
    expect(html).toContain('hm-close"')
    expect(html).not.toContain('id="posts"')
    expect(html).not.toContain('id="youtube"')
    expect(html).not.toContain('id="instagram"')
    expect(h2s(html)).toHaveLength(2) // destaque + fecho
  })

  it('leitor de posts que falha (guard → []) não derruba a página', async () => {
    m.getFeaturedPost.mockResolvedValue(null)
    m.getLatestPosts.mockResolvedValue([])
    const html = await render()
    expect(html).toContain('hm-hero"')
    expect(html).toContain('type="email"')
    expect(html).not.toContain('id="posts"')
  })

  it('Instagram que LANÇA some sem quebrar a página', async () => {
    m.getHomeInstagram.mockRejectedValue(new Error('boom'))
    const html = await render()
    expect(html).not.toContain('id="instagram"')
    expect(html).toContain('hm-close"')
  })

  it('newsletter null → load_failed: fecho aparece com erro; [] → paused: fecho some', async () => {
    m.getHomeNewsletters.mockResolvedValue(null)
    let html = await render()
    expect(html).toContain('hm-close"')
    expect(html).toContain('Não conseguimos carregar o formulário')
    m.getHomeNewsletters.mockResolvedValue([])
    html = await render()
    expect(html).not.toContain('hm-close"')
    expect(html).toContain('Novas inscrições estão pausadas') // o topo mostra a pausa
  })

  it('última carta só é buscada com newsletter primária', async () => {
    await render()
    expect(m.getLatestPublicEdition).toHaveBeenCalledWith('s1', 'n1')
    m.getLatestPublicEdition.mockClear()
    m.getHomeNewsletters.mockResolvedValue([])
    await render()
    expect(m.getLatestPublicEdition).not.toHaveBeenCalled()
  })

  it('o canal certo vai ao destaque ("Canal <nome>")', async () => {
    expect(await render()).toContain('Canal Canal Teste')
  })

  it('com 2 canais (EN primeiro), a home PT mostra o canal PT; sem canal no idioma, nenhum', async () => {
    const en: HomeChannel = { ...channel, id: 'c0', locale: 'en', name: 'Channel EN' }
    const pt: HomeChannel = { ...channel, id: 'c1', locale: 'pt-BR', name: 'Canal PT' }
    m.getHomeChannels.mockResolvedValue([en, pt])
    let html = await render('pt-BR')
    expect(html).toContain('Canal Canal PT')
    expect(html).not.toContain('Channel EN')
    m.getHomeChannels.mockResolvedValue([en])
    html = await render('pt-BR')
    expect(html).not.toContain('Channel EN')
  })

  it('lê 7 posts recentes e entrega 6 cartões quando o destaque está entre eles', async () => {
    m.getFeaturedPost.mockResolvedValue(post(0))
    m.getLatestPosts.mockResolvedValue([0, 1, 2, 3, 4, 5, 6].map(post))
    const html = await render()
    expect(m.getLatestPosts).toHaveBeenCalledWith('s1', 'pt-BR', 7)
    expect(m.getFeaturedPost).toHaveBeenCalledWith('s1', 'pt-BR')
    const sec = html.slice(html.indexOf('id="posts"'), html.indexOf('id="youtube"'))
    expect(sec.match(/class="hm-card"/g)?.length ?? 0).toBe(6)
  })

  it('com uma carta enviada, o botão diz submitNext', async () => {
    m.getLatestPublicEdition.mockResolvedValue({ id: 'e1', subject: 'Assunto', sentAt: iso(2) })
    expect(await render()).toContain('Quero a próxima carta')
  })

  it('sem BookmarkPlaceholder, "Anuncie aqui" nem data-ad-slot', async () => {
    const html = await render()
    expect(html).not.toMatch(/BookmarkPlaceholder|Anuncie aqui|data-ad-slot/)
  })

  it('links internos seguem localePath: PT tem /pt, EN (sem prefixo) nunca /pt', async () => {
    const pt = [...(await render('pt-BR')).matchAll(/href="(\/[^"]*)"/g)].map((x) => x[1])
    expect(pt.length).toBeGreaterThan(0)
    for (const h of pt) expect(h, h).toMatch(/^\/pt(\/|$)/)
    const en = [...(await render('en')).matchAll(/href="(\/[^"]*)"/g)].map((x) => x[1])
    expect(en.length).toBeGreaterThan(0)
    for (const h of en) expect(h, h).not.toMatch(/^\/pt(\/|$)/)
  })
})
