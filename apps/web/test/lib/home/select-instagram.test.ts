import { describe, it, expect } from 'vitest'
import { selectInstagramPosts } from '../../../lib/home/select-sections'
import type { HomeInstagramPost } from '../../../lib/home/types'

const NOW = new Date('2026-11-28T12:00:00Z')
const DAY = 86_400_000
const ago = (d: number) => new Date(NOW.getTime() - d * DAY).toISOString()

function post(id: string, days: number, over: Partial<HomeInstagramPost> = {}): HomeInstagramPost {
  return {
    id, cachedImageUrl: `https://x/${id}.jpg`, caption: id, permalink: `https://instagram.com/p/${id}`,
    likeCount: 0, igTimestamp: ago(days), pinned: false, ...over,
  }
}

describe('selectInstagramPosts', () => {
  it('61 dias do post mais novo: some', () => {
    expect(selectInstagramPosts([post('a', 61)], NOW)).toEqual([])
  })
  it('59 dias: aparece', () => {
    expect(selectInstagramPosts([post('a', 59)], NOW).map((p) => p.id)).toEqual(['a'])
  })
  it('5 fixados de 90 dias e nenhum livre: some', () => {
    const pinned = [1, 2, 3, 4, 5].map((i) => post('f' + i, 90, { pinned: true }))
    expect(selectInstagramPosts(pinned, NOW)).toEqual([])
  })
  it('6 fixados de 90 dias + 1 livre de 1 dia: aparece', () => {
    const list = [1, 2, 3, 4, 5, 6].map((i) => post('f' + i, 90, { pinned: true }))
    list.push(post('novo', 1))
    const out = selectInstagramPosts(list, NOW)
    expect(out.map((p) => p.id)).toContain('novo')
    expect(out[0]!.id).toBe('novo')
  })
  it('ordena por igTimestamp, não pela ordem de entrada (slots)', () => {
    const out = selectInstagramPosts([post('velho', 30, { pinned: true }), post('novo', 2), post('meio', 10)], NOW)
    expect(out.map((p) => p.id)).toEqual(['novo', 'meio', 'velho'])
  })
  it('devolve no máximo 5', () => {
    const list = [1, 2, 3, 4, 5, 6, 7].map((i) => post('p' + i, i))
    expect(selectInstagramPosts(list, NOW).map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5'])
  })
  it('post de 1 dia sem foto + fotos de 90 dias: some', () => {
    const list = [post('semfoto', 1, { cachedImageUrl: null }), post('a', 90), post('b', 91)]
    expect(selectInstagramPosts(list, NOW)).toEqual([])
  })
  it('post de 1 dia sem foto + foto de 10 dias: só a de 10 dias', () => {
    const list = [post('semfoto', 1, { cachedImageUrl: null }), post('a', 10)]
    expect(selectInstagramPosts(list, NOW).map((p) => p.id)).toEqual(['a'])
  })
  it('os 5 saem só entre os com foto', () => {
    const list = [
      post('s1', 1, { cachedImageUrl: null }), post('s2', 2, { cachedImageUrl: null }),
      ...[3, 4, 5, 6, 7, 8].map((i) => post('p' + i, i)),
    ]
    const out = selectInstagramPosts(list, NOW)
    expect(out).toHaveLength(5)
    expect(out.every((p) => p.cachedImageUrl)).toBe(true)
  })
  it('lista vazia: []', () => {
    expect(selectInstagramPosts([], NOW)).toEqual([])
  })
  it('igTimestamp inválido não derruba nem liga a seção', () => {
    expect(selectInstagramPosts([post('x', 1, { igTimestamp: 'lixo' })], NOW)).toEqual([])
  })
})
