// @vitest-environment jsdom
/** Leaving a research document while the text is not stored yet. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import type { ResearchItemFull } from '@/lib/pipeline/research-types'
import { ResearchDoc } from '@/app/cms/(authed)/pipeline/research/_components/research-doc'

const save = vi.hoisted(() => vi.fn())
// Um objeto só, como o roteador do Next: um novo a cada render reenviaria o texto que falhou.
const router = vi.hoisted(() => ({ refresh: () => {} }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/app/cms/(authed)/pipeline/research/actions', () => ({ saveResearchItem: save, updateResearchStatus: vi.fn() }))
vi.mock('@/app/cms/(authed)/pipeline/research/_components/tiptap-editor', () => ({
  TipTapEditor: ({ onChange }: { onChange: (html: string) => void }) => (
    <input aria-label="body" onChange={(e) => onChange(e.target.value)} />
  ),
}))

const item = {
  id: 'item-1', title: 'T', topic_id: null, theme_id: null, source: 'cowork', summary: null, content_json: null,
  content_md: null, content_html: '', status: 'fresca', word_count: 0, read_min: 1, pinned: false,
  takeaways: [], sources: [], version: 1, created_at: '2026-06-01T00:00:00Z', updated_at: '2026-06-01T00:00:00Z', linked_items: [],
} as unknown as ResearchItemFull

type Answer = { ok: boolean; error?: string }
const followed = vi.fn()
const answers: Array<(r: Answer) => void> = []
const hang = () => new Promise<Answer>((r) => { answers.push(r) })
const fail = { ok: false, error: 'net' }

const open = () => render(
  <>
    <ResearchDoc item={item} onBack={vi.fn()} onItemUpdated={vi.fn()} />
    <a href="/cms/blog" onClick={(e) => { followed(); e.preventDefault() }}>Blog</a>
  </>,
)
const flush = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const type = (value: string) => fireEvent.change(screen.getByLabelText('body'), { target: { value } })
const leave = () => fireEvent.click(screen.getByText('Blog'))
const sent = () => save.mock.calls.map((c) => (c[2] as { content_html: string }).content_html)

describe('ResearchDoc: leaving with text not stored', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    followed.mockClear()
    answers.length = 0
    save.mockReset().mockResolvedValue({ ok: true, data: { version: 2 } })
  })
  afterEach(() => { cleanup(); vi.useRealTimers() })

  it('keeps the text of a failed save and sends it again on the next link', async () => {
    save.mockResolvedValueOnce(fail)
    open()
    type('v1'); await flush(700)
    leave(); await flush()
    expect(sent()).toEqual(['v1', 'v1'])
    expect(followed).toHaveBeenCalledTimes(1)
  })

  it('does not let an older failure stand against a newer stored text', async () => {
    save.mockImplementation(hang)
    open()
    type('v1'); await flush(700)
    type('v2'); await flush(700)
    await act(async () => answers[0]!(fail)); await flush()
    leave(); await flush()
    await act(async () => answers[1]!({ ok: true })); await flush()
    expect(sent()).toEqual(['v1', 'v2'])
    expect(followed).toHaveBeenCalledTimes(1)
  })

  it('does not put the older text back over a newer one', async () => {
    save.mockImplementation(hang)
    open()
    type('v1'); await flush(700)
    type('v2')
    await act(async () => answers[0]!(fail)); await flush(700)
    expect(sent()).toEqual(['v1', 'v2'])
  })

  it('sends nothing after "Descartar" on a failed save', async () => {
    save.mockResolvedValue(fail)
    const view = open()
    type('v1'); await flush(700)
    leave(); await flush()
    const before = save.mock.calls.length
    fireEvent.click(screen.getByText('Descartar'))
    view.unmount(); await flush(5000)
    expect(save).toHaveBeenCalledTimes(before)
  })

  it('drops the text queued behind a save with no answer on "Descartar"', async () => {
    save.mockImplementation(hang)
    const view = open()
    type('v1'); await flush(700)
    type('v2'); leave(); await flush(4000)
    fireEvent.click(screen.getByText('Descartar'))
    view.unmount()
    await act(async () => answers[0]!(fail)); await flush(5000)
    expect(sent()).toEqual(['v1'])
  })

  // v1 sai no clique; v2 é digitado e enfileirado durante a espera.
  const typeWhileWaiting = async () => {
    save.mockImplementation(hang)
    open()
    type('v1'); await flush(700)
    leave(); await flush()
    type('v2'); await flush(700)
    await act(async () => answers[0]!({ ok: true })); await flush()
    expect(followed).not.toHaveBeenCalled()
    expect(sent()).toEqual(['v1', 'v2'])
  }

  it('waits for the text typed while leaving', async () => {
    await typeWhileWaiting()
    await act(async () => answers[1]!({ ok: true })); await flush()
    expect(followed).toHaveBeenCalledTimes(1)
  })

  it('warns when the text typed while leaving is not stored', async () => {
    await typeWhileWaiting()
    await act(async () => answers[1]!(fail)); await flush()
    expect(followed).not.toHaveBeenCalled()
    expect(screen.getByText('Descartar')).toBeTruthy()
  })

  it('keeps one time limit for the whole wait', async () => {
    await typeWhileWaiting()
    await flush(4000 - 700)
    expect(followed).not.toHaveBeenCalled()
    expect(screen.getByText('Descartar')).toBeTruthy()
  })
})
