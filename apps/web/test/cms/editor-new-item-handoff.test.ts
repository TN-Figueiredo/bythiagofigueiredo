import { describe, it, expect, vi, afterEach } from 'vitest'
import { putHandoff, peekHandoff } from '@/app/cms/(authed)/_shared/editor/new-item-handoff'

afterEach(() => { vi.useRealTimers() })

describe('new-item-handoff: entrada vencida é apagada, não só escondida', () => {
  // Voltar o relógio mostra se a entrada ainda está guardada.
  it('ao ler', () => {
    vi.useFakeTimers()
    const t0 = Date.now()
    putHandoff('a', () => 'texto')
    vi.setSystemTime(t0 + 61_000)
    expect(peekHandoff('a')).toBeNull()
    vi.setSystemTime(t0)
    expect(peekHandoff('a')).toBeNull()
  })

  it('ao guardar outra', () => {
    vi.useFakeTimers()
    const t0 = Date.now()
    putHandoff('b', () => 'velho')
    vi.setSystemTime(t0 + 61_000)
    putHandoff('c', () => 'novo')
    expect(peekHandoff('c')).toBe('novo')
    vi.setSystemTime(t0)
    expect(peekHandoff('b')).toBeNull()
  })
})
