import { describe, it, expect } from 'vitest'
import { formatHomeDate } from '../../../lib/home/format-date'

describe('formatHomeDate', () => {
  it('usa o fuso de São Paulo (01:30 UTC é o dia anterior)', () => {
    expect(formatHomeDate('2026-12-11T01:30:00Z', 'pt-BR')).toBe('10 dez. 2026')
  })
  it('en com ano', () => {
    expect(formatHomeDate('2024-12-10T15:00:00Z', 'en')).toBe('Dec 10, 2024')
  })
})
