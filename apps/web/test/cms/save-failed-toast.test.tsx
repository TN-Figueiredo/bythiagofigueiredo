// @vitest-environment jsdom
/** A failed text save stays on screen, one per item, and leaves only when that item saves. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, cleanup, fireEvent } from '@testing-library/react'
import { readdirSync, readFileSync } from 'fs'
import path from 'path'
import { toast } from 'sonner'
import { CmsToaster } from '@/app/cms/(authed)/_shared/cms-toaster'
import { resetSaveFailures } from '@/app/cms/(authed)/_shared/save-failed'
import { PipelineBodyEditor } from '@/app/cms/(authed)/pipeline/_components/pipeline-body-editor'

const save = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ usePathname: () => '/cms/pipeline/items/a' }))
vi.mock('@/app/cms/(authed)/pipeline/actions', () => ({
  updatePipelineItem: save,
  getPipelineItem: async () => ({ ok: true, data: { id: 'a', version: 2, body_content: 'de fora' } }),
}))

const FAILED = 'Não salvou. Não feche a página.'
const CONFLICT = 'Não salvou: mudou em outro lugar. Copie antes de recarregar.'
const ok = { ok: true, data: { version: 2 } }
const fail = { ok: false, error: 'net' }

const editor = (itemId: string) => <PipelineBodyEditor itemId={itemId} version={1} initialContent="x" format="video" code="V-1" />
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
async function pressSave() {
  fireEvent.keyDown(document, { key: 's', ctrlKey: true })
  await wait(100)
}

describe('failed save of the body text', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    save.mockReset()
  })
  afterEach(async () => {
    act(() => { toast.dismiss(); resetSaveFailures() })
    await wait(1000)
    cleanup()
    vi.useRealTimers()
  })

  it('stays on screen, outside the toasts, with no close button', async () => {
    save.mockResolvedValue(fail)
    render(<><CmsToaster />{editor('a')}</>)
    await pressSave()
    await wait(60_000)
    expect(screen.getByText(FAILED)).toBeTruthy()
    expect(document.querySelector('[data-sonner-toast]')).toBeNull()
    expect(screen.queryByRole('button', { name: /fechar|close/i })).toBeNull()
  })

  it('"Tentar de novo" sends the text again and the band leaves', async () => {
    save.mockResolvedValue(fail)
    render(<><CmsToaster />{editor('a')}</>)
    await pressSave()
    save.mockResolvedValue(ok)
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await wait(100)
    expect(save).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(FAILED)).toBeNull()
  })

  it('does not stack on repeated failures and leaves when the item saves', async () => {
    save.mockResolvedValue(fail)
    render(<><CmsToaster />{editor('a')}</>)
    await pressSave()
    await pressSave()
    expect(screen.getAllByText(FAILED)).toHaveLength(1)
    save.mockResolvedValue(ok)
    await pressSave()
    await wait(1000)
    expect(screen.queryByText(FAILED)).toBeNull()
  })

  it('is not dismissed by the save of another item', async () => {
    save.mockResolvedValue({ ok: false, error: 'Version conflict' })
    const view = render(<><CmsToaster />{editor('a')}</>)
    await pressSave()
    expect(screen.getByText(CONFLICT)).toBeTruthy()
    view.rerender(<><CmsToaster />{editor('b')}</>)
    save.mockResolvedValue(ok)
    await pressSave()
    await wait(1000)
    expect(screen.queryByText(CONFLICT)).toBeTruthy()
  })

  it('no longer promises a reload anywhere in the CMS', () => {
    const root = path.resolve(__dirname, '../../src/app/cms')
    const found = (readdirSync(root, { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && readFileSync(path.join(root, f), 'utf8').includes('Recarregando...'))
    expect(found).toEqual([])
  })
})
