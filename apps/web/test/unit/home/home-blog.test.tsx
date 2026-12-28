// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { HomeBlog } from '../../../src/app/(public)/components/home/home-blog'
import { selectBlogPosts } from '../../../lib/home/select-sections'
import type { HomePost } from '../../../lib/home/types'

const t: Record<string, string> = {
  'home.v2.blog.title': 'No blog',
  'home.v2.blog.all': 'Ver todos os posts',
  'home.v2.blog.minutes': '{n} min de leitura',
}
const mk = (i: number, extra: Partial<HomePost> = {}): HomePost => ({
  id: `p${i}`, slug: `post-${i}`, locale: 'en', title: `Post ${i}`, excerpt: `Resumo ${i}`,
  publishedAt: '2026-05-07T12:00:00Z', category: null, readingTimeMin: 7, coverImageUrl: 'https://x/c.jpg',
  isFeatured: false, tagName: null, tagBadge: null, tagColor: null, tagColorDark: null, ...extra,
})

describe('HomeBlog', () => {
  it('0 posts: null, sem título', () => {
    const { container } = render(<HomeBlog posts={[]} locale="en" t={t} />)
    expect(container.innerHTML).toBe('')
  })
  it('latest só com o destaque: seção some', () => {
    const f = mk(1)
    const { container } = render(<HomeBlog posts={selectBlogPosts([f], f)} locale="en" t={t} />)
    expect(container.innerHTML).toBe('')
  })
  it('cartão sem imagem, com h3, resumo, data e tempo de leitura', () => {
    const { container } = render(<HomeBlog posts={[mk(1), mk(2)]} locale="pt-BR" t={t} />)
    const card = container.querySelector('a.hm-post')!
    expect(container.querySelector('img')).toBeNull()
    expect(card.getAttribute('href')).toBe('/pt/blog/post-1')
    expect(card.querySelector('h3')!.textContent).toBe('Post 1')
    expect(card.querySelector('p')!.textContent).toBe('Resumo 1')
    expect(card.querySelector('time')!.getAttribute('dateTime')).toBe('2026-05-07T12:00:00Z')
    expect(card.textContent).toContain('7 min de leitura')
    expect(container.querySelector('.hm-posts--one')).toBeNull()
  })
  it('1 post: hm-posts--one; título e "ver todos" por localePath', () => {
    const { container, getByRole } = render(<HomeBlog posts={[mk(1)]} locale="pt-BR" t={t} />)
    expect(container.querySelector('.hm-posts.hm-posts--one')).not.toBeNull()
    expect(getByRole('heading', { level: 2 }).textContent).toBe('No blog')
    expect(container.querySelector('a.hm-more')!.getAttribute('href')).toBe('/pt/blog')
  })
  it('sem resumo não há <p>; data inválida não há <time>', () => {
    const { container } = render(<HomeBlog posts={[mk(1, { excerpt: null, publishedAt: 'lixo' })]} locale="en" t={t} />)
    expect(container.querySelector('p')).toBeNull()
    expect(container.querySelector('time')).toBeNull()
  })
})
