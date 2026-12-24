import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useAutosave, type SaveMode } from '@/app/cms/(authed)/_shared/editor/use-autosave'

const KEY = 'editor-draft-ed-1'
const store = new Map<string, string>()
const storage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v) },
  removeItem: (k: string) => { store.delete(k) },
  clear: () => { store.clear() },
  get length() { return store.size },
  key: (i: number) => [...store.keys()][i] ?? null,
}
type Result = { ok: boolean }
type Data = Record<string, unknown>

function deferred() {
  const pending: Array<{ resolve: (r: Result) => void; reject: (e: unknown) => void }> = []
  const saveFn = vi.fn((_d: Data) => new Promise<Result>((resolve, reject) => { pending.push({ resolve, reject }) }))
  return { saveFn, pending }
}

function setup(saveFn: (d: Data) => Promise<Result>, mode: SaveMode = 'auto') {
  return renderHook(() => useAutosave({ editionId: 'ed-1', saveFn, mode }))
}

const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

describe('useAutosave: falhas e concorrência', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    store.clear()
    Object.defineProperty(globalThis, 'localStorage', { value: storage, writable: true, configurable: true })
    Object.defineProperty(navigator, 'onLine', { value: true, writable: true, configurable: true })
  })
  afterEach(() => { vi.useRealTimers() })

  it('saveFn que lança vira erro, guarda cópia na 1ª falha e tenta de novo', async () => {
    const saveFn = vi.fn()
      .mockRejectedValueOnce(new Error('An unexpected response was received from the server.'))
      .mockResolvedValue({ ok: true })
    const { result } = setup(saveFn)
    act(() => { result.current.scheduleSave({ t: 'a' }) })
    await tick(3000)
    expect(result.current.state).toBe('error')
    expect(JSON.parse(store.get(KEY)!)).toEqual({ t: 'a' })
    await tick(2000)
    expect(saveFn).toHaveBeenCalledTimes(2)
    expect(result.current.state).toBe('saved')
    expect(store.has(KEY)).toBe(false)
  })

  it('resposta inesperada (undefined) conta como falha', async () => {
    const { result } = setup(vi.fn().mockResolvedValue(undefined))
    act(() => { result.current.scheduleSave({ t: 'a' }) })
    await tick(3000)
    expect(result.current.state).toBe('error')
  })

  it('forceSave com saveFn que lança resolve ok:false, sem rejeitar', async () => {
    const { result } = setup(vi.fn().mockRejectedValue(new Error('unauthenticated')))
    let out: Result | undefined
    await act(async () => { out = await result.current.forceSave({ t: 'a' }) })
    expect(out).toEqual({ ok: false })
    expect(result.current.state).toBe('error')
  })

  it('edição nova cancela a tentativa pendente e a próxima usa o texto novo', async () => {
    const saveFn = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true })
    const { result } = setup(saveFn)
    act(() => { result.current.scheduleSave({ t: 'velho' }) })
    await tick(3000)
    act(() => { result.current.scheduleSave({ t: 'novo' }) })
    await tick(10000)
    expect(saveFn.mock.calls.map((c) => c[0])).toEqual([{ t: 'velho' }, { t: 'novo' }])
  })

  it('modo manual: edição nova cancela a tentativa (não envia o que não foi confirmado)', async () => {
    const saveFn = vi.fn().mockResolvedValue({ ok: false })
    const { result } = setup(saveFn, 'manual')
    await act(async () => { result.current.saveNow({ t: 'velho' }) })
    act(() => { result.current.scheduleSave({ t: 'novo' }) })
    await tick(20000)
    expect(saveFn).toHaveBeenCalledTimes(1)
  })

  it('salvar de novo com sucesso cancela a tentativa pendente', async () => {
    const saveFn = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true })
    const { result } = setup(saveFn)
    await act(async () => { result.current.saveNow({ t: 'a' }) })
    await act(async () => { result.current.saveNow({ t: 'b' }) })
    await tick(20000)
    expect(saveFn).toHaveBeenCalledTimes(2)
  })

  it('desmontar cancela a tentativa e o debounce', async () => {
    const saveFn = vi.fn().mockResolvedValue({ ok: false })
    const { result, unmount } = setup(saveFn)
    await act(async () => { result.current.saveNow({ t: 'a' }) })
    unmount()
    await tick(20000)
    expect(saveFn).toHaveBeenCalledTimes(1)
  })

  it('desmontar durante o envio não agenda tentativa', async () => {
    const d = deferred()
    const { result, unmount } = setup(d.saveFn)
    act(() => { result.current.saveNow({ t: 'a' }) })
    unmount()
    await act(async () => { d.pending[0]!.reject(new Error('x')) })
    await tick(20000)
    expect(d.saveFn).toHaveBeenCalledTimes(1)
    expect(store.has(KEY)).toBe(true)
  })

  it('um envio por vez; o seguinte vai com o mais recente', async () => {
    const d = deferred()
    const { result } = setup(d.saveFn)
    act(() => { result.current.saveNow({ t: '1' }) })
    act(() => { result.current.saveNow({ t: '2' }) })
    act(() => { result.current.saveNow({ t: '3' }) })
    expect(d.saveFn).toHaveBeenCalledTimes(1)
    await act(async () => { d.pending[0]!.resolve({ ok: true }) })
    expect(d.saveFn).toHaveBeenCalledTimes(2)
    expect(d.saveFn.mock.calls[1]![0]).toEqual({ t: '3' })
  })

  it('resposta de envio velho não marca salvo nem apaga a cópia', async () => {
    const d = deferred()
    const { result } = setup(d.saveFn, 'manual')
    store.clear()
    act(() => { result.current.saveNow({ t: '1' }) })
    await act(async () => { d.pending[0]!.reject(new Error('x')) })
    act(() => { result.current.saveNow({ t: '2' }) })
    act(() => { result.current.scheduleSave({ t: '3' }) })
    await act(async () => { d.pending[1]!.resolve({ ok: true }) })
    expect(result.current.state).not.toBe('saved')
    expect(result.current.hasUnsavedChanges).toBe(true)
    expect(store.has(KEY)).toBe(true)
  })

  it('forceSave espera o envio em curso e só dá ok com o texto mais recente gravado', async () => {
    const d = deferred()
    const { result } = setup(d.saveFn)
    act(() => { result.current.saveNow({ t: 'velho' }) })
    let out: Result | undefined
    act(() => { void result.current.forceSave({ t: 'novo' }).then((r) => { out = r }) })
    expect(d.saveFn).toHaveBeenCalledTimes(1)
    await act(async () => { d.pending[0]!.resolve({ ok: true }) })
    expect(out).toBeUndefined()
    expect(d.saveFn.mock.calls[1]![0]).toEqual({ t: 'novo' })
    await act(async () => { d.pending[1]!.resolve({ ok: true }) })
    expect(out).toEqual({ ok: true })
  })

  it('forceSave reenvia se houve edição durante o envio', async () => {
    const d = deferred()
    const { result } = setup(d.saveFn)
    let out: Result | undefined
    act(() => { void result.current.forceSave({ t: '1' }).then((r) => { out = r }) })
    act(() => { result.current.scheduleSave({ t: '2' }) })
    await act(async () => { d.pending[0]!.resolve({ ok: true }) })
    expect(out).toBeUndefined()
    expect(d.saveFn.mock.calls[1]![0]).toEqual({ t: '2' })
    await act(async () => { d.pending[1]!.resolve({ ok: true }) })
    expect(out).toEqual({ ok: true })
  })

  it('cópia achada ao abrir não vai ao servidor sozinha e é preservada', async () => {
    store.set(KEY, JSON.stringify({ t: 'antigo' }))
    const saveFn = vi.fn().mockResolvedValue({ ok: true })
    const { result } = setup(saveFn)
    act(() => { window.dispatchEvent(new Event('online')) })
    await tick(10000)
    expect(saveFn).not.toHaveBeenCalled()
    expect(result.current.hasUnsavedChanges).toBe(false)
    act(() => { result.current.scheduleSave({ t: 'tela' }) })
    await tick(3000)
    expect(saveFn.mock.calls).toEqual([[{ t: 'tela' }]])
    expect([...store.values()]).toContain(JSON.stringify({ t: 'antigo' }))
  })

  it('evento online depois de salvo não reenvia', async () => {
    const saveFn = vi.fn().mockResolvedValue({ ok: true })
    const { result } = setup(saveFn)
    await act(async () => { result.current.saveNow({ t: 'a' }) })
    await act(async () => { window.dispatchEvent(new Event('online')) })
    expect(saveFn).toHaveBeenCalledTimes(1)
  })

  it('localStorage bloqueado ou cheio não quebra o salvamento', async () => {
    const boom = () => { throw new Error('QuotaExceededError') }
    Object.defineProperty(globalThis, 'localStorage', {
      value: { getItem: boom, setItem: boom, removeItem: boom }, writable: true, configurable: true,
    })
    const saveFn = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true })
    const { result } = setup(saveFn)
    act(() => { result.current.scheduleSave({ t: 'a' }) })
    await tick(3000)
    expect(result.current.state).toBe('error')
    await tick(2000)
    expect(result.current.state).toBe('saved')
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
    await act(async () => { result.current.saveNow({ t: 'b' }) })
    expect(result.current.state).toBe('offline')
  })
})

describe('useAutosave: envio que nunca responde', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    store.clear()
    Object.defineProperty(globalThis, 'localStorage', { value: storage, writable: true, configurable: true })
    Object.defineProperty(navigator, 'onLine', { value: true, writable: true, configurable: true })
  })
  afterEach(() => { vi.useRealTimers() })

  it('a cópia local é escrita antes do envio', async () => {
    const { saveFn } = deferred()
    const { result } = setup(saveFn)
    act(() => { result.current.saveNow({ t: 'a' }) })
    expect(JSON.parse(store.get(KEY)!)).toEqual({ t: 'a' })
  })

  it('após 45 s vira falha, libera a fila e o próximo envio sai', async () => {
    const { saveFn } = deferred()
    const { result } = setup(saveFn)
    let done: Result | undefined
    act(() => { void result.current.forceSave({ t: 'a' }).then((r) => { done = r }) })
    await tick(44_000)
    expect(result.current.state).toBe('saving')
    await tick(1000)
    expect(result.current.state).toBe('error')
    expect(done).toEqual({ ok: false })
    expect(JSON.parse(store.get(KEY)!)).toEqual({ t: 'a' })
    act(() => { result.current.saveNow({ t: 'b' }) })
    expect(saveFn).toHaveBeenCalledTimes(2)
    expect(saveFn.mock.calls[1]![0]).toEqual({ t: 'b' })
  })

  it('resposta que chega depois do limite não marca Salvo nem solta a fila', async () => {
    const { saveFn, pending } = deferred()
    const { result } = setup(saveFn)
    act(() => { result.current.saveNow({ t: 'a' }) })
    await tick(45_000)
    act(() => { result.current.saveNow({ t: 'b' }) })
    await act(async () => { pending[0]!.resolve({ ok: true }) })
    expect(result.current.state).toBe('saving')
    expect(result.current.hasUnsavedChanges).toBe(true)
    expect(JSON.parse(store.get(KEY)!)).toEqual({ t: 'b' })
    // A fila continua presa ao segundo envio: um terceiro espera por ele.
    act(() => { result.current.saveNow({ t: 'c' }) })
    expect(saveFn).toHaveBeenCalledTimes(2)
    await act(async () => { pending[1]!.resolve({ ok: true }) })
    expect(saveFn).toHaveBeenCalledTimes(3)
  })
})

describe('useAutosave: publicado (guarded) só envia o confirmado', () => {
  beforeEach(() => {
    store.clear()
    Object.defineProperty(globalThis, 'localStorage', { value: storage, writable: true, configurable: true })
    Object.defineProperty(navigator, 'onLine', { value: true, writable: true, configurable: true })
  })

  it('edição durante o envio não vai junto', async () => {
    const { saveFn, pending } = deferred()
    const { result } = setup(saveFn, 'guarded')
    let done: Result | undefined
    act(() => { void result.current.forceSave({ t: '1' }, { untilLatest: false }).then((r) => { done = r }) })
    act(() => { result.current.scheduleSave({ t: '2' }) })
    await act(async () => { pending[0]!.resolve({ ok: true }) })
    expect(saveFn).toHaveBeenCalledTimes(1)
    expect(done).toEqual({ ok: true })
    expect(result.current.hasUnsavedChanges).toBe(true)
  })

  it('confirmação na fila sai com o texto confirmado, não com o digitado depois', async () => {
    const { saveFn, pending } = deferred()
    const { result } = setup(saveFn, 'guarded')
    act(() => { void result.current.forceSave({ t: '0' }, { untilLatest: false }) })
    act(() => { void result.current.forceSave({ t: '1' }, { untilLatest: false }) })
    act(() => { result.current.scheduleSave({ t: '2' }) })
    await act(async () => { pending[0]!.resolve({ ok: true }) })
    expect(saveFn).toHaveBeenCalledTimes(2)
    expect(saveFn.mock.calls[1]![0]).toEqual({ t: '1' })
    await act(async () => { pending[1]!.resolve({ ok: true }) })
    expect(result.current.hasUnsavedChanges).toBe(true)
  })
})

describe('useAutosave: cópia recuperada', () => {
  const recovered = () => [...store.keys()].filter((k) => k.startsWith('editor-recovered-ed-1-'))

  beforeEach(() => {
    store.clear()
    vi.useFakeTimers({ now: 1_000_000 })
    Object.defineProperty(globalThis, 'localStorage', { value: storage, writable: true, configurable: true })
    Object.defineProperty(navigator, 'onLine', { value: true, writable: true, configurable: true })
  })
  afterEach(() => { vi.useRealTimers() })

  it('a mesma sobra aberta duas vezes gera uma cópia só', async () => {
    store.set(KEY, '{"t":"velho"}')
    setup(vi.fn()).unmount()
    await tick(1000)
    store.set(KEY, '{"t":"velho"}')
    setup(vi.fn())
    expect(recovered()).toHaveLength(1)
    expect(store.has(KEY)).toBe(false)
  })

  it('se a cópia não pode ser movida, a chave ativa fica intacta mesmo depois de salvar', async () => {
    store.set(KEY, '{"t":"velho"}')
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        ...storage,
        setItem: (k: string, v: string) => {
          if (k.startsWith('editor-recovered-')) throw new Error('QuotaExceededError')
          store.set(k, v)
        },
      },
      writable: true,
      configurable: true,
    })
    const saveFn = vi.fn().mockResolvedValue({ ok: true })
    const { result } = setup(saveFn)
    await act(async () => { result.current.saveNow({ t: 'novo' }) })
    expect(saveFn).toHaveBeenCalledTimes(1)
    expect(result.current.state).toBe('saved')
    expect(store.get(KEY)).toBe('{"t":"velho"}')
  })
})

describe('useAutosave: sobras', () => {
  beforeEach(() => {
    store.clear()
    vi.useFakeTimers()
    Object.defineProperty(globalThis, 'localStorage', { value: storage, writable: true, configurable: true })
    Object.defineProperty(navigator, 'onLine', { value: true, writable: true, configurable: true })
  })
  afterEach(() => { vi.useRealTimers() })

  it('o debounce não reenvia o texto que já foi', async () => {
    const { saveFn, pending } = deferred()
    const { result } = setup(saveFn)
    act(() => { void result.current.forceSave({ t: '1' }) })
    act(() => { result.current.scheduleSave({ t: '2' }) })
    await act(async () => { pending[0]!.resolve({ ok: true }) })
    await act(async () => { pending[1]!.resolve({ ok: true }) })
    await tick(3000)
    expect(saveFn).toHaveBeenCalledTimes(2)
  })

  it('desmontar com mudança pendente guarda a cópia', () => {
    const hook = setup(vi.fn())
    act(() => { hook.result.current.scheduleSave({ t: 'a' }) })
    hook.unmount()
    expect(JSON.parse(store.get(KEY)!)).toEqual({ t: 'a' })
  })

  it('desmontar sem mudança não cria cópia', () => {
    setup(vi.fn()).unmount()
    expect(store.has(KEY)).toBe(false)
  })
})
