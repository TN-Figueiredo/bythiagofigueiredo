// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { HomeYouTube } from '../../../src/app/(public)/components/home/home-youtube'
import type { HomeChannel, HomeVideo } from '../../../lib/home/types'

const t: Record<string, string> = {
  'home.v2.youtube.cta': 'See the channel',
  'home.v2.youtube.channel': '{name} channel',
  'home.v2.youtube.title': 'YT-TITLE',
}
const channel: HomeChannel = {
  id: 'c', locale: 'en', handle: '@x', url: 'https://youtube.com/@x', flag: '', name: 'Thiago',
  subscriberCount: 1, thumbnailUrl: null, scheduleLabel: null,
}
const video = (id: string, over: Partial<HomeVideo> = {}): HomeVideo => ({
  id, locale: 'en', title: 'Video ' + id, description: '', thumbnailUrl: 'https://i.ytimg.com/vi/a/hq.jpg',
  duration: '10:00', viewCount: 1, publishedAt: '2026-10-31T15:00:00Z', categoryName: 'BTS', categoryColor: null,
  youtubeUrl: 'https://youtube.com/watch?v=' + id, channelHandle: '@x', youtubeVideoId: id, isPinned: false, ...over,
})

describe('HomeYouTube', () => {
  it('0 vídeo: null, sem "em breve"', () => {
    const { container } = render(<HomeYouTube videos={[]} channel={channel} locale="en" t={t} />)
    expect(container.innerHTML).toBe('')
    expect(container.innerHTML.toLowerCase()).not.toMatch(/em breve|coming soon/)
  })
  it('1 vídeo: seção, cartão com link e CTA "See the channel"', () => {
    const { container, getByText } = render(<HomeYouTube videos={[video('a')]} channel={channel} locale="en" t={t} />)
    expect(container.querySelector('section')).not.toBeNull()
    expect(container.querySelectorAll('.hm-yt-card')).toHaveLength(1)
    expect(getByText('See the channel')).toBeTruthy()
    expect(container.querySelector('a[href="https://youtube.com/watch?v=a"]')).not.toBeNull()
  })
  it('"Canal <nome>" aparece e leva ao canal; sem etiqueta YouTube/Texto no cartão', () => {
    const { container, getByText } = render(<HomeYouTube videos={[video('a')]} channel={channel} locale="en" t={t} />)
    const link = getByText('Thiago channel').closest('a')!
    expect(link.getAttribute('href')).toBe('https://youtube.com/@x')
    const card = container.querySelector('.hm-yt-card')!
    expect(card.textContent).not.toMatch(/Texto|Text\b/)
    expect(card.textContent).not.toMatch(/YouTube/)
  })
  it('sem canal: não mostra "Canal" nem CTA, mas mostra o cartão', () => {
    const { container, queryByText } = render(<HomeYouTube videos={[video('a')]} channel={null} locale="en" t={t} />)
    expect(container.querySelectorAll('.hm-yt-card')).toHaveLength(1)
    expect(queryByText('See the channel')).toBeNull()
  })
  it('data inválida: não renderiza a data', () => {
    const { container } = render(<HomeYouTube videos={[video('a', { publishedAt: 'lixo' })]} channel={channel} locale="en" t={t} />)
    expect(container.querySelector('time')).toBeNull()
  })
  it('título de 200 caracteres sem espaço fica no cartão com classe de quebra', () => {
    const long = 'x'.repeat(200)
    const { container } = render(<HomeYouTube videos={[video('a', { title: long })]} channel={channel} locale="en" t={t} />)
    expect(container.querySelector('.hm-yt-title')!.textContent).toBe(long)
  })
  it('sem miniatura: nenhum <img>', () => {
    const { container } = render(<HomeYouTube videos={[video('a', { thumbnailUrl: null })]} channel={channel} locale="en" t={t} />)
    expect(container.querySelector('img')).toBeNull()
  })
  it('título vem do locale; mesmo canal gera o mesmo texto que o destaque; handle só sem nome', () => {
    const a = render(<HomeYouTube videos={[video('a')]} channel={channel} locale="en" t={t} />)
    expect(a.container.querySelector('h2')?.textContent).toBe('YT-TITLE')
    expect(a.container.querySelector('.hm-yt-channel')?.textContent).toBe('Thiago channel')
    a.unmount()
    const b = render(<HomeYouTube videos={[video('a')]} channel={{ ...channel, name: '' }} locale="en" t={t} />)
    expect(b.container.querySelector('.hm-yt-channel')?.textContent).toBe('@x channel')
    b.unmount()
    const c = render(<HomeYouTube videos={[video('a')]} channel={{ ...channel, name: 'A$&B' }} locale="en" t={t} />)
    expect(c.container.querySelector('.hm-yt-channel')?.textContent).toBe('A$&B channel')
  })
})
