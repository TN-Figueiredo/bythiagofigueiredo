// @vitest-environment jsdom
/** A failed save stays 10 s, one per item, and leaves when that item saves. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, cleanup, fireEvent } from '@testing-library/react'
import { readdirSync, readFileSync } from 'fs'
import path from 'path'
import { toast } from 'sonner'
import { CmsToaster } from '@/app/cms/(authed)/_shared/cms-toaster'
import { PipelineBodyEditor } from '@/app/cms/(authed)/pipeline/_components/pipeline-body-editor'

const save = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ usePathname: () => '/cms/pipeline/items/a' }))
vi.mock('@/app/cms/(authed)/pipeline/actions', () => ({
  updatePipelineItem: save,
  getPipelineItem: async () => ({ ok: true, data: { id: 'a', version: 2, body_content: 'de fora' } }),
}))

const FAILED = 'Não salvou. O texto continua na tela: toque em Salvar antes de sair.'
const CONFLICT = 'Não salvou: este item mudou em outro lugar. Copie seu texto e recarregue a página.'
const ok = { ok: true, data: { version: 2 } }
const fail = { ok: false, error: 'net' }

const editor = (itemId: string) => <PipelineBodyEditor itemId={itemId} version={1} initialContent="x" format="video" code="V-1" />
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
async function pressSave() {
  fireEvent.keyDown(document, { key: 's', ctrlKey: true })
  await wait(100)
}

describe('failed save toast', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    save.mockReset()
  })
  afterEach(async () => {
    act(() => { toast.dismiss() })
    await wait(1000)
    cleanup()
    vi.useRealTimers()
  })

  it('shows the text for 10 s, with a close button', async () => {
    save.mockResolvedValue(fail)
    render(<><CmsToaster />{editor('a')}</>)
    await pressSave()
    expect(screen.getByText(FAILED)).toBeTruthy()
    expect(document.querySelector('[data-sonner-toast] [data-close-button]')).toBeTruthy()
    await wait(9000)
    expect(screen.queryByText(FAILED)).toBeTruthy()
    await wait(1500)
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
