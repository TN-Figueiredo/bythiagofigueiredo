import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { formatHomeDate } from '../../../lib/home/format-date'

// Fuso do processo fora de BRT/UTC: sem timeZone explícito o resultado muda.
const prevTz = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Asia/Tokyo'
})
afterAll(() => {
  if (prevTz === undefined) delete process.env.TZ
  else process.env.TZ = prevTz
})

describe('formatHomeDate', () => {
  it('usa o fuso de São Paulo (01:30 UTC é o dia anterior)', () => {
    expect(formatHomeDate('2026-12-11T01:30:00Z', 'pt-BR')).toBe('10 dez. 2026')
  })
  it('en na virada do dia também usa São Paulo', () => {
    expect(formatHomeDate('2026-12-11T01:30:00Z', 'en')).toBe('Dec 10, 2026')
  })
  it('en com ano', () => {
    expect(formatHomeDate('2024-12-10T15:00:00Z', 'en')).toBe('Dec 10, 2024')
  })
  it('data inválida ou vazia devolve string vazia (chamador não renderiza)', () => {
    expect(formatHomeDate('', 'pt-BR')).toBe('')
    expect(formatHomeDate('x', 'en')).toBe('')
  })
})
