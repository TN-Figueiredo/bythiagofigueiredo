// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { HomeInstagram } from '../../../src/app/(public)/components/home/home-instagram'
import type { HomeInstagramPost } from '../../../lib/home/types'

const t: Record<string, string> = { 'home.v2.ig.title': 'On Instagram', 'home.v2.ig.cta': 'Follow on Instagram' }
const mk = (i: number, over: Partial<HomeInstagramPost> = {}): HomeInstagramPost => ({
  id: 'p' + i, cachedImageUrl: `https://x.supabase.co/p${i}.jpg`, caption: 'legenda ' + i,
  permalink: `https://instagram.com/p/${i}`, likeCount: 0, igTimestamp: '2026-11-20T15:00:00Z', pinned: false, ...over,
})
const five = [1, 2, 3, 4, 5].map((i) => mk(i))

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
    expect(a.getByText('Follow on Instagram').closest('a')!.getAttribute('href')).toBe('https://instagram.com/x')
    a.unmount()
    const b = render(<HomeInstagram posts={five} profileUrl={null} locale="en" t={t} />)
    expect(b.queryByText('Follow on Instagram')).toBeNull()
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
