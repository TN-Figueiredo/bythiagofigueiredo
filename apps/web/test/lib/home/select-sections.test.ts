import { describe, it, expect } from 'vitest'
import { selectBlogPosts, selectYouTubeVideos, selectHomePosts, selectHomeVideos } from '../../../lib/home/select-sections'
import type { HomePost, HomeVideo } from '../../../lib/home/types'

const post = (id: string): HomePost => ({
  id, slug: id, locale: 'en', title: id, excerpt: null, publishedAt: '2026-05-07T12:00:00Z',
  category: null, readingTimeMin: 5, coverImageUrl: null, isFeatured: false,
  tagName: null, tagBadge: null, tagColor: null, tagColorDark: null,
})
const video = (id: string): HomeVideo => ({
  id, locale: 'en', title: id, description: '', thumbnailUrl: null, duration: '1:00', viewCount: 0,
  publishedAt: '2026-05-07T12:00:00Z', categoryName: null, categoryColor: null,
  youtubeUrl: 'https://youtu.be/x', channelHandle: 'h', youtubeVideoId: id, isPinned: false,
})

describe('selectBlogPosts', () => {
  it('destaque antigo + 3 novos: devolve os 3 sem o destaque', () => {
    const old = post('old')
    expect(selectBlogPosts([post('a'), post('b'), post('c'), old], old).map((p) => p.id)).toEqual(['a', 'b', 'c'])
  })
  it('latest só com o destaque: []', () => {
    const f = post('f')
    expect(selectBlogPosts([f], f)).toEqual([])
  })
  it('sem destaque: até 6', () => {
    expect(selectBlogPosts(['1', '2', '3', '4', '5', '6', '7'].map(post), null)).toHaveLength(6)
  })
})

describe('selectYouTubeVideos', () => {
  const four = ['1', '2', '3', '4'].map(video)
  it('4 vídeos e pick = o 1º: 3 cartões', () => {
    const r = selectYouTubeVideos(four, four[0])
    expect(r.map((v) => v.id)).toEqual(['2', '3', '4'])
  })
  it('pick fora da lista: 3 cartões', () => {
    expect(selectYouTubeVideos(four, video('x'))).toHaveLength(3)
  })
  it('pick null: 3 cartões', () => {
    expect(selectYouTubeVideos(four, null)).toHaveLength(3)
  })
})

describe('selectHomePosts', () => {
  const ids = (r: HomePost[]) => r.map((p) => p.id)
  it('destaque primeiro, sem repetir', () => {
    const f = post('f')
    expect(ids(selectHomePosts([post('a'), post('b'), f], f))).toEqual(['f', 'a', 'b'])
  })
  it('destaque nulo mantém a ordem', () => {
    expect(ids(selectHomePosts([post('a'), post('b')], null))).toEqual(['a', 'b'])
  })
  it('no máximo 4', () => {
    expect(selectHomePosts(['1', '2', '3', '4', '5'].map(post), post('f'))).toHaveLength(4)
    expect(selectHomePosts(['1', '2', '3', '4', '5'].map(post), null)).toHaveLength(4)
  })
  it('destaque fora dos recentes entra', () => {
    expect(ids(selectHomePosts([post('a')], post('old')))).toEqual(['old', 'a'])
  })
})

describe('selectHomeVideos', () => {
  const four = ['1', '2', '3', '4'].map(video)
  const ids = (r: HomeVideo[]) => r.map((v) => v.id)
  it('fixado fora da lista vira main e side fica com 3', () => {
    const r = selectHomeVideos(four, video('x'))
    expect(r.main?.id).toBe('x')
    expect(ids(r.side)).toEqual(['1', '2', '3'])
  })
  it('fixado dentro da lista não se repete', () => {
    const r = selectHomeVideos(four, four[2])
    expect(r.main?.id).toBe('3')
    expect(ids(r.side)).toEqual(['1', '2', '4'])
  })
  it('sem fixado usa o 1º', () => {
    const r = selectHomeVideos(four, null)
    expect(r.main?.id).toBe('1')
    expect(ids(r.side)).toEqual(['2', '3', '4'])
  })
  it('lista vazia com fixado: side vazio', () => {
    expect(selectHomeVideos([], video('x'))).toEqual({ main: video('x'), side: [] })
  })
  it('tudo vazio: main null', () => {
    expect(selectHomeVideos([], null)).toEqual({ main: null, side: [] })
  })
})
