import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { useEffect, type MutableRefObject } from 'react'

// Abrir o texto, contar palavras ou alternar ver/editar não é mudança de ninguém.

vi.mock('sonner', () => ({ toast: { dismiss: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() } }))
// O editor carregado por dynamic: aqui só o bastante para a contagem de palavras.
vi.mock('next/dynamic', () => ({
  default: () =>
    function FakeEditor({ editorInstanceRef }: { editorInstanceRef: MutableRefObject<unknown> }) {
      useEffect(() => {
        editorInstanceRef.current = {
          isDestroyed: false,
          storage: { characterCount: { words: () => 5 } },
          getJSON: () => ({ type: 'doc' }),
          getHTML: () => '<p>cinco</p>',
        }
      }, [editorInstanceRef])
      return null
    },
}))
vi.mock('@/app/cms/(authed)/blog/[id]/edit/blog-cowork-button', () => ({ BlogCoworkButton: () => null }))
vi.mock('@/app/cms/(authed)/blog/[id]/edit/use-pipeline-draft-poll', () => ({ usePipelineDraftPoll: () => {} }))

import * as ctx from '@/app/cms/(authed)/blog/[id]/edit/context'
import { LangToggle } from '@/app/cms/(authed)/blog/[id]/edit/lang-toggle'
import { StageRascunho } from '@/app/cms/(authed)/blog/[id]/edit/stages/stage-rascunho'
import { EMPTY_VERSION } from '@/app/cms/(authed)/blog/[id]/edit/types'
import { TipTapEditor } from '@/app/cms/(authed)/_shared/editor/tiptap-editor'

describe('blog/[id] publicado: abrir não marca mudança', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  async function mount() {
    const save = vi.fn().mockResolvedValue({ ok: true })
    const initialState = {
      postId: 'p1', pipelineItemId: null, code: 'tg-01', siteId: 's1', siteTimezone: 'America/Sao_Paulo',
      activeStage: 'rascunho', editMode: 'edit', activeLang: 'pt', focus: false, inspectorOpen: false,
      categories: [],
      content: {
        pt: { ...EMPTY_VERSION, title: 'Antigo', slug: 'a', words: 3 },
        en: { ...EMPTY_VERSION, title: 'Old', slug: 'o' },
      },
      shared: {
        status: 'published', category: '', tagId: null, tags: [], hashtags: [], hook: '', synopsis: '',
        plevel: null, previousPostId: null, continuesInNext: false, keyPoints: [],
        pullQuote: '', notes: [], colophon: '', coverPrompt: '', history: [],
      },
      saveStatus: 'idle', scrollToImageId: null,
    } as Parameters<typeof ctx.EditorProvider>[0]['initialState']
    let dispatch!: ReturnType<typeof ctx.useEditorDispatch>
    let state!: ReturnType<typeof ctx.useEditorState>
    let dirty = false
    function Probe() {
      dispatch = ctx.useEditorDispatch()
      state = ctx.useEditorState()
      dirty = ctx.useAutosaveState().hasUnsavedChanges
      return null
    }
    render(
      <ctx.EditorProvider initialState={initialState} saveAction={save}>
        <Probe />
        <LangToggle />
        <StageRascunho />
      </ctx.EditorProvider>,
    )
    const click = (name: RegExp) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
    return { save, click, dispatch: (a: Parameters<typeof dispatch>[0]) => act(async () => { dispatch(a) }), state: () => state, dirty: () => dirty }
  }

  it('a contagem de palavras do outro idioma não barra a volta', async () => {
    const m = await mount()
    await m.click(/🇺🇸 EN/)
    await act(async () => { await vi.advanceTimersByTimeAsync(700) })
    expect(m.state().content.en!.words).toBe(5)
    expect(m.dirty()).toBe(false)

    await m.click(/🇧🇷 PT-BR/)
    expect(m.state().activeLang).toBe('pt')
    expect(m.save).not.toHaveBeenCalled()
  })

  it('UPDATE_PUBLISHED não marca mudança', async () => {
    const m = await mount()
    await m.dispatch({ type: 'UPDATE_PUBLISHED', publishedAt: new Date().toISOString() })
    expect(m.dirty()).toBe(false)
  })
})

describe('TipTapEditor: ver e editar', () => {
  it('alternar editable não conta como edição do texto', async () => {
    const onChange = vi.fn()
    const ref = { current: null } as MutableRefObject<{ isEditable: boolean } | null>
    const view = (editable: boolean) => (
      <TipTapEditor
        content="<p>texto</p>"
        onChange={onChange}
        onImageUpload={async () => null}
        editable={editable}
        editorInstanceRef={ref as never}
      />
    )
    const r = render(view(false))
    await waitFor(() => expect(ref.current).not.toBeNull())
    await act(async () => r.rerender(view(true)))

    expect(ref.current!.isEditable).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
  })
})
