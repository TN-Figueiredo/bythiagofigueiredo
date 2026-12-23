// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import { HomeFeatured } from '../../../src/app/(public)/components/home/home-featured'
import { HomeCover } from '../../../src/app/(public)/components/home/home-cover'
import type { HomePost, HomeVideo } from '../../../lib/home/types'

const t: Record<string, string> = {
  'home.v2.featured.title': 'Em destaque',
  'home.v2.youtube.channel': 'Canal {name}',
  'home.v2.youtube.tag': 'YT-TAG',
}
const post: HomePost = {
  id: 'p1', slug: 'meu-post', locale: 'pt-BR', title: 'Meu post', excerpt: 'Resumo',
  publishedAt: '2026-12-10T12:00:00Z', category: null, readingTimeMin: 7, coverImageUrl: null,
  isFeatured: true, tagName: 'Texto', tagBadge: null, tagColor: null, tagColorDark: null,
}
const video: HomeVideo = {
  id: 'v1', locale: 'pt-BR', title: 'x'.repeat(200), description: '', thumbnailUrl: null,
  duration: '39:57', viewCount: 1, publishedAt: '2024-12-10T12:00:00Z', categoryName: null,
  categoryColor: null, youtubeUrl: 'https://www.youtube.com/watch?v=abc', channelHandle: 'tnFigueiredo',
  youtubeVideoId: 'abc', isPinned: false,
}

describe('HomeFeatured', () => {
  it('sem post e sem vídeo: null', () => {
    const { container } = render(<HomeFeatured post={null} video={null} locale="pt-BR" t={t} />)
    expect(container.innerHTML).toBe('')
  })
  it('só post: cartão horizontal de largura total, link por localePath, h2 e data', () => {
    const { container, getByRole } = render(<HomeFeatured post={post} video={null} locale="pt-BR" t={t} />)
    expect(getByRole('heading', { level: 2 }).textContent).toContain('Em destaque')
    expect(container.querySelector('.hm-grid2.hm-one')).not.toBeNull()
    expect(container.querySelector('a[href="/pt/blog/meu-post"]')).not.toBeNull()
    expect(container.textContent).toContain('10 dez. 2026')
  })
  it('etiqueta: nome da tag; sem ela, rótulo no idioma; nunca "Texto" nem o código', () => {
    const a = render(<HomeFeatured post={post} video={null} locale="pt-BR" t={t} />)
    expect(a.container.textContent).not.toContain('Texto')
    expect(a.container.querySelector('.hm-tag')).toBeNull()
    a.unmount()
    const b = render(<HomeFeatured post={{ ...post, category: 'bts', tagName: 'Behind the Scenes' }} video={null} locale="pt-BR" t={t} />)
    expect(b.container.querySelector('.hm-tag')?.textContent).toBe('Behind the Scenes')
    expect(b.container.textContent).not.toContain('bts')
    b.unmount()
    const c = render(<HomeFeatured post={{ ...post, category: 'money', tagName: null }} video={null} locale="pt-BR" t={t} />)
    expect(c.container.querySelector('.hm-tag')?.textContent).toBe('Dinheiro')
  })
  it('post + vídeo: dois cartões, etiqueta YouTube e título longo com classe de quebra', () => {
    const { container } = render(<HomeFeatured post={post} video={video} locale="pt-BR" t={t} />)
    expect(container.querySelector('.hm-grid2.hm-one')).toBeNull()
    expect(container.querySelectorAll('a.hm-card')).toHaveLength(2)
    expect(container.querySelector('.hm-tag-yt')?.textContent).toBe('YT-TAG')
    expect(container.querySelector('a[href="https://www.youtube.com/watch?v=abc"] h3.hm-card-title')).not.toBeNull()
  })
  it('nome do canal: name; handle só se o nome faltar; sem canal, o handle do vídeo', () => {
    const ch = { id: 'c', locale: 'pt-BR', handle: '@h', url: 'u', flag: '', name: 'Thiago', subscriberCount: 1, thumbnailUrl: null, scheduleLabel: null } as const
    const a = render(<HomeFeatured post={post} video={video} channel={ch} locale="pt-BR" t={t} />)
    expect(a.container.querySelector('.hm-card-foot')?.textContent).toBe('Canal Thiago')
    a.unmount()
    const b = render(<HomeFeatured post={post} video={video} channel={{ ...ch, name: '' }} locale="pt-BR" t={t} />)
    expect(b.container.querySelector('.hm-card-foot')?.textContent).toBe('Canal @h')
    b.unmount()
    const c = render(<HomeFeatured post={post} video={video} locale="pt-BR" t={t} />)
    expect(c.container.querySelector('.hm-card-foot')?.textContent).toBe('Canal tnFigueiredo')
  })
  it('nome do canal com $& não vira padrão de substituição', () => {
    const ch = { id: 'c', locale: 'pt-BR', handle: '@h', url: 'u', flag: '', name: "A$&B", subscriberCount: 1, thumbnailUrl: null, scheduleLabel: null } as const
    const { container } = render(<HomeFeatured post={post} video={video} channel={ch} locale="pt-BR" t={t} />)
    expect(container.querySelector('.hm-card-foot')?.textContent).toBe('Canal A$&B')
  })
  it('data inválida: não renderiza a data', () => {
    const { container } = render(<HomeFeatured post={{ ...post, publishedAt: 'x' }} video={null} locale="pt-BR" t={t} />)
    expect(container.textContent).not.toContain('Invalid')
  })
})

describe('HomeCover', () => {
  it('contêiner com aspect-ratio; sem src: letra visível e nenhum img', () => {
    const { container, getByText } = render(<HomeCover src={null} alt="" letter="A" variant={1} />)
    const el = container.firstElementChild as HTMLElement
    expect(el.className).toContain('hm-cover')
    expect(getByText('A')).toBeTruthy()
    expect(container.querySelector('img')).toBeNull()
  })
  it('com src: img lazy', () => {
    const { container } = render(<HomeCover src="https://i.ytimg.com/vi/x/hq.jpg" alt="" letter="A" variant={2} />)
    expect(container.querySelector('img')?.getAttribute('loading')).toBe('lazy')
  })
  it('com src e erro 404: sem img e letra continua', () => {
    const { container, getByText } = render(<HomeCover src="https://i.ytimg.com/vi/x/hq.jpg" alt="" letter="A" variant={1} />)
    fireEvent.error(container.querySelector('img') as HTMLImageElement)
    expect(container.querySelector('img')).toBeNull()
    expect(getByText('A')).toBeTruthy()
  })
})
