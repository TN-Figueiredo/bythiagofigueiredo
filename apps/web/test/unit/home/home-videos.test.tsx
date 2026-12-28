// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import { HomeVideos } from '../../../src/app/(public)/components/home/home-videos'
import type { HomeChannel, HomeVideo } from '../../../lib/home/types'

const t: Record<string, string> = {
  'home.v2.videos.title': 'Vídeos',
  'home.v2.videos.note': 'canal {name}',
  'home.v2.videos.duration': 'Duração {d}',
  'home.v2.youtube.cta': 'Ver o canal',
}

const video = (id: string, over: Partial<HomeVideo> = {}): HomeVideo => ({
  id, locale: 'pt-BR', title: `Título ${id}`, description: '', thumbnailUrl: `https://i.ytimg.com/vi/${id}/hq.jpg`,
  duration: '39:57', viewCount: 0, publishedAt: '2024-12-10T12:00:00Z', categoryName: null, categoryColor: null,
  youtubeUrl: `https://youtu.be/${id}`, channelHandle: 'h', youtubeVideoId: id, isPinned: false, ...over,
})

const channel: HomeChannel = {
  id: 'c', locale: 'pt-BR', handle: 'h', url: 'https://youtube.com/@h', flag: '', name: 'tnFigueiredo',
  subscriberCount: 0, thumbnailUrl: null, scheduleLabel: null,
}

type Props = React.ComponentProps<typeof HomeVideos>
const setup = (over: Partial<Props> = {}) =>
  render(<HomeVideos main={video('a')} side={[video('b'), video('c'), video('d')]} channel={channel} locale="pt-BR" t={t} {...over} />)

describe('HomeVideos', () => {
  it('sem main não renderiza nada', () => {
    const { container } = setup({ main: null, side: [] })
    expect(container.innerHTML).toBe('')
  })

  it('1 grande e 3 menores, cada um um único link externo com h3', () => {
    const { container } = setup()
    expect(container.querySelectorAll('.hm-big')).toHaveLength(1)
    expect(container.querySelectorAll('.hm-small')).toHaveLength(3)
    const frames = container.querySelectorAll('.hm-frame')
    expect(frames).toHaveLength(4)
    frames.forEach((f, i) => {
      expect(f.tagName).toBe('A')
      expect(f.getAttribute('href')).toBe(`https://youtu.be/${'abcd'[i]}`)
      expect(f.getAttribute('target')).toBe('_blank')
      expect(f.getAttribute('rel')).toBe('noopener noreferrer')
      expect(f.querySelectorAll('h3')).toHaveLength(1)
      expect(f.querySelector('a')).toBeNull()
    })
    expect(container.querySelectorAll('.hm-play')).toHaveLength(1)
    expect(container.querySelector('.hm-big .hm-play')).not.toBeNull()
    expect(container.querySelector('.hm-vgrid--one')).toBeNull()
  })

  it('sem side a grade leva hm-vgrid--one', () => {
    const { container } = setup({ side: [] })
    expect(container.querySelector('.hm-vgrid')?.classList.contains('hm-vgrid--one')).toBe(true)
    expect(container.querySelector('.hm-side')).toBeNull()
  })

  it('nota do canal com {name} literal, inclusive $&', () => {
    const { container } = setup({ channel: { ...channel, name: "A$&B$'C" } })
    expect(container.querySelector('.hm-note')?.textContent).toBe("canal A$&B$'C")
    const more = container.querySelector('a.hm-more')!
    expect(more.textContent).toBe('Ver o canal')
    expect(more.getAttribute('href')).toBe(channel.url)
  })

  it('sem canal somem a nota e "Ver o canal"', () => {
    const { container } = setup({ channel: null })
    expect(container.querySelector('.hm-note')).toBeNull()
    expect(container.querySelector('.hm-more')).toBeNull()
    expect(container.querySelector('h2')?.textContent).toBe('Vídeos')
  })

  it('nome acessível: começa pelo título, termina na duração; selo visual escondido', () => {
    const { container } = setup()
    const a = container.querySelector('.hm-big')!
    const clone = a.cloneNode(true) as HTMLElement
    clone.querySelectorAll('[aria-hidden="true"]').forEach((e) => e.remove())
    expect(clone.textContent?.startsWith('Título a')).toBe(true)
    expect(clone.textContent?.endsWith('Duração 39:57')).toBe(true)
    expect(a.querySelector('.hm-dur')?.getAttribute('aria-hidden')).toBe('true')
    expect(a.querySelector('.hm-dur')?.textContent).toBe('39:57')
  })

  it('data em <time dateTime>; inválida não renderiza', () => {
    const { container, rerender } = setup({ side: [] })
    const time = container.querySelector('time')!
    expect(time.getAttribute('dateTime')).toBe('2024-12-10T12:00:00Z')
    expect(time.textContent).toBe('10 dez. 2024')
    rerender(<HomeVideos main={video('a', { publishedAt: 'lixo' })} side={[]} channel={channel} locale="pt-BR" t={t} />)
    expect(container.querySelector('time')).toBeNull()
  })

  it('o grande carrega com prioridade, os menores não', () => {
    const { container } = setup()
    expect(container.querySelector('.hm-big img')?.getAttribute('loading')).not.toBe('lazy')
    container.querySelectorAll('.hm-small img').forEach((i) => expect(i.getAttribute('loading')).toBe('lazy'))
    expect(container.querySelector('.hm-big img')?.getAttribute('sizes')).toBe('(min-width: 901px) 690px, 100vw')
    expect(container.querySelector('.hm-small img')?.getAttribute('sizes')).toBe('(min-width: 761px) 190px, 140px')
  })

  it('miniatura que falha sai do DOM (o CSS desenha o play)', () => {
    const { container } = setup()
    fireEvent.error(container.querySelector('.hm-big img')!)
    fireEvent.error(container.querySelector('.hm-big img')!)
    expect(container.querySelector('.hm-big .hm-thumb img')).toBeNull()
  })

  const shown = (c: HTMLElement, frame: string) =>
    decodeURIComponent(c.querySelector(`${frame} img`)!.getAttribute('src')!)

  it('o grande usa maxresdefault e cai na capa do banco se falhar', () => {
    const { container } = setup()
    expect(shown(container, '.hm-big')).toContain('https://i.ytimg.com/vi/a/maxresdefault.jpg')
    fireEvent.error(container.querySelector('.hm-big img')!)
    expect(shown(container, '.hm-big')).toContain('https://i.ytimg.com/vi/a/hq.jpg')
  })

  it('os pequenos continuam com a capa do banco', () => {
    const { container } = setup()
    expect(shown(container, '.hm-small')).toContain('https://i.ytimg.com/vi/b/hq.jpg')
    expect(shown(container, '.hm-small')).not.toContain('maxresdefault')
  })

  it('capa do img.youtube.com ou nula também troca', () => {
    for (const thumbnailUrl of ['https://img.youtube.com/vi/a/mqdefault.jpg', null]) {
      const { container, unmount } = setup({ main: video('a', { thumbnailUrl }) })
      expect(shown(container, '.hm-big')).toContain('/vi/a/maxresdefault.jpg')
      unmount()
    }
  })

  it('capa própria de outro host não troca', () => {
    const { container } = setup({ main: video('a', { thumbnailUrl: 'https://cdn.example.com/capa.jpg' }) })
    expect(shown(container, '.hm-big')).toContain('https://cdn.example.com/capa.jpg')
    expect(shown(container, '.hm-big')).not.toContain('maxresdefault')
  })

  it('sem youtubeVideoId usa a capa do banco', () => {
    const { container } = setup({ main: video('a', { youtubeVideoId: '' }) })
    expect(shown(container, '.hm-big')).toContain('https://i.ytimg.com/vi/a/hq.jpg')
    expect(shown(container, '.hm-big')).not.toContain('maxresdefault')
  })
})
