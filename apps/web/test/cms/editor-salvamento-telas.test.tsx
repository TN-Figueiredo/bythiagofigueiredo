import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'

// Os dois editores de tela (newsletter e blog/new) com o useAutosave de verdade:
// o que a pessoa vê quando o salvamento falha.

const nl = vi.hoisted(() => ({
  saveEdition: vi.fn(),
  createEdition: vi.fn(),
  scheduleEdition: vi.fn(),
  sendNow: vi.fn(),
}))
const blog = vi.hoisted(() => ({ savePost: vi.fn(), movePost: vi.fn() }))
const toast = vi.hoisted(() => ({ dismiss: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn(), loading: vi.fn() }))

vi.mock('sonner', () => ({ toast }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))
vi.mock('next/dynamic', () => ({ default: () => () => null }))
vi.mock('@/lib/cms/site-admin-context', () => ({
  useCanAdminSite: () => true,
  AdminOnlyNote: () => null,
}))
vi.mock('@/app/cms/(authed)/_shared/media/media-gallery-modal', () => ({ MediaGalleryModal: () => null }))
vi.mock('@/app/cms/(authed)/media/actions', () => ({ trackMediaUsageAction: vi.fn() }))
vi.mock('@/app/cms/(authed)/newsletters/actions', () => ({
  ...nl,
  sendTestEmail: vi.fn(),
  duplicateEdition: vi.fn(),
  deleteEdition: vi.fn(),
  cancelEdition: vi.fn(),
  revertToDraft: vi.fn(),
  renderEmailPreview: vi.fn(),
  uploadNewsletterImage: vi.fn(),
  retryEdition: vi.fn(),
}))
vi.mock('@/app/cms/(authed)/blog/actions', () => ({
  createPost: vi.fn(),
  deleteHubPost: vi.fn(),
  duplicatePost: vi.fn(),
  removeTranslationLocale: vi.fn(),
  movePost: blog.movePost,
  addLocale: vi.fn(),
}))
vi.mock('@/app/cms/(authed)/blog/tag-actions', () => ({ createTag: vi.fn() }))
vi.mock('@/app/cms/(authed)/blog/[id]/edit/actions', () => ({
  savePost: blog.savePost,
  saveCoverImage: vi.fn(),
  uploadAsset: vi.fn(),
  searchPosts: vi.fn().mockResolvedValue({ ok: true, posts: [] }),
}))
vi.mock('@/app/cms/(authed)/blog/[id]/edit/pipeline-pill', () => ({ PipelinePill: () => null }))
vi.mock('@/app/cms/(authed)/blog/_shared/hashtag-input', () => ({ HashtagInput: () => null }))
vi.mock('@/app/cms/(authed)/blog/_shared/series-fields', () => ({ SeriesFields: () => null }))

import { EditionEditor } from '@/app/cms/(authed)/newsletters/[id]/edit/edition-editor'
import { PostEditionEditor } from '@/app/cms/(authed)/blog/new/post-edition-editor'

type Edition = NonNullable<Parameters<typeof EditionEditor>[0]['edition']>

function edition(status: string): Edition {
  return {
    id: 'e1', subject: 'Assunto do servidor', preheader: null, content_json: null,
    content_html: null, status, notes: null, newsletter_type_id: null,
    newsletter_types: null, segment: 'all', web_archive_enabled: true,
  }
}

const TYPES = [
  { id: 't1', name: 'Tipo um', color: '#111111' },
  { id: 't2', name: 'Tipo dois', color: '#222222' },
]

function renderNewsletter(status: string | null = 'draft', types: typeof TYPES = []) {
  return render(
    <EditionEditor edition={status ? edition(status) : null} subscriberCount={3} types={types} nowMs={Date.now()} />,
  )
}

function renderBlog(status: string | null = 'ready') {
  return render(
    <PostEditionEditor
      locale="pt-BR"
      tagId={null}
      defaultLocale="pt-BR"
      tags={[]}
      supportedLocales={['pt-BR']}
      siteId="s1"
      {...(status ? { existingPostId: 'p1', initialStatus: status, initialTitle: 'Título do servidor' } : {})}
    />,
  )
}

const EDITORS = {
  newsletter: {
    open: renderNewsletter,
    save: nl.saveEdition,
    type: (v: string) => fireEvent.change(screen.getByDisplayValue(/Assunto|Novo/), { target: { value: v } }),
    field: 'subject',
  },
  'blog/new': {
    open: renderBlog,
    save: blog.savePost,
    type: (v: string) => fireEvent.change(screen.getByLabelText('Post title'), { target: { value: v } }),
    field: 'title',
  },
} as const

/** O texto que foi na última chamada de salvar. */
function sentText(name: keyof typeof EDITORS): unknown {
  const call = EDITORS[name].save.mock.calls.at(-1) as unknown[]
  const data = (name === 'newsletter' ? call[1] : call[2]) as Record<string, unknown>
  return data[EDITORS[name].field]
}

const ctrlS = () => fireEvent.keyDown(document, { key: 's', metaKey: true })
const retryButton = () => screen.queryByRole('button', { name: /retry/ })
const fail = { ok: false, error: 'db' }

/** Sai da tela por dentro do app, como um link do CMS faria. */
async function leave() {
  await act(async () => {
    window.history.pushState({}, '', '/cms/destino')
  })
}
const guard = () => screen.queryByRole('dialog', { name: 'Alterações não salvas' })
const saveAndLeave = () => fireEvent.click(screen.getByRole('button', { name: 'Salvar e sair' }))

beforeEach(() => {
  vi.clearAllMocks()
  const store = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
    writable: true,
    configurable: true,
  })
  window.history.replaceState({}, '', '/cms/origem')
  nl.saveEdition.mockResolvedValue({ ok: true })
  nl.scheduleEdition.mockResolvedValue({ ok: true })
  nl.sendNow.mockResolvedValue({ ok: true })
  blog.savePost.mockResolvedValue({ ok: true })
  blog.movePost.mockResolvedValue({ ok: true })
})

describe.each(['newsletter', 'blog/new'] as const)('%s: falha ao salvar', (name) => {
  const ed = EDITORS[name]

  it('mostra o retry, e clicar reenvia o texto da tela', async () => {
    ed.save.mockRejectedValue(new Error('sessao'))
    ed.open()
    ed.type('Novo texto')
    ctrlS()
    await waitFor(() => expect(retryButton()).not.toBeNull())

    ed.save.mockClear()
    ed.save.mockResolvedValue({ ok: true })
    fireEvent.click(retryButton()!)

    await waitFor(() => expect(retryButton()).toBeNull())
    expect(ed.save).toHaveBeenCalledTimes(1)
    expect(sentText(name)).toBe('Novo texto')
  })

  it('"Salvar e sair" fica na página se não gravar', async () => {
    ed.save.mockResolvedValue(fail)
    ed.open()
    ed.type('Novo texto')
    await leave()
    saveAndLeave()

    await waitFor(() => expect(guard()).toBeNull())
    expect(ed.save).toHaveBeenCalled()
    expect(window.location.pathname).toBe('/cms/origem')
    expect(toast.error).toHaveBeenCalledWith('Não foi possível salvar. Você continua nesta página.')
  })

  it('"Salvar e sair" sai depois de gravar', async () => {
    let finish!: (r: { ok: boolean }) => void
    ed.save.mockImplementation(() => new Promise((r) => { finish = r }))
    ed.open()
    ed.type('Novo texto')
    await leave()
    saveAndLeave()

    await act(async () => {})
    expect(window.location.pathname).toBe('/cms/origem')

    await act(async () => finish({ ok: true }))
    expect(window.location.pathname).toBe('/cms/destino')
    expect(sentText(name)).toBe('Novo texto')
  })

  it('item novo (sem id): não salva, não mostra indicador e sai sem pergunta', async () => {
    ed.open(null)
    ctrlS()
    await leave()

    expect(guard()).toBeNull()
    expect(window.location.pathname).toBe('/cms/destino')
    expect(retryButton()).toBeNull()
    expect(screen.queryByText(/^(Saved|Manual save|Unsaved)/)).toBeNull()
    expect(ed.save).not.toHaveBeenCalled()
  })
})

describe('newsletter: agendar e enviar', () => {
  const actions = {
    agendar: {
      action: nl.scheduleEdition,
      run: () => {
        fireEvent.click(screen.getByRole('button', { name: /^Schedule$/ }))
        // O segundo "Schedule" é o botão de confirmar do modal.
        fireEvent.click(screen.getAllByRole('button', { name: /^Schedule$/ }).at(-1)!)
      },
    },
    enviar: {
      action: nl.sendNow,
      run: () => {
        fireEvent.click(screen.getByTitle('More actions'))
        fireEvent.click(screen.getByRole('button', { name: /Send Now\.\.\./ }))
        fireEvent.click(screen.getByRole('button', { name: /Send to 3 subscribers/ }))
      },
    },
  }

  describe.each(['agendar', 'enviar'] as const)('%s', (which) => {
    const { action, run } = actions[which]

    it('não chama a ação se o texto não gravou, e avisa', async () => {
      nl.saveEdition.mockResolvedValue(fail)
      renderNewsletter()
      EDITORS.newsletter.type('Novo texto')
      run()

      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith('Could not save the latest changes. Nothing was sent or scheduled.'),
      )
      expect(action).not.toHaveBeenCalled()
    })

    it('chama uma vez, depois de gravar', async () => {
      renderNewsletter()
      EDITORS.newsletter.type('Novo texto')
      run()

      await waitFor(() => expect(action).toHaveBeenCalledTimes(1))
      await act(async () => {})
      expect(action).toHaveBeenCalledTimes(1)
      expect(sentText('newsletter')).toBe('Novo texto')
      expect(nl.saveEdition.mock.invocationCallOrder[0]).toBeLessThan(action.mock.invocationCallOrder[0]!)
    })

    it('sem edição pendente, chama sem salvar antes', async () => {
      renderNewsletter()
      run()

      await waitFor(() => expect(action).toHaveBeenCalledTimes(1))
      expect(nl.saveEdition).not.toHaveBeenCalled()
    })
  })

  it('só leitura (enviada): não salva, não oferece envio e sai sem pergunta', async () => {
    renderNewsletter('sent')
    ctrlS()
    await leave()

    expect(screen.queryByRole('button', { name: /^Schedule$/ })).toBeNull()
    expect(retryButton()).toBeNull()
    expect(guard()).toBeNull()
    expect(window.location.pathname).toBe('/cms/destino')
    expect(nl.saveEdition).not.toHaveBeenCalled()
  })
})

describe('newsletter: trocar o tipo', () => {
  const pickType = () => {
    fireEvent.click(screen.getByRole('button', { name: /Tipo um/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Tipo dois' }))
  }
  const lastSent = () => nl.saveEdition.mock.calls.at(-1)![1] as Record<string, unknown>
  const send = () => {
    fireEvent.click(screen.getByTitle('More actions'))
    fireEvent.click(screen.getByRole('button', { name: /Send Now\.\.\./ }))
    fireEvent.click(screen.getByRole('button', { name: /Send to 3 subscribers/ }))
  }

  it('com envio em curso e edição depois, o tipo novo ainda é gravado', async () => {
    let finish!: (r: { ok: boolean }) => void
    nl.saveEdition.mockImplementationOnce(() => new Promise((r) => { finish = r }))
    renderNewsletter('draft', TYPES)
    EDITORS.newsletter.type('Novo texto')
    ctrlS()
    pickType()
    EDITORS.newsletter.type('Novo texto 2')

    await act(async () => finish({ ok: true }))
    await waitFor(() => expect(nl.saveEdition).toHaveBeenCalledTimes(2))
    expect(lastSent()).toMatchObject({ subject: 'Novo texto 2', newsletter_type_id: 't2' })
  })

  it('após falha, o retry leva o tipo novo', async () => {
    nl.saveEdition.mockResolvedValue(fail)
    renderNewsletter('draft', TYPES)
    pickType()
    await waitFor(() => expect(retryButton()).not.toBeNull())

    nl.saveEdition.mockClear()
    nl.saveEdition.mockResolvedValue({ ok: true })
    fireEvent.click(retryButton()!)
    await waitFor(() => expect(nl.saveEdition).toHaveBeenCalledTimes(1))
    expect(lastSent().newsletter_type_id).toBe('t2')
  })

  it('após falha, Send só acontece depois de gravar o tipo novo', async () => {
    nl.saveEdition.mockResolvedValueOnce(fail)
    renderNewsletter('draft', TYPES)
    pickType()
    await waitFor(() => expect(retryButton()).not.toBeNull())
    send()

    await waitFor(() => expect(nl.sendNow).toHaveBeenCalledTimes(1))
    expect(lastSent().newsletter_type_id).toBe('t2')
    expect(nl.saveEdition.mock.invocationCallOrder.at(-1)!).toBeLessThan(nl.sendNow.mock.invocationCallOrder[0]!)
  })

  it('sem trocar o tipo, o salvamento não manda tipo', async () => {
    renderNewsletter('draft', TYPES)
    EDITORS.newsletter.type('Novo texto')
    ctrlS()
    await waitFor(() => expect(nl.saveEdition).toHaveBeenCalled())
    expect(lastSent().newsletter_type_id).toBeUndefined()
  })
})

describe('blog/new: publicar e agendar', () => {
  const actions = {
    publicar: {
      run: () => {
        fireEvent.click(screen.getByRole('button', { name: /^ready$/ }))
        fireEvent.click(screen.getByRole('button', { name: /Publish now/ }))
      },
    },
    agendar: {
      run: () => {
        fireEvent.click(screen.getByRole('button', { name: /^ready$/ }))
        fireEvent.click(screen.getByRole('button', { name: /Schedule…/ }))
        fireEvent.click(screen.getByRole('button', { name: /^Schedule$/ }))
      },
    },
  }

  describe.each(['publicar', 'agendar'] as const)('%s', (which) => {
    const { run } = actions[which]

    it('não muda o status se o texto não gravou, e avisa', async () => {
      blog.savePost.mockResolvedValue(fail)
      renderBlog()
      EDITORS['blog/new'].type('Novo texto')
      run()

      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith('Could not save the latest changes. Status not changed.'),
      )
      expect(blog.movePost).not.toHaveBeenCalled()
    })

    it('muda o status uma vez, depois de gravar', async () => {
      renderBlog()
      EDITORS['blog/new'].type('Novo texto')
      run()

      await waitFor(() => expect(blog.movePost).toHaveBeenCalledTimes(1))
      await act(async () => {})
      expect(blog.movePost).toHaveBeenCalledTimes(1)
      expect(sentText('blog/new')).toBe('Novo texto')
      expect(blog.savePost.mock.invocationCallOrder[0]).toBeLessThan(blog.movePost.mock.invocationCallOrder[0]!)
    })
  })

  it.each([/Back to draft/, /Archive/])('%s segue mesmo que o texto não grave', async (label) => {
    blog.savePost.mockResolvedValue(fail)
    renderBlog()
    EDITORS['blog/new'].type('Novo texto')
    fireEvent.click(screen.getByRole('button', { name: /^ready$/ }))
    fireEvent.click(screen.getByRole('button', { name: label }))

    await waitFor(() => expect(blog.movePost).toHaveBeenCalledTimes(1))
    expect(toast.error).not.toHaveBeenCalledWith('Could not save the latest changes. Status not changed.')
  })

  it('já publicado: arquivar com edição pendente não grava sem confirmação', async () => {
    renderBlog('published')
    EDITORS['blog/new'].type('Novo texto')
    fireEvent.click(screen.getByRole('button', { name: /^published$/ }))
    fireEvent.click(screen.getByRole('button', { name: /Archive/ }))

    await waitFor(() => expect(blog.movePost).toHaveBeenCalledTimes(1))
    expect(blog.savePost).not.toHaveBeenCalled()
  })

  it('já publicado: salvar e o retry continuam pedindo confirmação', async () => {
    blog.savePost.mockResolvedValue(fail)
    renderBlog('published')
    EDITORS['blog/new'].type('Novo texto')
    ctrlS()
    expect(blog.savePost).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Update' }))
    await waitFor(() => expect(retryButton()).not.toBeNull())

    blog.savePost.mockClear()
    blog.savePost.mockResolvedValue({ ok: true })
    fireEvent.click(retryButton()!)
    await act(async () => {})
    expect(blog.savePost).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Update' }))
    await waitFor(() => expect(blog.savePost).toHaveBeenCalledTimes(1))
    expect(sentText('blog/new')).toBe('Novo texto')
  })
})

/* ── blog/[id]: o flush que publicar e agendar usam ─────────────────────── */

describe('blog/[id]: flush antes de publicar ou agendar', () => {
  async function mountContext(postId: string | null, status: string) {
    const ctx = await import('@/app/cms/(authed)/blog/[id]/edit/context')
    const { EMPTY_VERSION } = await import('@/app/cms/(authed)/blog/[id]/edit/types')
    const saveFn = vi.fn().mockResolvedValue({ ok: true })
    const initialState = {
      postId, code: 'tg-01', siteId: 's1', siteTimezone: 'America/Sao_Paulo',
      activeStage: 'publicacao', activeLang: 'pt', focus: false, inspectorOpen: false,
      categories: [], content: { pt: { ...EMPTY_VERSION, title: 'T', slug: 't' } },
      shared: {
        status, category: '', tagId: null, tags: [], hashtags: [], hook: '', synopsis: '',
        plevel: null, previousPostId: null, continuesInNext: false, keyPoints: [],
        pullQuote: '', notes: [], colophon: '', coverPrompt: '', history: [],
      },
      saveStatus: 'idle', scrollToImageId: null,
    } as Parameters<typeof ctx.EditorProvider>[0]['initialState']
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ctx.EditorProvider initialState={initialState} saveFn={saveFn}>{children}</ctx.EditorProvider>
    )
    const hook = renderHook(
      () => ({ actions: ctx.useSaveActions(), dispatch: ctx.useEditorDispatch() }),
      { wrapper },
    )
    const edit = () => act(async () => {
      hook.result.current.dispatch({ type: 'SET_SHARED', field: 'hook', value: 'Novo' })
    })
    const flush = async () => {
      let ok: boolean | undefined
      await act(async () => { ok = await hook.result.current.actions.flush() })
      return ok
    }
    return { saveFn, edit, flush, hook }
  }

  it.each([
    ['published', 1],
    ['draft', 2],
  ])('%s: Salvar com edição durante o envio faz %i envio(s)', async (status, calls) => {
    const { saveFn, edit, hook } = await mountContext('p1', status)
    await edit()
    let finish!: (r: { ok: boolean }) => void
    saveFn.mockImplementationOnce(() => new Promise((r) => { finish = r }))
    let result: { ok: boolean } | undefined
    await act(async () => { void Promise.resolve(hook.result.current.actions.saveNow()).then((r) => { result = r || undefined }) })
    await act(async () => {
      hook.result.current.dispatch({ type: 'SET_SHARED', field: 'hook', value: 'Depois do clique' })
    })
    await act(async () => finish({ ok: true }))

    expect(saveFn).toHaveBeenCalledTimes(calls)
    expect(result).toEqual({ ok: true })
  })

  it.each(['draft', 'published'])('%s com edição pendente: false se não gravou, true se gravou', async (status) => {
    const { saveFn, edit, flush } = await mountContext('p1', status)
    await edit()

    saveFn.mockResolvedValueOnce(fail)
    expect(await flush()).toBe(false)
    expect(await flush()).toBe(true)
    expect(saveFn).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['publicado sem edição', 'p1', 'published'],
    ['novo, sem id', null, 'draft'],
  ])('%s: libera sem salvar', async (_nome, postId, status) => {
    const { saveFn, flush } = await mountContext(postId, status as string)
    expect(await flush()).toBe(true)
    expect(saveFn).not.toHaveBeenCalled()
  })
})

/* ── blog/[id]: trocar de idioma ─────────────────────────────────────────── */

const DUAS = { pt: { title: 'Antigo', slug: 'a' }, en: { title: 'Old', slug: 'o' } }
async function mountLang(status: string, langs: Record<string, { title: string; slug: string }> = DUAS) {
  const ctx = await import('@/app/cms/(authed)/blog/[id]/edit/context')
  const { LangToggle } = await import('@/app/cms/(authed)/blog/[id]/edit/lang-toggle')
  const { EMPTY_VERSION } = await import('@/app/cms/(authed)/blog/[id]/edit/types')
  const save = vi.fn().mockResolvedValue({ ok: true })
  const initialState = {
    postId: 'p1', code: 'tg-01', siteId: 's1', siteTimezone: 'America/Sao_Paulo',
    activeStage: 'rascunho', activeLang: 'pt', focus: false, inspectorOpen: false, categories: [],
    content: Object.fromEntries(Object.entries(langs).map(([k, v]) => [k, { ...EMPTY_VERSION, ...v }])),
    shared: {
      status, category: '', tagId: null, tags: [], hashtags: [], hook: '', synopsis: '',
      plevel: null, previousPostId: null, continuesInNext: false, keyPoints: [],
      pullQuote: '', notes: [], colophon: '', coverPrompt: '', history: [],
    },
    saveStatus: 'idle', scrollToImageId: null,
  } as Parameters<typeof ctx.EditorProvider>[0]['initialState']
  let dispatch!: ReturnType<typeof ctx.useEditorDispatch>
  let lang = ''
  let dirty = false
  function Probe() {
    dispatch = ctx.useEditorDispatch()
    lang = ctx.useEditorState().activeLang
    dirty = ctx.useAutosaveState().hasUnsavedChanges
    return null
  }
  render(
    <ctx.EditorProvider initialState={initialState} saveAction={save}>
      <Probe />
      <LangToggle />
    </ctx.EditorProvider>,
  )
  const act_ = (a: Parameters<typeof dispatch>[0]) => act(async () => { dispatch(a) })
  const toEn = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: /🇺🇸 EN/ })) })
  const toPt = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: /🇧🇷 PT-BR/ })) })
  const addEn = () => act(async () => { fireEvent.click(screen.getByTestId('lang-add')) })
  return { save, dispatch: act_, toEn, toPt, addEn, lang: () => lang, dirty: () => dirty }
}

describe('blog/[id]: trocar de idioma com edição pendente', () => {
  it('grava o idioma atual antes de trocar', async () => {
    const m = await mountLang('draft')
    await m.dispatch({ type: 'SET_TITLE', title: 'Texto novo' })
    await m.toEn()

    expect(m.save).toHaveBeenCalledTimes(1)
    expect(m.save.mock.calls[0]![1]).toBe('pt-BR')
    expect(m.save.mock.calls[0]![2]).toMatchObject({ title: 'Texto novo' })
    expect(m.lang()).toBe('en')
    expect(m.dirty()).toBe(false)
  })

  it('se não gravar, continua no idioma e avisa', async () => {
    const m = await mountLang('draft')
    m.save.mockResolvedValue(fail)
    await m.dispatch({ type: 'SET_TITLE', title: 'Texto novo' })
    await m.toEn()

    expect(m.lang()).toBe('pt')
    expect(toast.error).toHaveBeenCalledWith('Não foi possível salvar este idioma. Tente de novo antes de trocar.')
  })

  it('publicado com mudança: avisa, não grava e não troca', async () => {
    const m = await mountLang('published')
    await m.dispatch({ type: 'SET_TITLE', title: 'Texto novo' })
    await m.toEn()

    expect(m.lang()).toBe('pt')
    expect(m.save).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith('Salve antes de trocar de idioma.')
  })

  it('ações só de tela não marcam mudança, e o publicado sem edição troca', async () => {
    const m = await mountLang('published')
    await m.dispatch({ type: 'SET_STAGE', stage: 'publicacao' })
    await m.dispatch({ type: 'TOGGLE_FOCUS' })
    await m.dispatch({ type: 'TOGGLE_INSPECTOR' })
    expect(m.dirty()).toBe(false)
    await m.toEn()
    expect(m.lang()).toBe('en')
    expect(m.dirty()).toBe(false)
    expect(m.save).not.toHaveBeenCalled()
  })
})

describe('blog/[id]: adicionar idioma', () => {
  const SO_PT = { pt: { title: 'Antigo', slug: 'a' } }
  // Como o savePost de verdade: título vazio é recusado.
  const exigeTitulo = async (_id: string, _locale: string, data: Record<string, unknown>) =>
    data.title ? { ok: true } : fail

  async function mountEn(status: string) {
    const ctx = await mountLang(status, SO_PT)
    ctx.save.mockImplementation(exigeTitulo)
    await ctx.addEn()
    return ctx
  }

  it('published: o + EN avisa e não troca de idioma', async () => {
    const m = await mountEn('published')

    expect(m.lang()).toBe('pt')
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('iria ao ar'), { id: 'post_live' })
  })

  it('servidor recusa o idioma (post no ar): volta ao PT sem repetir nem perder o texto', async () => {
    const m = await mountEn('draft')
    m.save.mockResolvedValue({ ok: false, error: 'post_live' })
    const gravar = vi.spyOn(localStorage, 'setItem')
    await m.dispatch({ type: 'SET_TITLE', title: 'New' })
    await m.toPt() // o envio é recusado
    await m.toPt()

    expect(m.lang()).toBe('pt')
    expect(m.save).toHaveBeenCalledTimes(1)
    expect(m.dirty()).toBe(false)
    expect(gravar).toHaveBeenCalledWith(expect.stringMatching(/^editor-recovered-p1-/), expect.stringContaining('New'))
  })

  it.each(['draft'])('%s: criar o idioma vazio não prende nele', async (status) => {
    const m = await mountEn(status)
    expect(m.lang()).toBe('en')
    await m.toPt()

    expect(m.lang()).toBe('pt')
    expect(m.save).not.toHaveBeenCalled()
    expect(m.dirty()).toBe(false)
  })

  it('com título no idioma novo, o salvamento volta a funcionar', async () => {
    const m = await mountEn('draft')
    await m.dispatch({ type: 'SET_TITLE', title: 'New' })
    await m.toPt()

    expect(m.save).toHaveBeenCalledTimes(1)
    expect(m.save.mock.calls[0]![1]).toBe('en')
    expect(m.save.mock.calls[0]![2]).toMatchObject({ title: 'New', slug: 'new' })
    expect(m.lang()).toBe('pt')
  })

  it('texto sem título: a troca é barrada e ele continua pendente', async () => {
    const m = await mountEn('draft')
    await m.dispatch({ type: 'SET_BODY', body: { type: 'doc' }, html: '<p>x</p>', words: 1, readTime: 1 })
    await m.toPt()

    expect(m.lang()).toBe('en')
    expect(m.dirty()).toBe(true)
  })
})

describe('blog/[id]: publicar, agendar e arquivar na própria sessão', () => {
  async function mountSessao(status: string) {
    const ctx = await import('@/app/cms/(authed)/blog/[id]/edit/context')
    const { EMPTY_VERSION } = await import('@/app/cms/(authed)/blog/[id]/edit/types')
    const save = vi.fn().mockResolvedValue({ ok: true })
    const initialState = {
      postId: 'p1', code: 'tg-01', siteId: 's1', siteTimezone: 'America/Sao_Paulo',
      activeStage: 'publicacao', activeLang: 'pt', focus: false, inspectorOpen: false,
      categories: [], content: { pt: { ...EMPTY_VERSION, title: 'T', slug: 't' } },
      shared: {
        status, category: '', tagId: null, tags: [], hashtags: [], hook: '', synopsis: '',
        plevel: null, previousPostId: null, continuesInNext: false, keyPoints: [],
        pullQuote: '', notes: [], colophon: '', coverPrompt: '', history: [],
      },
      saveStatus: 'idle', scrollToImageId: null,
    } as Parameters<typeof ctx.EditorProvider>[0]['initialState']
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ctx.EditorProvider initialState={initialState} saveFn={save}>{children}</ctx.EditorProvider>
    )
    const hook = renderHook(
      () => ({
        actions: ctx.useSaveActions(),
        dispatch: ctx.useEditorDispatch(),
        state: ctx.useEditorState(),
        auto: ctx.useAutosaveState(),
      }),
      { wrapper },
    )
    const dispatch = (a: Parameters<typeof hook.result.current.dispatch>[0]) =>
      act(async () => { hook.result.current.dispatch(a) })
    const wait = () => act(async () => { await vi.advanceTimersByTimeAsync(3500) })
    return { save, hook, dispatch, wait, now: () => hook.result.current }
  }

  it('depois de Publicar, o que se digita só vai ao ar com Salvar', async () => {
    vi.useFakeTimers()
    try {
      const m = await mountSessao('draft')
      await m.dispatch({ type: 'PUBLISH' })
      expect(m.now().state.shared.status).toBe('published')
      expect(m.now().auto.hasUnsavedChanges).toBe(false)

      await m.dispatch({ type: 'SET_TITLE', title: 'Meia frase' })
      await m.wait()
      expect(m.save).not.toHaveBeenCalled()
      expect(m.now().auto.hasUnsavedChanges).toBe(true)

      await act(async () => { await m.now().actions.saveNow() })
      expect(m.save).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('texto digitado enquanto publicava não sai sozinho', async () => {
    vi.useFakeTimers()
    try {
      const m = await mountSessao('draft')
      await m.dispatch({ type: 'SET_TITLE', title: 'Durante' })
      await m.dispatch({ type: 'PUBLISH' })
      await m.wait()
      expect(m.save).not.toHaveBeenCalled()
      expect(m.now().auto.hasUnsavedChanges).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    ['agendar', 'scheduled', new Date(Date.now() + 86_400_000).toISOString()],
    ['arquivar', 'archived', undefined],
  ] as const)('%s: o status confirmado pelo servidor não vira mudança a salvar', async (_n, status, publishedAt) => {
    vi.useFakeTimers()
    try {
      const m = await mountSessao('ready')
      await m.dispatch({ type: 'STATUS_CONFIRMED', status, publishedAt })
      await m.wait()
      expect(m.now().state.shared.status).toBe(status)
      if (publishedAt) expect(m.now().state.content.pt!.publishedAt).toBe(publishedAt)
      expect(m.now().auto.hasUnsavedChanges).toBe(false)
      expect(m.save).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('useAutosave publicado: forceSave com texto novo durante o envio', () => {
  it('manda o confirmado uma vez só e responde que foi', async () => {
    const { useAutosave } = await import('@/app/cms/(authed)/_shared/editor/use-autosave')
    let finish!: (r: { ok: boolean }) => void
    const save = vi.fn().mockResolvedValue({ ok: true })
    save.mockImplementationOnce(() => new Promise((r) => { finish = r }))
    const hook = renderHook(() => useAutosave({ editionId: 'e1', saveFn: save, mode: 'guarded' }))
    let result: { ok: boolean } | undefined
    await act(async () => { void hook.result.current.forceSave({ t: '1' }).then((r) => { result = r }) })
    await act(async () => hook.result.current.scheduleSave({ t: '2' }))
    await act(async () => finish({ ok: true }))

    expect(save).toHaveBeenCalledTimes(1)
    expect(result).toEqual({ ok: true })
  })
})

describe('newsletter nova: trocar o tipo enquanto a edição é criada', () => {
  it('grava o tipo escolhido depois do envio, antes de sair', async () => {
    let finish!: (r: { ok: boolean; editionId: string }) => void
    nl.createEdition.mockImplementationOnce(() => new Promise((r) => { finish = r }))
    renderNewsletter(null, TYPES)
    const subject = screen.getByPlaceholderText(/subject/i)
    fireEvent.change(subject, { target: { value: 'Novo assunto' } })
    fireEvent.blur(subject)
    await waitFor(() => expect(nl.createEdition).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: /Tipo um/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Tipo dois' }))

    await act(async () => finish({ ok: true, editionId: 'e9' }))
    await waitFor(() => expect(nl.saveEdition).toHaveBeenCalledWith('e9', { newsletter_type_id: 't2' }))
  })
})

describe('newsletter: o tipo gravado deixa de ser reenviado', () => {
  it('depois de gravar o tipo, o próximo salvamento não o manda', async () => {
    renderNewsletter('draft', TYPES)
    fireEvent.click(screen.getByRole('button', { name: /Tipo um/ }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Tipo dois' })) })
    expect(nl.saveEdition).toHaveBeenCalledTimes(1)

    EDITORS.newsletter.type('Novo texto')
    await act(async () => { ctrlS() })
    expect(nl.saveEdition).toHaveBeenCalledTimes(2)
    expect((nl.saveEdition.mock.calls[1]![1] as Record<string, unknown>).newsletter_type_id).toBeUndefined()
  })
})

describe('blog/[id]: idioma com texto e sem título', () => {
  it('a troca pede o título em vez de um erro genérico', async () => {
    const m = await mountLang('draft', { pt: { title: 'Antigo', slug: 'a' }, en: { title: '', slug: '' } })
    await m.toEn()
    await m.dispatch({ type: 'SET_EXCERPT', excerpt: 'texto' })
    await m.toPt()

    expect(m.lang()).toBe('en')
    expect(m.save).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith('Dê um título a este idioma antes de trocar.')
  })
})
