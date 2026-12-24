// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { NavigationGuard } from '@/app/cms/(authed)/_shared/editor/navigation-guard'

const followed = vi.fn()
// O link do Next navega no onClick (fase de bolha); aqui o espião faz esse papel.
function page(props: { pending: () => boolean; onSave: () => Promise<{ ok: boolean }> }) {
  return render(
    <>
      <NavigationGuard hasUnsavedChanges={false} holdLinksWhen={props.pending} onSave={props.onSave} />
      <a href="/cms/blog" onClick={(e) => { followed(); e.preventDefault() }}>Blog</a>
    </>,
  )
}
const flush = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const click = (init?: object) => fireEvent.click(screen.getByText('Blog'), init)

describe('NavigationGuard: a link waits for the pending save', () => {
  beforeEach(() => { vi.useFakeTimers(); followed.mockClear() })
  afterEach(() => { vi.useRealTimers() })

  it('follows the link only after the save answers', async () => {
    let answer!: (v: { ok: boolean }) => void
    page({ pending: () => true, onSave: () => new Promise((r) => { answer = r }) })
    click()
    await flush()
    click()
    expect(followed).not.toHaveBeenCalled()
    await act(async () => answer({ ok: true }))
    await flush()
    expect(followed).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it.each([
    ['the save fails', async () => ({ ok: false })],
    ['the save throws', () => Promise.reject(new Error('net'))],
    ['the save takes too long', () => new Promise<{ ok: boolean }>(() => {})],
  ])('asks before leaving when %s', async (_n, onSave) => {
    page({ pending: () => true, onSave })
    click()
    await flush(4000)
    expect(followed).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeTruthy()
    fireEvent.click(screen.getByText('Descartar'))
    expect(followed).toHaveBeenCalledTimes(1)
  })

  it('lets the link through when nothing is pending or it opens elsewhere', async () => {
    const onSave = vi.fn(async () => ({ ok: true }))
    let pending = false
    page({ pending: () => pending, onSave })
    click()
    pending = true
    click({ metaKey: true })
    expect(followed).toHaveBeenCalledTimes(2)
    expect(onSave).not.toHaveBeenCalled()
  })

  it('drops the wait when the screen goes away', async () => {
    let answer!: (v: { ok: boolean }) => void
    const guard = <NavigationGuard hasUnsavedChanges={false} holdLinksWhen={() => true} onSave={() => new Promise((r) => { answer = r })} />
    const link = <a href="/cms/blog" onClick={(e) => { followed(); e.preventDefault() }}>Blog</a>
    const view = render(<>{guard}{link}</>)
    click()
    await flush()
    view.rerender(<>{null}{link}</>)
    await act(async () => answer({ ok: true }))
    await flush()
    expect(followed).not.toHaveBeenCalled()
  })

  it.each([
    [undefined, 'Salvando antes de sair…'],
    ['Saving before leaving…', 'Saving before leaving…'],
  ])('announces the wait (label %s)', async (waitingLabel, said) => {
    let answer!: (v: { ok: boolean }) => void
    render(
      <>
        <NavigationGuard hasUnsavedChanges={false} holdLinksWhen={() => true} waitingLabel={waitingLabel}
          onSave={() => new Promise((r) => { answer = r })} />
        <a href="/cms/blog" onClick={(e) => e.preventDefault()}>Blog</a>
      </>,
    )
    const status = screen.getByRole('status')
    expect(status.textContent).toBe('')
    click()
    await flush()
    expect(status.textContent).toBe(said)
    await act(async () => answer({ ok: true }))
    await flush()
    expect(status.textContent).toBe('')
  })

  it('lets the router rewrite the same address while there are unsaved changes', async () => {
    render(<NavigationGuard hasUnsavedChanges />)
    act(() => {
      window.history.pushState({}, '', window.location.pathname)
      window.history.replaceState({}, '', `${window.location.pathname}#x`)
    })
    await flush()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
