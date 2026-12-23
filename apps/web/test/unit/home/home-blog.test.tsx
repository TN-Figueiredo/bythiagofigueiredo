// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { HomeBlog } from '../../../src/app/(public)/components/home/home-blog'
import { selectBlogPosts } from '../../../lib/home/select-sections'
import type { HomePost } from '../../../lib/home/types'

const t: Record<string, string> = { 'home.v2.blog.title': 'Mais do blog', 'home.v2.blog.all': 'Ver todos' }
const mk = (i: number, extra: Partial<HomePost> = {}): HomePost => ({
  id: `p${i}`, slug: `post-${i}`, locale: 'en', title: `Post ${i}`, excerpt: `Resumo ${i}`,
  publishedAt: '2026-05-07T12:00:00Z', category: null, readingTimeMin: 5, coverImageUrl: null,
  isFeatured: false, tagName: null, tagBadge: null, tagColor: null, tagColorDark: null, ...extra,
})

describe('HomeBlog', () => {
  it('0 posts: null, sem h2 "Mais do blog"', () => {
    const { container, queryByText } = render(<HomeBlog posts={[]} locale="en" t={t} />)
    expect(container.innerHTML).toBe('')
    expect(queryByText('Mais do blog')).toBeNull()
  })
  it('latest só com o destaque: seção some', () => {
    const f = mk(1)
    const { container } = render(<HomeBlog posts={selectBlogPosts([f], f)} locale="en" t={t} />)
    expect(container.innerHTML).toBe('')
  })
  it('1 post: grid .hm-one; h2 e "ver todos" juntos; links por localePath', () => {
    const { container, getByRole } = render(<HomeBlog posts={[mk(1)]} locale="pt-BR" t={t} />)
    expect(container.querySelector('.hm-grid2.hm-one')).not.toBeNull()
    expect(getByRole('heading', { level: 2 }).textContent).toContain('Mais do blog')
    expect(container.querySelector('a[href="/pt/blog"]')?.textContent).toContain('Ver todos')
    expect(container.querySelector('a[href="/pt/blog/post-1"]')).not.toBeNull()
  })
  it('3 posts: sem .hm-one', () => {
    const { container } = render(<HomeBlog posts={[mk(1), mk(2), mk(3)]} locale="en" t={t} />)
    expect(container.querySelector('.hm-one')).toBeNull()
    expect(container.querySelectorAll('a.hm-card')).toHaveLength(3)
    expect(container.querySelector('a[href="/blog"]')).not.toBeNull()
  })
  it('etiqueta: nome da tag, nunca o código da categoria', () => {
    const { container } = render(<HomeBlog posts={[mk(1, { category: 'bts', tagName: 'Behind the Scenes' })]} locale="pt-BR" t={t} />)
    expect(container.querySelector('.hm-tag')?.textContent).toBe('Behind the Scenes')
    expect(container.textContent).not.toContain('bts')
  })
  it('sem tag: rótulo da categoria no idioma da página', () => {
    const a = render(<HomeBlog posts={[mk(1, { category: 'stories' })]} locale="pt-BR" t={t} />)
    expect(a.container.querySelector('.hm-tag')?.textContent).toBe('Histórias')
    a.unmount()
    const b = render(<HomeBlog posts={[mk(1, { category: 'stories' })]} locale="en" t={t} />)
    expect(b.container.querySelector('.hm-tag')?.textContent).toBe('Stories')
  })
  it('tagName genérico "Texto" é ignorado; sem rótulo conhecido, sem etiqueta', () => {
    const a = render(<HomeBlog posts={[mk(1, { tagName: 'Texto', category: 'ai' })]} locale="en" t={t} />)
    expect(a.container.querySelector('.hm-tag')?.textContent).toBe('AI Empire')
    a.unmount()
    for (const category of [null, 'xyz', 'toString']) {
      const b = render(<HomeBlog posts={[mk(1, { tagName: 'Texto', category })]} locale="en" t={t} />)
      expect(b.container.querySelector('.hm-tag')).toBeNull()
      b.unmount()
    }
  })
})
