import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, renderHook, screen, fireEvent, act, cleanup } from '@testing-library/react'
import { toast } from 'sonner'

// Sair por link: a decisão é no clique, com o editor montado. Editores de verdade (o mesmo
// harness de editor-item-novo); só o TipTap é uma textarea e o PATCH do vídeo é um fetch simulado.

const nl = vi.hoisted(() => ({ saveEdition: vi.fn(), createEdition: vi.fn() }))
const blog = vi.hoisted(() => ({ savePost: vi.fn(), createPost: vi.fn() }))
const tiptap = vi.hoisted(() => ({
  upload: null as null | ((file: File) => Promise<string | null>),
  gallery: null as null | (() => void),
}))
const act_ = vi.hoisted(() => ({
  duplicateEdition: vi.fn(), uploadNewsletterImage: vi.fn(),
  movePost: vi.fn(), deleteHubPost: vi.fn(), duplicatePost: vi.fn(), uploadAsset: vi.fn(),
  createFromPipeline: vi.fn(), scheduleEdition: vi.fn(),
}))
const video = vi.hoisted(() => ({ saveVideoTitle: vi.fn() }))
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }))

vi.mock('sonner', () => ({ toast: { dismiss: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn(), loading: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('next/dynamic', () => ({
  default: () => (props: { content?: unknown; onChange?: (json: object, html: string) => void; onImageUpload?: (file: File) => Promise<string | null>; onOpenGallery?: () => void }) => {
    if (!('content' in props)) return null
    if (props.onImageUpload) tiptap.upload = props.onImageUpload
    if (props.onOpenGallery) tiptap.gallery = props.onOpenGallery
    const doc = props.content as { content?: { content?: { text?: string }[] }[] } | null
    return (
      <textarea
        aria-label="Corpo"
        defaultValue={doc?.content?.[0]?.content?.[0]?.text ?? ''}
        onChange={(e) => {
          const text = e.target.value
          props.onChange?.({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }, `<p>${text}</p>`)
        }}
      />
    )
  },
}))
vi.mock('@/lib/cms/site-admin-context', () => ({ useCanAdminSite: () => true, AdminOnlyNote: () => null }))
vi.mock('@/app/cms/(authed)/_shared/media/media-gallery-modal', () => ({ MediaGalleryModal: (p: { open: boolean; onClose: () => void }) =>
    p.open ? <div role="dialog"><button type="button" onClick={p.onClose}>Fechar galeria</button></div> : null,
}))
vi.mock('@/app/cms/(authed)/media/actions', () => ({ trackMediaUsageAction: vi.fn() }))
vi.mock('@/app/cms/(authed)/newsletters/actions', () => ({
  ...nl,
  sendTestEmail: vi.fn(), scheduleEdition: act_.scheduleEdition, sendNow: vi.fn(),
  deleteEdition: vi.fn(), cancelEdition: vi.fn(), revertToDraft: vi.fn(), renderEmailPreview: vi.fn(),
  duplicateEdition: act_.duplicateEdition, uploadNewsletterImage: act_.uploadNewsletterImage, retryEdition: vi.fn(),
}))

vi.mock('@/app/cms/(authed)/blog/actions', () => ({
  createPost: blog.createPost, deleteHubPost: act_.deleteHubPost, duplicatePost: act_.duplicatePost,
  removeTranslationLocale: vi.fn(), movePost: act_.movePost, addLocale: vi.fn(),
  searchPipelineItems: vi.fn(), createPostFromPipeline: act_.createFromPipeline,
}))
vi.mock('@/app/cms/(authed)/blog/tag-actions', () => ({ createTag: vi.fn() }))
vi.mock('@/app/cms/(authed)/blog/[id]/edit/actions', () => ({
  savePost: blog.savePost, saveCoverImage: vi.fn(), uploadAsset: act_.uploadAsset,
  searchPosts: vi.fn().mockResolvedValue({ ok: true, posts: [] }),
}))
vi.mock('@/app/cms/(authed)/blog/[id]/edit/hashtag-actions', () => ({ createHashtag: vi.fn() }))
vi.mock('@/app/cms/(authed)/blog/[id]/edit/pipeline-actions', () => ({ swapBlogDirection: vi.fn() }))
vi.mock('@/app/cms/(authed)/blog/[id]/edit/use-pipeline-draft-poll', () => ({ usePipelineDraftPoll: () => {} }))
vi.mock('@/app/cms/(authed)/blog/[id]/edit/pipeline-pill', () => ({ PipelinePill: () => null }))
vi.mock('@/app/cms/(authed)/blog/_shared/hashtag-input', () => ({ HashtagInput: () => null }))
vi.mock('@/app/cms/(authed)/blog/_shared/pipeline-search-input', () => ({
  PipelineSearchInput: (p: { onSelect: (item: object) => void }) => (
    <button type="button" onClick={() => p.onSelect({ id: 'i1', code: 'C1', title: 'Item', stage: 'idea', format: 'blog', language: 'pt-br' })}>Escolher item</button>
  ),
}))
vi.mock('@/app/cms/(authed)/blog/_shared/series-fields', () => ({ SeriesFields: () => null }))
vi.mock('@/app/cms/(authed)/video/[id]/edit/recording-actions', () => ({
  loadRecording: async () => ({ ok: false }), saveRecordingBeat: vi.fn(), persistBeatIds: vi.fn(),
}))
vi.mock('@/app/cms/(authed)/video/[id]/edit/actions', () => ({
  saveVideoTitle: video.saveVideoTitle, advanceToRecorded: vi.fn(), publishVideo: vi.fn(),
}))

import { resetSaveFailures } from '@/app/cms/(authed)/_shared/save-failed'
import { SaveFailedBands } from '@/app/cms/(authed)/_shared/save-failed-bands'
import { EditionEditor } from '@/app/cms/(authed)/newsletters/[id]/edit/edition-editor'
import { PostEditionEditor } from '@/app/cms/(authed)/blog/new/post-edition-editor'
import { EditorClient } from '@/app/cms/(authed)/blog/[id]/edit/editor-client'
import { VideoEditorClient } from '@/app/cms/(authed)/video/[id]/edit/editor-client'
import { useVideoSection } from '@/app/cms/(authed)/video/[id]/edit/use-video-section'
import { EMPTY_VERSION } from '@/app/cms/(authed)/blog/[id]/edit/types'

const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const change = (el: Element, value: string) => fireEvent.change(el, { target: { value } })
const settle = async () => {
  await act(async () => { await vi.dynamicImportSettled() })
  await tick()
}

/** Chamado só quando o clique chega ao link: é a navegação. */
const followed = vi.fn()
let link: HTMLAnchorElement | undefined
async function clickOut() {
  link?.remove()
  link = document.body.appendChild(Object.assign(document.createElement('a'), { href: '/cms/outra' }))
  link.addEventListener('click', (e) => { e.preventDefault(); followed() })
  await act(async () => { fireEvent.click(link!) })
}
const dialog = () => screen.queryByRole('dialog', { name: 'Alterações não salvas' })
const press = async (name: string | RegExp) => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
}
const store = new Map<string, string>()
const band = () => screen.queryByText('Não salvou. Não feche a página.')
const localCopies = () => [...store.keys()].filter((k) => k.startsWith('editor-'))

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  store.clear()
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() { return store.size },
    },
    writable: true,
    configurable: true,
  })
  window.history.replaceState(null, '', '/cms/origem')
  nl.saveEdition.mockResolvedValue({ ok: true })
  blog.savePost.mockResolvedValue({ ok: true })
})
afterEach(() => {
  link?.remove()
  cleanup()
  resetSaveFailures()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.sessionStorage.clear()
  vi.useRealTimers()
})

type Edition = NonNullable<Parameters<typeof EditionEditor>[0]['edition']>
const openNewsletter = async (status: string) => {
  const edition: Edition = {
    id: 'e1', subject: 'Assunto', preheader: null, content_json: null, content_html: null,
    status, notes: null, newsletter_type_id: null, newsletter_types: null, segment: 'all',
    web_archive_enabled: true,
  }
  render(<EditionEditor edition={edition} siteId="s1" subscriberCount={3} types={[]} nowMs={Date.now()} />)
  await settle()
}
const openBlogNew = async (status: string) => {
  render(
    <PostEditionEditor locale="pt-BR" tagId={null} defaultLocale="pt-BR" tags={[]} supportedLocales={['pt-BR']}
      siteId="s1" existingPostId="p1" initialStatus={status} initialTitle="Título" />,
  )
  await settle()
}
const openBlogId = async (status: string) => {
  const initialState = {
    postId: 'p1', code: 'tg-01', siteId: 's1', siteTimezone: 'America/Sao_Paulo',
    activeStage: 'rascunho', activeLang: 'pt', focus: false, inspectorOpen: false, categories: [],
    content: { pt: { ...EMPTY_VERSION, title: 'Título', slug: 'titulo' } },
    shared: {
      status, category: '', tagId: null, tags: [], hashtags: [], hook: '', synopsis: '',
      plevel: null, previousPostId: null, continuesInNext: false, keyPoints: [],
      pullQuote: '', notes: [], colophon: '', coverPrompt: '', history: [],
    },
    saveStatus: 'idle', scrollToImageId: null,
  } as Parameters<typeof EditorClient>[0]['initialState']
  render(<EditorClient initialState={initialState} />)
  await settle()
}

const EDITORS = {
  newsletter: {
    open: openNewsletter,
    manual: ['scheduled'],
    save: nl.saveEdition,
    type: (v: string) => change(screen.getByPlaceholderText(/subject|assunto/i), v),
    sent: () => (nl.saveEdition.mock.calls.at(-1)![1] as { subject: string }).subject,
  },
  'blog/new': {
    open: openBlogNew,
    manual: ['ready'],
    save: blog.savePost,
    type: (v: string) => change(screen.getByLabelText('Post title'), v),
    sent: () => (blog.savePost.mock.calls.at(-1)![2] as { title: string }).title,
  },
  'blog/[id]': {
    open: openBlogId,
    manual: ['ready', 'published'],
    save: blog.savePost,
    type: (v: string) => change(screen.getByTestId('doc-title'), v),
    sent: () => (blog.savePost.mock.calls.at(-1)![2] as { title: string }).title,
  },
} as const
const names = Object.keys(EDITORS) as (keyof typeof EDITORS)[]

describe.each(names)('%s: sair por link', (name) => {
  const { open, save, type, sent, manual } = EDITORS[name]

  it('digitar e clicar na hora grava antes de navegar', async () => {
    await open('draft')
    type('Texto novo')
    await clickOut()
    await tick()
    expect(save).toHaveBeenCalledTimes(1)
    expect(sent()).toBe('Texto novo')
    expect(followed).toHaveBeenCalledTimes(1)
    expect(save.mock.invocationCallOrder[0]!).toBeLessThan(followed.mock.invocationCallOrder[0]!)
    expect(dialog()).toBeNull()
  })

  it('gravação falhou: diálogo e fica; Descartar sai sem gravar de novo nem deixar cópia', async () => {
    await open('draft')
    save.mockResolvedValue({ ok: false, error: 'db' })
    type('Texto novo')
    await clickOut()
    await tick()
    expect(followed).not.toHaveBeenCalled()
    expect(dialog()).not.toBeNull()
    const calls = save.mock.calls.length
    await press('Descartar')
    await tick(60_000)
    expect(followed).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledTimes(calls)
    expect(localCopies()).toEqual([])
  })

  it.each(manual)('%s: diálogo na hora, sem gravar; Descartar não grava', async (status) => {
    await open(status)
    type('Texto novo')
    await clickOut()
    expect(dialog()).not.toBeNull()
    expect(followed).not.toHaveBeenCalled()
    await tick(10_000)
    expect(save).not.toHaveBeenCalled()
    await press('Descartar')
    await tick(60_000)
    expect(followed).toHaveBeenCalledTimes(1)
    expect(save).not.toHaveBeenCalled()
    expect(localCopies()).toEqual([])
  })

  it('sem mudança: navega sem esperar', async () => {
    await open('draft')
    await clickOut()
    expect(followed).toHaveBeenCalledTimes(1)
    expect(save).not.toHaveBeenCalled()
    expect(dialog()).toBeNull()
  })
})

describe.each(['newsletter', 'blog/new'] as const)('%s: botão Hub com texto pendente', (name) => {
  it('grava uma vez só e o link segue para o Hub', async () => {
    const { open, save, type } = EDITORS[name]
    await open('draft')
    type('Texto novo')
    /** O clique que chega ao documento sem preventDefault é o que o navegador seguiria. */
    const reached: boolean[] = []
    const seen = (e: Event) => { reached.push(e.defaultPrevented); e.preventDefault() }
    document.addEventListener('click', seen)
    await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Hub' })) })
    await tick(10_000)
    document.removeEventListener('click', seen)
    expect(save).toHaveBeenCalledTimes(1)
    expect(reached).toEqual([false])
    expect(router.back).not.toHaveBeenCalled()
  })
})

describe.each([
  ['newsletter', 'cms:newsletters-hub', 'tab=schedule&type=t1', '/cms/newsletters', '/cms/newsletters?tab=editorial'],
  ['blog/new', 'cms:blog-hub', 'tab=schedule&tag=t1&locale=en', '/cms/blog', '/cms/blog'],
] as const)('%s: o link Hub volta com os filtros', (name, key, query, base, fallback) => {
  const hubHref = async () => {
    await EDITORS[name].open('draft')
    return screen.getByRole('link', { name: 'Hub' }).getAttribute('href')
  }

  it('usa a query guardada pelo Hub, só com os parâmetros conhecidos', async () => {
    window.sessionStorage.setItem(key, `${query}&next=/fora`)
    expect(await hubHref()).toBe(`${base}?${query}`)
  })

  it('sem nada guardado: o href padrão', async () => {
    expect(await hubHref()).toBe(fallback)
  })

  it('sessionStorage indisponível: o href padrão', async () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => { throw new Error('SecurityError') })
    expect(await hubHref()).toBe(fallback)
  })
})

describe.each(['newsletter', 'blog/new'] as const)('%s: agendar e clicar logo', (name) => {
  const action = () => (name === 'newsletter' ? act_.scheduleEdition : act_.movePost)
  const startSchedule = async () => {
    if (name === 'newsletter') {
      await press('Schedule')
      const modal = screen.getByRole('dialog')
      await act(async () => { fireEvent.click([...modal.querySelectorAll('button')].at(-1)!) })
    } else {
      // Do rascunho, o post só sai por "Mark ready" (dali para agendar já é manual).
      await press(/^draft$/)
      await press('Mark ready')
    }
    await tick()
    expect(action()).toHaveBeenCalledTimes(1)
  }

  it('com o agendamento sem resposta: pergunta, sem gravar', async () => {
    const { open, save, type } = EDITORS[name]
    action().mockReturnValue(new Promise(() => {}))
    await open('draft')
    await startSchedule()
    type('Texto novo')
    await clickOut()
    expect(dialog()).not.toBeNull()
    expect(followed).not.toHaveBeenCalled()
    expect(save).not.toHaveBeenCalled()
  })

  it('agendamento recusado: volta a gravar e seguir', async () => {
    const { open, save, type } = EDITORS[name]
    action().mockResolvedValue({ ok: false, error: 'db' })
    await open('draft')
    await startSchedule()
    // A janela de agendar pode continuar aberta na recusa.
    const cancel = screen.queryByRole('button', { name: 'Cancel' })
    if (cancel) await act(async () => { fireEvent.click(cancel) })
    type('Texto novo')
    await clickOut()
    await tick()
    expect(dialog()).toBeNull()
    expect(save).toHaveBeenCalledTimes(1)
    expect(followed).toHaveBeenCalledTimes(1)
  })
})

describe('newsletter nova: saída confirmada antes da criação', () => {
  it('o timer do assunto não cria a edição depois', async () => {
    nl.createEdition.mockResolvedValue({ ok: true, editionId: 'e9' })
    render(<EditionEditor edition={null} siteId="s1" subscriberCount={3} types={[]} nowMs={Date.now()} />)
    await settle()
    change(screen.getByPlaceholderText(/subject|assunto/i), 'Assunto')
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await clickOut()
    expect(followed).toHaveBeenCalledTimes(1)
    await tick(30_000)
    expect(nl.createEdition).not.toHaveBeenCalled()
  })
})

describe('blog/new: saída confirmada com a criação falhada', () => {
  it('a nova tentativa não cria o post depois', async () => {
    blog.createPost.mockResolvedValue({ ok: false, error: 'db' })
    render(<PostEditionEditor locale="pt-BR" tagId={null} defaultLocale="pt-BR" tags={[]} supportedLocales={['pt-BR']} siteId="s1" />)
    change(screen.getByLabelText('Post title'), 'Título')
    fireEvent.blur(screen.getByLabelText('Post title'))
    await tick()
    change(screen.getByLabelText('Corpo'), 'corpo')
    expect(blog.createPost).toHaveBeenCalledTimes(1)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await clickOut()
    expect(followed).toHaveBeenCalledTimes(1)
    await tick(30_000)
    expect(blog.createPost).toHaveBeenCalledTimes(1)
  })
})

describe('video: sair por link', () => {
  const fetchMock = vi.fn()
  const ok = async () => ({
    ok: true, status: 200,
    json: async () => ({ data: { rev: 1, source: 'user', edited: true, updated_at: '' }, meta: { item_version: 2 } }),
  })
  beforeEach(() => {
    fetchMock.mockReset().mockImplementation(ok)
    vi.stubGlobal('fetch', fetchMock)
    video.saveVideoTitle.mockResolvedValue({ ok: true, version: 2 })
  })
  const patches = () => fetchMock.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'PATCH')

  async function openVideo(edit = true) {
    const ideia = { title: 'Antigo', direction: '', siblings: [], logline: '', angles: '', framework: '' }
    const view = render(
      <><SaveFailedBands layout /><VideoEditorClient
        initialState={{
          itemId: 'vid-1', code: 'V-A07', siteId: 's1', stage: 'idea', version: 1, primaryLang: 'pt',
          activeLang: 'pt', activeStage: 'ideia', focus: false, notes: false,
          recordingOpen: false, handoffOpen: false, coworkOpen: false,
        }}
        initial={{ ideia: { pt: ideia, en: ideia }, roteiro: { pt: null, en: null }, pillar: undefined, durationRange: undefined } as never}
      /></>,
    )
    await settle()
    if (edit) await act(async () => { fireEvent.click(screen.getByTitle(/clique para editar/)) })
    return view.container.querySelector<HTMLElement>('.vi-canvas [contenteditable="true"]')
  }
  /** Digita sem sair do campo: o blur só vem do próprio clique no link. */
  const typeTitle = (field: HTMLElement, v: string) => act(() => { field.focus(); field.textContent = v })

  it('digitar e clicar na hora grava antes de navegar', async () => {
    const field = (await openVideo())!
    typeTitle(field, 'Texto novo')
    await clickOut()
    await tick()
    expect(video.saveVideoTitle).toHaveBeenCalledTimes(1)
    expect(video.saveVideoTitle.mock.calls[0]![2]).toBe('Texto novo')
    expect(patches()).toHaveLength(1)
    expect(followed).toHaveBeenCalledTimes(1)
    expect(video.saveVideoTitle.mock.invocationCallOrder[0]!).toBeLessThan(followed.mock.invocationCallOrder[0]!)
  })

  it.each([
    ['título recusado', () => video.saveVideoTitle.mockResolvedValue({ ok: false, error: 'db' })],
    ['seção recusada', () => fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) })],
  ])('%s: diálogo e fica; Descartar sai sem gravar de novo', async (_n, breakIt) => {
    const field = (await openVideo())!
    breakIt()
    typeTitle(field, 'Texto novo')
    await clickOut()
    await tick()
    expect(followed).not.toHaveBeenCalled()
    expect(dialog()).not.toBeNull()
    const calls = [video.saveVideoTitle.mock.calls.length, patches().length]
    await press('Descartar')
    await tick(60_000)
    expect(followed).toHaveBeenCalledTimes(1)
    expect([video.saveVideoTitle.mock.calls.length, patches().length]).toEqual(calls)
    expect(localCopies()).toEqual([])
  })

  it('só leitura (sem Editar): navega sem esperar nem gravar', async () => {
    await openVideo(false)
    await clickOut()
    expect(followed).toHaveBeenCalledTimes(1)
    expect(video.saveVideoTitle).not.toHaveBeenCalled()
    expect(patches()).toHaveLength(0)
  })

  it('editando sem mudança: navega sem esperar nem gravar', async () => {
    await openVideo()
    await clickOut()
    expect(followed).toHaveBeenCalledTimes(1)
    expect(video.saveVideoTitle).not.toHaveBeenCalled()
    expect(patches()).toHaveLength(0)
  })

  /** Uma versão só para o item: título e seções conferem a mesma. */
  const jsonRes = (status: number, body: object) => ({ ok: status < 300, status, json: async () => body })
  const saved = (version: number) => jsonRes(200, { data: { rev: 1, source: 'user', edited: true, updated_at: '' }, meta: { item_version: version } })
  const sentVersion = (init: RequestInit) => Number((init.headers as Record<string, string>)['X-Expected-Version'])
  const direction = () => document.querySelector<HTMLElement>('.vi-seed-text')!

  it('título e seção juntos, seção recusada por corrida: navega sem diálogo', async () => {
    let tries = 0
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method !== 'PATCH') return jsonRes(200, { data: { content: {}, rev: 0 }, meta: { item_version: 2 } })
      return ++tries === 1 ? jsonRes(409, {}) : saved(3)
    })
    const field = (await openVideo())!
    typeTitle(field, 'Texto novo')
    await clickOut()
    await tick()
    expect(dialog()).toBeNull()
    expect(followed).toHaveBeenCalledTimes(1)
    expect(patches()).toHaveLength(2)
  })

  it('título recusado porque a seção subiu a versão: reenvia com a nova e navega', async () => {
    let version = 1
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
      if (sentVersion(init) !== version) return jsonRes(412, { error: { current: version } })
      return saved(++version)
    })
    video.saveVideoTitle.mockImplementation(async (_id: string, _lang: string, _t: string, expected: number) => {
      for (let i = 0; i < 5; i++) await Promise.resolve()
      return expected === version ? { ok: true, version: ++version } : { ok: false, error: 'version' }
    })
    const field = (await openVideo())!
    typeTitle(field, 'Texto novo')
    await clickOut()
    await tick()
    expect(dialog()).toBeNull()
    expect(followed).toHaveBeenCalledTimes(1)
    expect(video.saveVideoTitle).toHaveBeenCalledTimes(2)
  })

  it('Descartar depois dos 4 s: o envio preso não leva a edição seguinte', async () => {
    let release = () => {}
    fetchMock.mockImplementation(() => new Promise((resolve) => { release = () => resolve(saved(2)) }))
    await openVideo()
    typeTitle(direction(), 'A')
    await act(async () => { fireEvent.blur(direction()) })
    typeTitle(direction(), 'B')
    await clickOut()
    await tick(4_000)
    expect(dialog()).not.toBeNull()
    await press('Descartar')
    await act(async () => { release() })
    await tick(60_000)
    expect(followed).toHaveBeenCalledTimes(1)
    expect(patches()).toHaveLength(1)
  })

  it('Descartar depois dos 4 s: título preso e depois recusado não é reenviado', async () => {
    let release = () => {}
    video.saveVideoTitle.mockImplementation(() => new Promise((resolve) => { release = () => resolve({ ok: false, error: 'db' }) }))
    const field = (await openVideo())!
    typeTitle(field, 'Texto novo')
    await clickOut()
    await tick(4_000)
    expect(dialog()).not.toBeNull()
    await press('Descartar')
    await act(async () => { release() })
    await tick(60_000)
    expect(followed).toHaveBeenCalledTimes(1)
    expect(video.saveVideoTitle).toHaveBeenCalledTimes(1)
  })

  it('sem rede, "Salvar e sair" não navega', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const field = (await openVideo())!
    typeTitle(field, 'Texto novo')
    await clickOut()
    await tick()
    await press('Salvar e sair')
    await tick()
    expect(followed).not.toHaveBeenCalled()
  })

  it('título recusado: avisa e não diz "Rascunho salvo"', async () => {
    video.saveVideoTitle.mockResolvedValue({ ok: false, error: 'db' })
    const field = (await openVideo())!
    typeTitle(field, 'Texto novo')
    await act(async () => { fireEvent.blur(field) })
    await tick()
    expect(band()).not.toBeNull()
    expect(screen.queryByText('Rascunho salvo', { selector: '[role="status"]' })).toBeNull()
    video.saveVideoTitle.mockResolvedValue({ ok: true, version: 2 })
    await press('Tentar de novo')
    await tick()
    expect(video.saveVideoTitle.mock.calls.at(-1)![2]).toBe('Texto novo')
    expect(band()).toBeNull()
  })

  it.each(['título', 'seção'])('Descartar tira a faixa: %s', async (what) => {
    if (what === 'título') video.saveVideoTitle.mockResolvedValue({ ok: false, error: 'db' })
    else fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) })
    const field = (await openVideo())!
    typeTitle(field, 'Texto novo')
    await clickOut()
    await tick()
    await press('Descartar')
    await tick()
    expect(band()).toBeNull()
  })
})

describe('video: keepLocal em voo', () => {
  it('uma edição gravada durante ele não é dada por aceita antes da resposta', async () => {
    const res = (status: number, body: object) => ({ ok: status < 300, status, json: async () => body })
    let release = () => {}
    const answers = [
      async () => res(409, {}),
      async () => res(200, { data: { content: {}, rev: 3 }, meta: { item_version: 2 } }),
      () => new Promise((resolve) => { release = () => resolve(res(200, { data: { rev: 4 }, meta: { item_version: 3 } })) }),
      async () => res(500, {}),
    ]
    let n = 0
    vi.stubGlobal('fetch', vi.fn(() => answers[n++]!()))
    const { result } = renderHook(() => useVideoSection({
      itemId: 'vid-1', sectionBase: 'ideia', lang: 'pt', format: 'video', itemVersion: 1, initialData: null,
    }))
    await act(async () => {
      result.current.setContent({ title: 'A' } as never)
      await result.current.save()
    })
    let kept: Promise<void> | undefined
    await act(async () => { kept = result.current.keepLocal() })
    await act(async () => {
      result.current.setContent({ title: 'B' } as never)
      void result.current.save()
    })
    await act(async () => { release(); await kept })
    await tick()
    expect(n).toBe(4)
    expect(result.current.isPending()).toBe(true)
  })
})

describe('blog/[id]: a faixa de texto não salvo', () => {
  const failed = async () => {
    await openBlogId('draft')
    blog.savePost.mockResolvedValue({ ok: false, error: 'db' })
    EDITORS['blog/[id]'].type('Texto novo')
    await clickOut()
    await tick()
  }

  it('"Tentar de novo" grava o que está na tela e a faixa sai', async () => {
    await failed()
    expect(band()).not.toBeNull()
    blog.savePost.mockResolvedValue({ ok: true })
    await press('Tentar de novo')
    await tick()
    expect(EDITORS['blog/[id]'].sent()).toBe('Texto novo')
    expect(band()).toBeNull()
  })

  it('Descartar tira a faixa', async () => {
    await failed()
    await press('Descartar')
    await tick()
    expect(band()).toBeNull()
  })

  it('a faixa sobrevive à saída da tela e ainda grava o texto', async () => {
    await failed()
    cleanup()
    render(<SaveFailedBands layout />)
    expect(band()).not.toBeNull()
    blog.savePost.mockResolvedValue({ ok: true })
    await press('Tentar de novo')
    await tick()
    expect(EDITORS['blog/[id]'].sent()).toBe('Texto novo')
    expect(band()).toBeNull()
  })
})

/** O que o botão "Copiar texto" põe na área de transferência. */
async function copied() {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  await press('Copiar texto')
  return writeText.mock.calls[0]![0] as string
}
const retryButton = () => screen.queryByRole('button', { name: 'Tentar de novo' })

describe('blog/[id]: faixa antiga com a tela reaberta ou publicada', () => {
  const failDraft = async () => {
    await openBlogId('draft')
    blog.savePost.mockResolvedValue({ ok: false, error: 'db' })
    EDITORS['blog/[id]'].type('Texto velho')
    await clickOut()
    await tick()
    cleanup()
  }

  it('reaberto o post, a faixa antiga vira "Copiar texto" e não regrava', async () => {
    await failDraft()
    blog.savePost.mockResolvedValue({ ok: true })
    await openBlogId('draft')
    expect(retryButton()).toBeNull()
    expect(await copied()).toContain('Texto velho')
  })

  it('publicado e fora da tela: só "Copiar texto"', async () => {
    await openBlogId('published')
    blog.savePost.mockResolvedValue({ ok: false, error: 'db' })
    EDITORS['blog/[id]'].type('Texto no ar')
    await clickOut()
    await press('Salvar e sair')
    await tick()
    expect(retryButton()).not.toBeNull()
    cleanup()
    render(<SaveFailedBands layout />)
    expect(retryButton()).toBeNull()
    expect(await copied()).toContain('Texto no ar')
  })

  it('o retry antigo que dá certo não tira a faixa da tela nova', async () => {
    await failDraft()
    render(<SaveFailedBands layout />)
    let release = () => {}
    blog.savePost.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve({ ok: true }) }))
    await press('Tentar de novo')
    cleanup()
    await openBlogId('draft')
    EDITORS['blog/[id]'].type('Texto novo')
    await clickOut()
    await tick()
    await act(async () => { release() })
    await tick()
    expect(retryButton()).not.toBeNull()
  })
})

describe('video: faixa do título', () => {
  const res = (status: number, body: object) => ({ ok: status < 300, status, json: async () => body })
  const fetchMock = vi.fn()
  beforeEach(() => {
    fetchMock.mockReset().mockImplementation(async () => res(200, { data: { rev: 1, source: 'user', edited: true, updated_at: '' }, meta: { item_version: 2 } }))
    vi.stubGlobal('fetch', fetchMock)
    video.saveVideoTitle.mockReset().mockResolvedValue({ ok: false, error: 'db' })
  })

  async function openVideo() {
    const ideia = { title: 'Antigo', direction: '', siblings: [], logline: '', angles: '', framework: '' }
    const view = render(
      <><SaveFailedBands layout /><VideoEditorClient
        initialState={{
          itemId: 'vid-1', code: 'V-A07', siteId: 's1', stage: 'idea', version: 1, primaryLang: 'pt',
          activeLang: 'pt', activeStage: 'ideia', focus: false, notes: false,
          recordingOpen: false, handoffOpen: false, coworkOpen: false,
        }}
        initial={{ ideia: { pt: ideia, en: ideia }, roteiro: { pt: null, en: null }, pillar: undefined, durationRange: undefined } as never}
      /></>,
    )
    await settle()
    await act(async () => { fireEvent.click(screen.getByTitle(/clique para editar/)) })
    return view.container.querySelector<HTMLElement>('.vi-canvas [contenteditable="true"]')!
  }
  const blurWith = async (field: HTMLElement, v: string) => {
    // blur() tira o foco de verdade: focar outro campo não repete o envio deste.
    await act(async () => { field.focus(); field.textContent = v; field.blur() })
    await tick()
  }
  const toggleMode = () => act(async () => { fireEvent.click(document.querySelector('.ed-editmode') as Element) })

  it('conflito de versão: "Copiar texto" no lugar de tentar de novo', async () => {
    video.saveVideoTitle.mockResolvedValue({ ok: false, error: 'version_conflict' })
    await blurWith(await openVideo(), 'Meu título')
    expect(retryButton()).toBeNull()
    expect(await copied()).toBe('Meu título')
    expect(video.saveVideoTitle).toHaveBeenCalledTimes(1)
  })

  it('a versão subiu durante o envio: reenvia uma vez', async () => {
    let release = () => {}
    video.saveVideoTitle
      .mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve({ ok: false, error: 'version_conflict' }) }))
      .mockResolvedValue({ ok: true, version: 3 })
    await blurWith(await openVideo(), 'Meu título')
    await blurWith(document.querySelector<HTMLElement>('.vi-seed-text')!, 'rumo')
    await act(async () => { release() })
    await tick()
    expect(video.saveVideoTitle).toHaveBeenCalledTimes(2)
    expect(video.saveVideoTitle.mock.calls[1]![3]).toBe(2)
    expect(band()).toBeNull()
  })

  it('em visualização o botão some, e volta ao editar', async () => {
    await blurWith(await openVideo(), 'Meu título')
    expect(retryButton()).not.toBeNull()
    await toggleMode()
    expect(retryButton()).toBeNull()
    await toggleMode()
    expect(retryButton()).not.toBeNull()
  })

  it.each(['editando', 'visualizando'])('reaberto o vídeo (saiu %s): só "Copiar texto"', async (mode) => {
    await blurWith(await openVideo(), 'Título velho')
    if (mode === 'visualizando') await toggleMode()
    cleanup()
    await openVideo()
    expect(retryButton()).toBeNull()
    expect(await copied()).toBe('Título velho')
  })

  it('saiu em visualização: a faixa do layout oferece copiar', async () => {
    await blurWith(await openVideo(), 'Título velho')
    await toggleMode()
    cleanup()
    render(<SaveFailedBands layout />)
    expect(await copied()).toBe('Título velho')
  })
})
