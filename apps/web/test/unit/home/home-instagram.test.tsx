// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { HomeInstagram } from '../../../src/app/(public)/components/home/home-instagram'
import type { HomeInstagramPost } from '../../../lib/home/types'

vi.mock('@/lib/instagram/queries', () => ({ getInstagramFeedDataCached: vi.fn() }))
import { instagramHandle } from '../../../lib/home/instagram'

const t: Record<string, string> = { 'home.v2.ig.title': 'On Instagram', 'home.v2.ig.cta': 'See the profile' }
const mk = (i: number, over: Partial<HomeInstagramPost> = {}): HomeInstagramPost => ({
  id: 'p' + i, cachedImageUrl: `https://x.supabase.co/p${i}.jpg`, caption: 'legenda ' + i,
  permalink: `https://instagram.com/p/${i}`, likeCount: 0, igTimestamp: '2026-11-20T15:00:00Z', pinned: false, ...over,
})
const five = [1, 2, 3, 4, 5].map((i) => mk(i))

describe('instagramHandle', () => {
  it('tira o @ da URL do perfil, com ou sem query', () => {
    expect(instagramHandle('https://www.instagram.com/thiagonfigueiredo/')).toBe('@thiagonfigueiredo')
    expect(instagramHandle('https://instagram.com/thiagonfigueiredo?hl=pt')).toBe('@thiagonfigueiredo')
  })
  it('nulo, vazio, sem caminho, outro host ou texto que não é URL: null', () => {
    for (const v of [null, '', 'https://www.instagram.com/', 'thiagonfigueiredo', 'https://example.com/x', 'https://instagram.com/%E0%A4%A'])
      expect(instagramHandle(v), String(v)).toBeNull()
  })
})

describe('HomeInstagram', () => {
  it('0 posts: null', () => {
    const { container } = render(<HomeInstagram posts={[]} profileUrl="https://instagram.com/x" locale="pt-BR" t={t} />)
    expect(container.innerHTML).toBe('')
  })
  it('renderiza os 5 polaroids como links; o 5º é marcado para sumir no celular', () => {
    const { container } = render(<HomeInstagram posts={five} profileUrl="https://instagram.com/x" locale="pt-BR" t={t} />)
    const cards = container.querySelectorAll('.hm-ig-pola')
    expect(cards).toHaveLength(5)
    expect(cards[4]!.classList.contains('hm-ig-pola--extra')).toBe(true)
    expect(cards[3]!.classList.contains('hm-ig-pola--extra')).toBe(false)
    expect(cards[0]!.getAttribute('href')).toBe('https://instagram.com/p/1')
  })
  it('EN: sem a legenda em português; o link ainda tem nome e data', () => {
    const { container } = render(<HomeInstagram posts={five} profileUrl={null} locale="en" t={t} />)
    expect(container.querySelector('.hm-ig-cap')).toBeNull()
    expect(container.querySelector('.hm-ig-pola')!.textContent).toBe('On Instagram Nov 20, 2026')
  })
  it('PT: legenda sem "…" digitado', () => {
    const { container } = render(<HomeInstagram posts={five} profileUrl={null} locale="pt-BR" t={t} />)
    const p = container.querySelector('.hm-ig-cap')!
    expect(p.textContent).toBe('legenda 1')
    expect(container.textContent).not.toContain('…')
  })
  it('perfil: link com o CTA; sem perfil, sem link', () => {
    const a = render(<HomeInstagram posts={five} profileUrl="https://instagram.com/x" locale="en" t={t} />)
    expect(a.getByText('See the profile').closest('a')!.getAttribute('href')).toBe('https://instagram.com/x')
    a.unmount()
    const b = render(<HomeInstagram posts={five} profileUrl={null} locale="en" t={t} />)
    expect(b.queryByText('See the profile')).toBeNull()
  })
  it('nota com o @ do perfil', () => {
    const { container } = render(<HomeInstagram posts={five} profileUrl="https://instagram.com/thiagonfigueiredo" locale="pt-BR" t={t} />)
    expect(container.querySelector('.hm-note')!.textContent).toBe('@thiagonfigueiredo')
  })
  it('sem perfil: some a nota e o link, as fotos ficam; URL estranha: some só o @', () => {
    const a = render(<HomeInstagram posts={five} profileUrl={null} locale="pt-BR" t={t} />)
    expect(a.container.querySelector('.hm-note')).toBeNull()
    expect(a.container.querySelector('.hm-more')).toBeNull()
    expect(a.container.querySelectorAll('.hm-ig-pola')).toHaveLength(5)
    a.unmount()
    const b = render(<HomeInstagram posts={five} profileUrl="https://instagram.com/" locale="pt-BR" t={t} />)
    expect(b.container.querySelector('.hm-note')).toBeNull()
    expect(b.container.querySelectorAll('.hm-ig-pola')).toHaveLength(5)
  })
  it('a inclinação vem do CSS (sem --r inline, que venceria a tela estreita)', () => {
    const { container } = render(<HomeInstagram posts={five} profileUrl={null} locale="en" t={t} />)
    expect(container.querySelector('.hm-ig-pola')!.getAttribute('style')).toBeNull()
  })
  it('imagens: todas lazy, nenhuma priority/eager', () => {
    const { container } = render(<HomeInstagram posts={five} profileUrl={null} locale="en" t={t} />)
    const imgs = [...container.querySelectorAll('img')]
    expect(imgs.length).toBe(5)
    for (const img of imgs) {
      expect(img.getAttribute('loading')).toBe('lazy')
      expect(img.getAttribute('fetchpriority')).not.toBe('high')
    }
  })
  it('estático: o fonte nunca usa priority', () => {
    const src = readFileSync('src/app/(public)/components/home/home-instagram.tsx', 'utf8')
    expect(src).not.toMatch(/priority/)
  })
  it('data inválida: sem <time>; legenda vazia: sem parágrafo', () => {
    const { container } = render(
      <HomeInstagram posts={[mk(1, { igTimestamp: 'lixo', caption: null })]} profileUrl={null} locale="en" t={t} />,
    )
    expect(container.querySelector('time')).toBeNull()
    expect(container.querySelector('.hm-ig-cap')).toBeNull()
  })
})
