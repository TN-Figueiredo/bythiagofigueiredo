import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { lazy, Suspense, createElement, type ComponentType } from 'react'
import type { Editor } from '@tiptap/react'

// Trocar de idioma troca o texto do editor: TipTapEditor e etapas de verdade.

vi.mock('sonner', () => ({ toast: { dismiss: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() } }))
// next/dynamic carregando o componente real.
vi.mock('next/dynamic', () => ({
  default: (loader: () => Promise<{ default: ComponentType<object> }>) => {
    const Real = lazy(loader)
    return (props: object) => createElement(Suspense, { fallback: null }, createElement(Real, props))
  },
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }))
vi.mock('@/app/cms/(authed)/blog/[id]/edit/blog-cowork-button', () => ({ BlogCoworkButton: () => null }))
vi.mock('@/app/cms/(authed)/blog/[id]/edit/use-pipeline-draft-poll', () => ({ usePipelineDraftPoll: () => {} }))
const { publishPost, archivePost, movePost } = vi.hoisted(() => ({ publishPost: vi.fn(), archivePost: vi.fn(), movePost: vi.fn() }))
vi.mock('@/app/cms/(authed)/blog/[id]/edit/actions', () => ({ publishPost, archivePost }))
vi.mock('@/app/cms/(authed)/blog/[id]/edit/hashtag-actions', () => ({ createHashtag: vi.fn() }))
vi.mock('@/app/cms/(authed)/blog/actions', () => ({ movePost }))
vi.mock('@/app/cms/(authed)/blog/_tabs/editorial/schedule-modal', () => ({
  ScheduleModal: ({ isOpen, onConfirm }: { isOpen: boolean; onConfirm: (d: string) => void }) =>
    isOpen ? <button onClick={() => onConfirm('2999-01-01T12:00:00.000Z')}>confirmar-agendamento</button> : null,
}))
vi.mock('@/app/cms/(authed)/blog/[id]/edit/pipeline-actions', () => ({ swapBlogDirection: vi.fn() }))

import * as ctx from '@/app/cms/(authed)/blog/[id]/edit/context'
import { ActionBar } from '@/app/cms/(authed)/blog/[id]/edit/action-bar'
import { LangToggle } from '@/app/cms/(authed)/blog/[id]/edit/lang-toggle'
import { InspDistribuicao } from '@/app/cms/(authed)/blog/[id]/edit/inspector/insp-distribuicao'
import { InspArquivar } from '@/app/cms/(authed)/blog/[id]/edit/inspector/insp-arquivar'
import { DocumentCanvas } from '@/app/cms/(authed)/blog/[id]/edit/editor-client'
import { EMPTY_VERSION } from '@/app/cms/(authed)/blog/[id]/edit/types'

const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

type Initial = Parameters<typeof ctx.EditorProvider>[0]['initialState']

function mount({ withEn = true, stage = 'rascunho', coverReady = false, over = {}, inspector = false } = {}) {
  const save = vi.fn().mockResolvedValue({ ok: true })
  const initialState = {
    postId: 'p1', pipelineItemId: null, code: 'tg-01', siteId: 's1', siteTimezone: 'America/Sao_Paulo',
    activeStage: stage, editMode: 'edit', activeLang: 'pt', focus: false, inspectorOpen: false,
    categories: [],
    content: {
      pt: { ...EMPTY_VERSION, title: 'Título PT', slug: 'a', excerpt: 'resumo pt', body: doc('corpo em português'), words: 3, coverReady, ...over },
      ...(withEn
        ? { en: { ...EMPTY_VERSION, title: 'Title EN', slug: 'o', excerpt: 'en summary', body: doc('english body'), words: 2, coverReady } }
        : {}),
    },
    shared: {
      status: 'draft', category: '', tagId: null, tags: [], hashtags: [], hook: '', synopsis: '',
      plevel: null, previousPostId: null, continuesInNext: false, keyPoints: [],
      pullQuote: '', notes: [], colophon: '', coverPrompt: '', imagePrompts: {}, history: [],
    },
    saveStatus: 'idle', scrollToImageId: null,
  } as Initial
  let state!: ReturnType<typeof ctx.useEditorState>
  let dispatch!: ReturnType<typeof ctx.useEditorDispatch>
  function Probe() {
    state = ctx.useEditorState()
    dispatch = ctx.useEditorDispatch()
    return null
  }
  render(
    <ctx.EditorProvider initialState={initialState} saveAction={save}>
      <Probe />
      <ActionBar />
      <LangToggle />
      <DocumentCanvas />
      {inspector && <InspDistribuicao />}
      {inspector && <InspArquivar />}
    </ctx.EditorProvider>,
  )
  return { save, state: () => state, dispatch: (a: Parameters<typeof dispatch>[0]) => dispatch(a) }
}

const prose = () => document.querySelector('.ProseMirror') as HTMLElement & { editor: Editor }
const shown = async (text: string) => waitFor(() => expect(prose()?.textContent).toBe(text))
const type = (text: string) => act(() => { prose().editor.commands.insertContentAt(prose().editor.state.doc.content.size - 1, text) })
const toLang = (name: RegExp) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
const EN = /^\S+ EN$/
const PT = /^\S+ PT-BR$/
const bodyOf = (s: ReturnType<ReturnType<typeof mount>['state']>, lang: 'pt' | 'en') => JSON.stringify(s.content[lang]!.body)

describe('blog/[id]: trocar de idioma troca o texto', () => {
  it('mostra o outro texto, grava só no idioma da tela e traz de volta o digitado', async () => {
    const t = mount()
    await shown('corpo em português')
    await type(' digitado')
    await toLang(EN)
    await shown('english body')
    expect((screen.getByTestId('doc-title') as HTMLTextAreaElement).value).toBe('Title EN')
    expect(screen.getByTestId('doc-dek').textContent).toBe('en summary')
    await type(' typed')
    expect(bodyOf(t.state(), 'en')).toContain('english body typed')
    expect(bodyOf(t.state(), 'pt')).toContain('corpo em português digitado')
    expect(bodyOf(t.state(), 'pt')).not.toContain('typed')
    await toLang(PT)
    await shown('corpo em português digitado')
    expect(screen.getByTestId('doc-dek').textContent).toBe('resumo pt')
    // O que foi gravado antes de cada troca foi para o idioma certo.
    for (const [, locale, data] of t.save.mock.calls as [string, string, { content_json: unknown }][]) {
      const sent = JSON.stringify(data.content_json)
      expect(sent).toContain(locale === 'en' ? 'english' : 'português')
    }
    expect(t.save.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('desfazer no outro idioma não traz o texto do anterior', async () => {
    mount()
    await shown('corpo em português')
    await type(' digitado')
    await toLang(EN)
    await shown('english body')
    act(() => { prose().editor.commands.undo() })
    expect(prose().textContent).toBe('english body')
  })

  it('idioma novo abre vazio', async () => {
    const t = mount({ withEn: false })
    await shown('corpo em português')
    await act(async () => { fireEvent.click(screen.getByTestId('lang-add')) })
    await shown('')
    expect(screen.getByTestId('doc-dek').textContent).toBe('')
    expect((screen.getByTestId('doc-title') as HTMLTextAreaElement).value).toBe('')
    await type('hello')
    expect(bodyOf(t.state(), 'en')).toContain('hello')
    expect(bodyOf(t.state(), 'pt')).not.toContain('hello')
  })

  it('emissão atrasada do editor anterior cai no idioma dele', async () => {
    const t = mount()
    await shown('corpo em português')
    const old = prose().editor
    fireEvent.click(screen.getByRole('button', { name: EN }))
    expect(old.isDestroyed).toBe(false)
    act(() => { old.commands.insertContentAt(old.state.doc.content.size - 1, ' atrasado') })
    expect(bodyOf(t.state(), 'pt')).toContain('atrasado')
    expect(bodyOf(t.state(), 'en')).not.toContain('atrasado')
    await shown('english body')
  })

  it('etapa Ideia: título da troca é o do idioma na tela', async () => {
    mount({ stage: 'ideia' })
    const title = () => screen.getByRole('textbox', { name: 'Título de trabalho' })
    await waitFor(() => expect(title().textContent).toBe('Título PT'))
    // Digitado no contentEditable sem evento (ex.: composição pendente): não pode sobrar no outro idioma.
    title().textContent = 'Title EN'
    await toLang(EN)
    await waitFor(() => expect(title().textContent).toBe('Title EN'))
    title().textContent = 'sobra'
    await toLang(PT)
    await waitFor(() => expect(title().textContent).toBe('Título PT'))
  })
})

describe('blog/[id]: publicar em andamento', () => {
  it('trocar de idioma não libera um segundo publicar', async () => {
    publishPost.mockReset().mockReturnValue(new Promise(() => {}))
    mount({ stage: 'publicacao', coverReady: true })
    const publish = () => screen.getByRole('button', { name: /Publica/ }) as HTMLButtonElement
    await waitFor(() => expect(publish().disabled).toBe(false))
    await act(async () => { fireEvent.click(publish()) })
    await toLang(EN)
    await waitFor(() => expect(screen.getByText('Publicação · EN', { exact: false })).toBeTruthy())
    expect(publish().disabled).toBe(true)
    await act(async () => { fireEvent.click(publish()) })
    expect(publishPost).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['publicar', /^Publicar/, {}],
    ['atualizar no site', /Atualizar no site/, { published: true, dirty: true }],
  ])('%s: editor e campos ficam só de leitura até terminar', async (_n, label, over) => {
    let done!: () => void
    publishPost.mockReset().mockReturnValue(new Promise<void>((r) => { done = r }))
    const t = mount({ stage: 'publicacao', coverReady: true, over: { titleAlts: ['Outro'], ...over } })
    const button = () => screen.getByRole('button', { name: label }) as HTMLButtonElement
    const excerpt = () => screen.getByTestId('pub-excerpt') as HTMLTextAreaElement
    const alt = () => screen.getByRole('button', { name: /Outro/ }) as HTMLButtonElement
    await waitFor(() => expect(button().disabled).toBe(false))
    await act(async () => { fireEvent.click(button()) })
    expect(t.state().editMode).toBe('view')
    expect(excerpt().disabled).toBe(true)
    expect(alt().disabled).toBe(true)
    act(() => { t.dispatch({ type: 'SET_STAGE', stage: 'rascunho' }) })
    await shown('corpo em português')
    expect(prose().editor.isEditable).toBe(false)
    act(() => { t.dispatch({ type: 'SET_STAGE', stage: 'publicacao' }) })
    await act(async () => { done() })
    expect(t.state().editMode).toBe('edit')
  })
})

describe('blog/[id]: sair e voltar da etapa durante o publicar', () => {
  it('botão, lápis, hashtags e distribuição seguem travados até terminar', async () => {
    let done!: () => void
    publishPost.mockReset().mockReturnValue(new Promise<void>((r) => { done = r }))
    const t = mount({ stage: 'publicacao', coverReady: true })
    const publish = () => screen.getByRole('button', { name: /Publica/ }) as HTMLButtonElement
    const pencil = () => screen.getByTestId('editmode-toggle') as HTMLButtonElement
    const tags = () => screen.getByTestId('pub-tags').querySelector('input') as HTMLInputElement
    const dist = () => screen.getByTestId('dist-toggle-instagram') as HTMLButtonElement
    await waitFor(() => expect(publish().disabled).toBe(false))
    await act(async () => { fireEvent.click(publish()) })
    act(() => { t.dispatch({ type: 'SET_STAGE', stage: 'rascunho' }) })
    await shown('corpo em português')
    act(() => { t.dispatch({ type: 'SET_STAGE', stage: 'publicacao' }) })
    await waitFor(() => expect(screen.getByTestId('pub-tags')).toBeTruthy())
    expect(publish().disabled).toBe(true)
    expect(pencil().disabled).toBe(true)
    expect(tags().disabled).toBe(true)
    // happy-dom não propaga o disabled do fieldset; o navegador propaga.
    expect(dist().closest('fieldset')?.disabled).toBe(true)
    await act(async () => { done() })
    expect(publishPost).toHaveBeenCalledTimes(1)
    expect(t.state().editMode).toBe('edit')
    expect(pencil().disabled).toBe(false)
  })
})

describe('blog/[id]: os dois botões de atualizar no site', () => {
  it.each([
    ['etapa', 'etapa'],
    ['inspetor', 'inspetor'],
  ])('publicar pelo botão do(a) %s trava o outro', async (origem) => {
    let done!: () => void
    publishPost.mockReset().mockReturnValue(new Promise<void>((r) => { done = r }))
    mount({ stage: 'publicacao', coverReady: true, over: { published: true, dirty: true }, inspector: true })
    const inspetor = () => screen.getByTestId('dist-update') as HTMLButtonElement
    const etapa = () => screen.getAllByRole('button', { name: /Atualiza/ })
      .find((b) => b !== inspetor()) as HTMLButtonElement
    const pencil = () => screen.getByTestId('editmode-toggle') as HTMLButtonElement
    await waitFor(() => expect(etapa().disabled).toBe(false))
    await act(async () => { fireEvent.click(origem === 'etapa' ? etapa() : inspetor()) })
    expect(inspetor().disabled).toBe(true)
    expect(etapa().disabled).toBe(true)
    expect(pencil().disabled).toBe(true)
    await act(async () => { done() })
    expect(publishPost).toHaveBeenCalledTimes(1)
    expect(pencil().disabled).toBe(false)
  })
})

describe('blog/[id]: texto alternativo na etapa Imagens', () => {
  const body = { type: 'doc', content: [{ type: 'blogImage', attrs: { id: 'img-1', status: 'done', alt: '' } }] }
  const alt = () => screen.getByRole('textbox', { name: 'Texto alternativo de img-1' })

  it('sair do campo grava o alt no corpo e no payload', async () => {
    const t = mount({ stage: 'imagens', over: { body } })
    await screen.findByRole('textbox', { name: 'Texto alternativo de img-1' }, { timeout: 10_000 })
    fireEvent.blur(alt())
    expect(t.save).not.toHaveBeenCalled()
    alt().textContent = ' Um gato '
    fireEvent.blur(alt())
    expect(alt().textContent).toBe('Um gato')
    await toLang(EN)
    const [, locale, data] = t.save.mock.calls.at(-1) as [string, string, { content_json: unknown }]
    expect(locale).toBe('pt-BR')
    expect(JSON.stringify(data.content_json)).toContain('"alt":"Um gato"')
  })
})

describe('blog/[id]: toda escrita no site deixa o editor só de leitura', () => {
  const published = { over: { published: true, dirty: true }, inspector: true }

  it.each(['ok', 'erro'])('atualizar pelo inspetor (%s): não dá para digitar e o modo volta', async (fim) => {
    let done!: () => void
    let fail!: (e: Error) => void
    publishPost.mockReset().mockReturnValue(new Promise<void>((r, j) => { done = r; fail = j }))
    const t = mount(published)
    await shown('corpo em português')
    expect(prose().editor.isEditable).toBe(true)
    await act(async () => { fireEvent.click(screen.getByTestId('dist-update')) })
    expect(t.state().editMode).toBe('view')
    expect(prose().editor.isEditable).toBe(false)
    expect((screen.getByTestId('doc-title') as HTMLTextAreaElement).readOnly).toBe(true)
    await act(async () => { if (fim === 'ok') done(); else fail(new Error('x')) })
    expect(t.state().editMode).toBe('edit')
    expect(prose().editor.isEditable).toBe(true)
  })

  it('arquivar: só de leitura até terminar, e trava o atualizar', async () => {
    let done!: () => void
    archivePost.mockReset().mockReturnValue(new Promise<void>((r) => { done = r }))
    const t = mount(published)
    await shown('corpo em português')
    fireEvent.click(screen.getByTestId('archive-btn'))
    await act(async () => { fireEvent.click(screen.getByTestId('archive-confirm-yes')) })
    expect(t.state().editMode).toBe('view')
    expect((screen.getByTestId('dist-update') as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { done() })
    expect(t.state().editMode).toBe('edit')
  })

  it('agendar: só de leitura até terminar', async () => {
    let done!: (r: { ok: true }) => void
    movePost.mockReset().mockReturnValue(new Promise((r) => { done = r }))
    const t = mount({ stage: 'publicacao', coverReady: true })
    const schedule = () => screen.getByRole('button', { name: /Agendar/ }) as HTMLButtonElement
    await waitFor(() => expect(schedule().disabled).toBe(false))
    fireEvent.click(schedule())
    await act(async () => { fireEvent.click(screen.getByText('confirmar-agendamento')) })
    expect(t.state().editMode).toBe('view')
    await act(async () => { done({ ok: true }) })
    expect(t.state().editMode).toBe('edit')
  })
})
