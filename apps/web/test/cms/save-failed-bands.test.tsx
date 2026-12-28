// @vitest-environment jsdom
/** Failed saves stay at the top of the screen until the text is saved. */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, renderHook, screen, within, act, cleanup, fireEvent } from '@testing-library/react'
import { SaveFailedBands } from '@/app/cms/(authed)/_shared/save-failed-bands'
import { saveFailed, clearSaveFailed, resetSaveFailures, orphanSaveFailure, toCopyText, useHoldSaveIds } from '@/app/cms/(authed)/_shared/save-failed'

const MSG = 'Não salvou. Não feche a página.'
const retryBtn = () => screen.getByRole('button', { name: 'Tentar de novo' }) as HTMLButtonElement

describe('save failed bands', () => {
  afterEach(() => { cleanup(); act(() => resetSaveFailures()); vi.useRealTimers() })

  it('stays, has no close button, and leaves only when the text saves', () => {
    vi.useFakeTimers()
    render(<SaveFailedBands />)
    act(() => saveFailed('a'))
    act(() => { vi.advanceTimersByTime(60_000) })
    expect(screen.getByRole('alert').textContent).toBe(MSG)
    expect(screen.queryByRole('button', { name: /fechar/i })).toBeNull()
    act(() => clearSaveFailed('a'))
    expect(screen.queryByText(MSG)).toBeNull()
  })

  it('shows one band per failure and does not steal focus', () => {
    render(<><input aria-label="x" /><SaveFailedBands /></>)
    screen.getByLabelText('x').focus()
    act(() => { saveFailed('a'); saveFailed('a'); saveFailed('b') })
    expect(screen.getAllByRole('alert')).toHaveLength(2)
    expect(document.activeElement).toBe(screen.getByLabelText('x'))
  })

  it('waits while trying again, and does not alert a second time', async () => {
    let done!: () => void
    const retry = vi.fn(() => new Promise<void>((r) => { done = r }))
    render(<SaveFailedBands />)
    act(() => saveFailed('a', { retry }))
    fireEvent.click(retryBtn())
    expect(screen.getByText('Tentando salvar...')).toBeTruthy()
    expect(retryBtn().disabled).toBe(true)
    await act(async () => { saveFailed('a', { retry }); done() })
    expect(screen.getByText(MSG)).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(retryBtn().disabled).toBe(false)
  })

  it('copies the text before reloading, and asks when it was not copied', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const reload = vi.fn()
    render(<SaveFailedBands reload={reload} />)
    act(() => saveFailed('a', { movedText: 'meu texto' }))
    expect(screen.getByText('Não salvou: mudou em outro lugar. Copie antes de recarregar.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Recarregar' }))
    expect(screen.getByRole('alertdialog').textContent).toContain('Recarregar apaga o que está só nesta tela.')
    expect(reload).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copiar texto' })) })
    expect(writeText).toHaveBeenCalledWith('meu texto')
    expect(screen.getByText('Texto copiado. Agora pode recarregar.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Recarregar' }))
    expect(reload).toHaveBeenCalled()
  })

  it('the reload question holds the keyboard, closes with Esc and gives the focus back', () => {
    render(<><SaveFailedBands /><button type="button">atrás</button></>)
    act(() => saveFailed('a', { movedText: 'x' }))
    const reloadBtn = screen.getByRole('button', { name: 'Recarregar' })
    reloadBtn.focus()
    fireEvent.click(reloadBtn)
    const box = screen.getByRole('alertdialog')
    const [cancel, confirm] = within(box).getAllByRole('button') as [HTMLElement, HTMLElement]
    expect(document.activeElement).toBe(cancel)
    fireEvent.keyDown(cancel, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(confirm)
    fireEvent.keyDown(confirm, { key: 'Tab' })
    expect(document.activeElement).toBe(cancel)
    fireEvent.keyDown(cancel, { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(document.activeElement).toBe(reloadBtn)
  })

  it('with two bands, a copied one still asks before reloading, and only the last copy counts', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => {}) }, configurable: true })
    const reload = vi.fn()
    render(<SaveFailedBands reload={reload} />)
    act(() => { saveFailed('a', { movedText: 'A' }); saveFailed('b', { movedText: 'B' }) })
    const copyAt = (i: number) => act(async () => { fireEvent.click(screen.getAllByRole('button', { name: /^(Copiar texto|Copiado)$/ })[i]!) })
    await copyAt(0)
    fireEvent.click(screen.getAllByRole('button', { name: 'Recarregar' })[0]!)
    expect(reload).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }))
    await copyAt(1)
    expect(screen.getAllByRole('button', { name: /^(Copiar texto|Copiado)$/ }).map((b) => b.textContent)).toEqual(['Copiar texto', 'Copiado'])
  })

  it('copies typed angle brackets as they are, and drops real markup', () => {
    expect(toCopyText('a <meu> "x" < b')).toBe('a <meu> "x" < b')
    expect(toCopyText('<p>um</p><p>dois</p>')).toBe('um\n\ndois')
  })

  const MOVED = 'Não salvou: mudou em outro lugar. Copie antes de recarregar.'
  const copy = async () => {
    const writeText = vi.fn(async (_t: string) => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copiar texto' })) })
    return writeText.mock.calls[0]![0]
  }

  it('a live screen holding the id keeps the older text as a copy-only band', async () => {
    render(<SaveFailedBands />)
    act(() => saveFailed('a', { text: 'antigo', retry: vi.fn() }))
    const hook = renderHook(({ ids }) => useHoldSaveIds(ids), { initialProps: { ids: ['a'] }, reactStrictMode: true })
    expect(screen.getByText(MOVED)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull()
    act(() => saveFailed('a', { text: 'novo', retry: vi.fn() }))
    // Mudar a lista não torna órfã a faixa da própria tela.
    hook.rerender({ ids: ['a', 'b'] })
    expect(screen.getByRole('alert').textContent).toBe(MSG)
    act(() => clearSaveFailed('a'))
    expect(screen.queryByText(MSG)).toBeNull()
    expect(await copy()).toBe('antigo')
  })

  it('an emptied field has nothing to copy: the band keeps its retry', () => {
    render(<SaveFailedBands />)
    act(() => saveFailed('a', { text: '', retry: vi.fn() }))
    renderHook(() => useHoldSaveIds(['a']))
    expect(retryBtn()).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Copiar texto' })).toBeNull()
  })

  it('a late empty failure of a closed screen leaves the live band alone', () => {
    render(<SaveFailedBands />)
    renderHook(() => useHoldSaveIds(['a']))
    const live = vi.fn()
    act(() => saveFailed('a', { text: 'novo', retry: live }))
    act(() => saveFailed('a', { text: '', retry: vi.fn(), dead: true }))
    fireEvent.click(retryBtn())
    expect(live).toHaveBeenCalledTimes(1)
  })

  it('a screen that may not write again never leaves a retry behind', () => {
    render(<SaveFailedBands />)
    act(() => saveFailed('a', { text: '', retry: vi.fn() }))
    act(() => orphanSaveFailure('a'))
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('a conflict with nothing typed does not wipe the clipboard', () => {
    render(<SaveFailedBands />)
    act(() => saveFailed('a', { movedText: '' }))
    expect(screen.queryByRole('button', { name: 'Copiar texto' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Recarregar' })).toBeTruthy()
  })

  it('a late failure of a closed screen does not take the place of the live one', async () => {
    render(<SaveFailedBands />)
    const hook = renderHook(() => useHoldSaveIds(['a']))
    act(() => saveFailed('a', { retry: vi.fn() }))
    act(() => saveFailed('a', { text: 'atrasado', retry: vi.fn(), dead: true }))
    expect(screen.getAllByRole('button', { name: 'Tentar de novo' })).toHaveLength(1)
    expect(await copy()).toBe('atrasado')
    hook.unmount()
    act(() => { clearSaveFailed('a'); saveFailed('a', { text: 'sem tela viva', retry: vi.fn(), dead: true }) })
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy()
  })

  it('the layout band gives way to the screen band', () => {
    const view = render(<><SaveFailedBands layout /><div data-testid="screen"><SaveFailedBands /></div></>)
    act(() => saveFailed('a'))
    expect(screen.getAllByText(MSG)).toHaveLength(1)
    expect(screen.getByTestId('screen').textContent).toContain(MSG)
    view.rerender(<><SaveFailedBands layout /></>)
    expect(screen.getAllByText(MSG)).toHaveLength(1)
  })
})
