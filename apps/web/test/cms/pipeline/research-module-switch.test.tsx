// @vitest-environment jsdom
/** Switching between research documents: the answers arrive late, the text stays in its own. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import { resetSaveFailures } from '@/app/cms/(authed)/_shared/save-failed'
import { ResearchModule } from '@/app/cms/(authed)/pipeline/research/_components/research-module'

const getFull = vi.hoisted(() => vi.fn())
const create = vi.hoisted(() => vi.fn())
const save = vi.hoisted(() => vi.fn())
const toastError = vi.hoisted(() => vi.fn())
const router = vi.hoisted(() => ({ refresh: () => {} }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('sonner', () => ({ toast: { dismiss: vi.fn(), error: toastError, success: vi.fn() } }))
vi.mock('@/app/cms/(authed)/pipeline/research/actions', () => ({
  getResearchItemFull: getFull,
  createBlankResearchItem: create,
  saveResearchItem: save,
  updateResearchStatus: vi.fn(),
}))
vi.mock('@/app/cms/(authed)/pipeline/research/_components/tiptap-editor', () => ({
  TipTapEditor: ({ onChange }: { onChange: (html: string) => void }) => (
    <input aria-label="body" onChange={(e) => onChange(e.target.value)} />
  ),
}))
vi.mock('@/app/cms/(authed)/pipeline/research/_components/tab-pesquisas', () => ({
  TabPesquisas: ({ onOpenItem }: { onOpenItem: (id: string) => void }) => (
    <button type="button" onClick={() => onOpenItem('doc-a')}>abrir doc-a</button>
  ),
}))

const doc = (id: string, version: number) => ({
  ok: true,
  data: {
    id, title: `titulo ${id}`, theme_id: null, source: 'cowork', summary: null, content_md: null, content_html: '',
    status: 'fresca', read_min: 1, takeaways: [], version, updated_at: '2026-06-01T00:00:00Z',
  },
})
const versions: Record<string, number> = { 'doc-a': 5, 'doc-b': 1 }

const answers: Record<string, () => void> = {}
let created: () => void
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
const click = async (text: string) => { fireEvent.click(screen.getByText(text)); await flush() }
const answer = async (id: string) => { answers[id]!(); await flush() }
const shown = () => screen.queryByRole('heading', { name: /^titulo / })?.textContent ?? null
const type = (value: string) => fireEvent.change(screen.getByLabelText('body'), { target: { value } })
const savedIds = () => save.mock.calls.map((c) => c[0] as string)

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => 'dismissed', setItem: vi.fn() })
  window.history.replaceState(null, '', '#pesquisas')
  getFull.mockReset().mockImplementation((id: string) =>
    new Promise((r) => { answers[id] = () => r(doc(id, versions[id]!)) }))
  create.mockReset().mockImplementation(() =>
    new Promise((r) => { created = () => r({ ok: true, data: { id: 'doc-b' } }) }))
  save.mockReset().mockImplementation(async (id: string, version: number) =>
    version === versions[id] ? { ok: true, data: { version } } : { ok: false, error: 'version' })
  toastError.mockReset()
  render(<ResearchModule items={[]} stats={{ total: 0, fresca: 0, analise: 0, aplicada: 0, arquivada: 0 }} focos={[]} decisions={[]} themes={[]} nowMs={0} />)
})
afterEach(() => { cleanup(); resetSaveFailures(); window.history.replaceState(null, '', '#foco'); vi.unstubAllGlobals() })

/** "Nova pesquisa" em voo, clique no documento A, e a criação (doc-b) volta antes da leitura de A. */
const askAThenB = async () => {
  await click('Nova pesquisa')
  await click('abrir doc-a')
  created(); await flush()
}

describe('ResearchModule: switching documents', () => {
  it('slow A and fast B opens B', async () => {
    await askAThenB()
    await answer('doc-b')
    await answer('doc-a')
    expect(shown()).toBe('titulo doc-b')
  })

  it('does not show A while B is still loading', async () => {
    await askAThenB()
    await answer('doc-a')
    expect(shown()).toBeNull()
    expect(screen.getByText('Carregando...')).toBeTruthy()
    await answer('doc-b')
    expect(shown()).toBe('titulo doc-b')
  })

  it('never sends text typed in A to B', async () => {
    await askAThenB()
    await answer('doc-a')
    if (screen.queryByLabelText('body')) type('texto de A')
    await answer('doc-b')
    await click('Pesquisas')
    expect(savedIds()).not.toContain('doc-b')
  })

  const typeInAThenSwitch = async () => {
    await click('abrir doc-a')
    await answer('doc-a')
    type('texto de A')
    await click('Nova pesquisa')
    created(); await flush()
    await answer('doc-b')
  }

  it('stores the pending text of A in A when switching', async () => {
    await typeInAThenSwitch()
    expect(save.mock.calls).toEqual([['doc-a', 5, { content_html: 'texto de A', source: 'thiago' }]])
    expect(toastError).not.toHaveBeenCalled()
  })

  it('warns when the pending text of A is not stored', async () => {
    save.mockResolvedValue({ ok: false, error: 'net' })
    await typeInAThenSwitch()
    expect(savedIds()).toEqual(['doc-a'])
    expect(screen.getByRole('alert').textContent).toBe('Não salvou. Não feche a página.')
    expect(screen.getByRole('alert').parentElement?.textContent).toContain('titulo doc-a')
    expect(toastError).not.toHaveBeenCalled()
    save.mockResolvedValue({ ok: true, data: { version: 2 } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' })) })
    expect(savedIds()).toEqual(['doc-a', 'doc-a'])
    expect(screen.queryByRole('alert')).toBeNull()
    expect(shown()).toBe('titulo doc-b')
  })
})
