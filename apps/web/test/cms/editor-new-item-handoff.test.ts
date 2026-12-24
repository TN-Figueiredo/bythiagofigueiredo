// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useAutosave } from '@/app/cms/(authed)/_shared/editor/use-autosave'
import { putHandoff, peekHandoff, waitSettled } from '@/app/cms/(authed)/_shared/editor/new-item-handoff'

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

describe('new-item-handoff: a espera não come o prazo do envio', () => {
  it('tela antiga presa e envio de 1 s: termina salvo, um envio, sem erro', async () => {
    vi.useFakeTimers()
    const action = vi.fn(() => new Promise<{ ok: boolean }>((r) => setTimeout(() => r({ ok: true }), 1000)))
    const states: string[] = []
    const { result } = renderHook(() => {
      const autosave = useAutosave({
        editionId: 'h1',
        // Como nos editores: a espera acontece dentro do envio que o hook cronometra.
        saveFn: async () => {
          await waitSettled(() => new Promise<void>(() => {}))
          return action()
        },
        enabled: true,
        mode: 'auto',
        getPayload: () => ({ subject: 'x' }),
      })
      states.push(autosave.state)
      return autosave
    })
    await act(async () => { void result.current.forceSave({ subject: 'x' }) })
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000) })
    expect(result.current.state).toBe('saved')
    expect(action).toHaveBeenCalledTimes(1)
    expect(states).not.toContain('error')
  })
})
