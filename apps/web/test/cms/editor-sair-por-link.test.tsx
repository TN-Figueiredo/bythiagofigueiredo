import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'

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
  createFromPipeline: vi.fn(),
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
  sendTestEmail: vi.fn(), scheduleEdition: vi.fn(), sendNow: vi.fn(),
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

import { EditionEditor } from '@/app/cms/(authed)/newsletters/[id]/edit/edition-editor'
import { PostEditionEditor } from '@/app/cms/(authed)/blog/new/post-edition-editor'
import { EditorClient } from '@/app/cms/(authed)/blog/[id]/edit/editor-client'
import { VideoEditorClient } from '@/app/cms/(authed)/video/[id]/edit/editor-client'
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
  window.sessionStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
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
  it('grava uma vez só e sai', async () => {
    const { open, save, type } = EDITORS[name]
    await open('draft')
    type('Texto novo')
    await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Hub' })) })
    await tick(10_000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(save.mock.invocationCallOrder[0]!).toBeLessThan(router.back.mock.invocationCallOrder[0]!)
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
      <VideoEditorClient
        initialState={{
          itemId: 'vid-1', code: 'V-A07', siteId: 's1', stage: 'idea', version: 1, primaryLang: 'pt',
          activeLang: 'pt', activeStage: 'ideia', focus: false, notes: false,
          recordingOpen: false, handoffOpen: false, coworkOpen: false,
        }}
        initial={{ ideia: { pt: ideia, en: ideia }, roteiro: { pt: null, en: null }, pillar: undefined, durationRange: undefined } as never}
      />,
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
})
