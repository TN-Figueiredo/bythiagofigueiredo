// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { byRegistration, showcaseChannels, showcaseChannelId } from '@/lib/youtube/showcase'

const ch = (id: string, locale: string, created_at?: string | null, showcase = true) => ({ id, locale, created_at, showcase })

describe('showcase (escolha do CMS)', () => {
  it('lista vazia: nada e id nulo', () => {
    expect(showcaseChannels([])).toEqual([])
    expect(showcaseChannelId([], 'pt')).toBeNull()
  })

  it('showcaseChannels devolve só showcase=true, uma por idioma, en antes de pt', () => {
    const rows = [
      ch('a', 'pt', '2024-01-01T00:00:00Z'),
      ch('b', 'en', '2025-01-01T00:00:00Z'),
      ch('c', 'pt', '2026-01-01T00:00:00Z', false),
      ch('d', 'en', '2023-01-01T00:00:00Z', false),
    ]
    expect(showcaseChannels(rows).map((r) => r.id)).toEqual(['b', 'a'])
    expect(showcaseChannelId(rows, 'pt')).toBe('a')
    expect(showcaseChannelId(rows, 'en')).toBe('b')
  })

  it('idioma sem marcado não aparece (não volta ao mais antigo)', () => {
    const rows = [ch('a', 'pt', '2024-01-01T00:00:00Z', false), ch('b', 'en', '2025-01-01T00:00:00Z')]
    expect(showcaseChannels(rows).map((r) => r.id)).toEqual(['b'])
    expect(showcaseChannelId(rows, 'pt')).toBeNull()
  })

  it('dois marcados no mesmo idioma: o primeiro por byRegistration', () => {
    const rows = [ch('b', 'pt', '2024-01-01T00:00:00Z'), ch('a', 'pt', '2024-01-01T00:00:00Z'), ch('c', 'pt', '2023-01-01T00:00:00Z')]
    expect(showcaseChannels(rows).map((r) => r.id)).toEqual(['c'])
    expect(showcaseChannels([...rows].reverse()).map((r) => r.id)).toEqual(['c'])
  })

  it('created_at ausente ou inválido vai para o fim, sem lançar', () => {
    const rows = [ch('a', 'pt', null), ch('b', 'pt', 'lixo'), ch('c', 'pt', '2020-01-01T00:00:00Z'), ch('d', 'pt')]
    expect(byRegistration(rows).map((r) => r.id)).toEqual(['c', 'a', 'b', 'd'])
    expect(showcaseChannelId(rows, 'pt')).toBe('c')
  })

  it('não muta a entrada', () => {
    const rows = [ch('b', 'pt', '2025-01-01T00:00:00Z'), ch('a', 'pt', '2024-01-01T00:00:00Z')]
    byRegistration(rows)
    expect(rows.map((r) => r.id)).toEqual(['b', 'a'])
  })
})
