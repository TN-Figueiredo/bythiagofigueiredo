import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { EMPTY_VERSION, type EditorState, type VersionContent } from '@/app/cms/(authed)/blog/[id]/edit/types'

// "Remover versão" com o provider de verdade: apaga no servidor e nada recria a linha.

const toast = vi.hoisted(() => ({ dismiss: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

import { EditorProvider, useEditorState, useEditorDispatch } from '@/app/cms/(authed)/blog/[id]/edit/context'
import { LangToggle } from '@/app/cms/(authed)/blog/[id]/edit/lang-toggle'

const version = (title: string): VersionContent => ({ ...EMPTY_VERSION, fresh: false, title, slug: title.toLowerCase() })

function initial(): EditorState {
  return {
    postId: 'p1', code: 'tg-01', siteId: 's1', siteTimezone: 'America/Sao_Paulo',
    activeStage: 'rascunho', activeLang: 'en', focus: false, inspectorOpen: false, categories: [],
    content: { pt: version('Ola'), en: version('Hello') },
    shared: {
      status: 'draft', category: '', tagId: null, tags: [], hashtags: [], hook: '', synopsis: '', plevel: null,
      previousPostId: null, continuesInNext: false, keyPoints: [], pullQuote: '', notes: [], colophon: '',
      coverPrompt: '', history: [],
    },
    saveStatus: 'idle', scrollToImageId: null,
  }
}

function Probe() {
  const state = useEditorState()
  const dispatch = useEditorDispatch()
  return (
    <>
      <output data-testid="langs">{Object.keys(state.content).join(',')}</output>
      <output data-testid="active">{state.activeLang}</output>
      <button onClick={() => dispatch({ type: 'SET_TITLE', title: 'Hello 2' })}>digitar</button>
      <button onClick={() => dispatch({ type: 'SET_LANG', lang: 'pt' })}>ir-pt</button>
    </>
  )
}

const save = vi.fn()
const remove = vi.fn()

function open() {
  render(
    <EditorProvider initialState={initial()} saveAction={save} removeLocaleAction={remove}>
      <LangToggle />
      <Probe />
    </EditorProvider>,
  )
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const langs = () => screen.getByTestId('langs').textContent

async function removeEn() {
  fireEvent.click(screen.getByTestId('lang-remove-en'))
  await act(async () => { click('Remover') })
}

beforeEach(() => {
  vi.clearAllMocks()
  save.mockResolvedValue({ ok: true })
  remove.mockResolvedValue({ ok: true })
})

describe('Remover versão', () => {
  it('apaga no servidor e tira da tela, sem salvar nada depois', async () => {
    open()
    click('ir-pt')
    await removeEn()
    expect(remove).toHaveBeenCalledWith('p1', 'en')
    await waitFor(() => expect(langs()).toBe('pt'))
    expect(save).not.toHaveBeenCalled()
  })

  it.each([
    ['erro', () => remove.mockResolvedValue({ ok: false, error: 'db' })],
    ['exceção', () => remove.mockRejectedValue(new Error('rede'))],
  ])('%s: avisa e mantém o idioma', async (_n, arrange) => {
    arrange()
    open()
    click('ir-pt')
    await removeEn()
    expect(toast.error).toHaveBeenCalledWith('Não foi possível remover o idioma. Nada mudou.')
    expect(langs()).toBe('pt,en')
  })

  it('nunca salvo: sai sem erro', async () => {
    remove.mockResolvedValue({ ok: false, error: 'locale_not_found' })
    open()
    click('ir-pt')
    await removeEn()
    await waitFor(() => expect(langs()).toBe('pt'))
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('espera o salvamento em voo do idioma antes de apagar', async () => {
    let done!: (v: { ok: boolean }) => void
    save.mockImplementation(() => new Promise((r) => { done = r }))
    vi.useFakeTimers()
    open()
    click('digitar')
    await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    expect(save).toHaveBeenCalledWith('p1', 'en', expect.anything())
    click('ir-pt')
    await removeEn()
    expect(remove).not.toHaveBeenCalled()
    await act(async () => { done({ ok: true }) })
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    vi.useRealTimers()
    expect(remove).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('enquanto remove, não dá para voltar ao idioma e digitar nele', async () => {
    let done!: (v: { ok: boolean }) => void
    remove.mockImplementation(() => new Promise((r) => { done = r }))
    open()
    click('ir-pt')
    await removeEn()
    click(/^\S+ EN$/)
    expect(screen.getByTestId('active').textContent).toBe('pt')
    await act(async () => { done({ ok: true }) })
    expect(langs()).toBe('pt')
  })
})
