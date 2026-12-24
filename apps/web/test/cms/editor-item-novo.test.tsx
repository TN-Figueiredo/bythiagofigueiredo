import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { StrictMode } from 'react'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'

// Item novo: o que se digita antes, durante e depois da criação chega ao servidor e continua
// na tela depois do redirecionamento. Editores de verdade; só o TipTap é uma textarea que,
// como ele, lê o conteúdo ao montar.

const nl = vi.hoisted(() => ({ saveEdition: vi.fn(), createEdition: vi.fn() }))
const blog = vi.hoisted(() => ({ savePost: vi.fn(), createPost: vi.fn() }))
const tiptap = vi.hoisted(() => ({
  upload: null as null | ((file: File) => Promise<string | null>),
  gallery: null as null | (() => void),
}))
const act_ = vi.hoisted(() => ({
  duplicateEdition: vi.fn(), uploadNewsletterImage: vi.fn(),
  movePost: vi.fn(), deleteHubPost: vi.fn(), duplicatePost: vi.fn(), uploadAsset: vi.fn(),
}))
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }))

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), loading: vi.fn() } }))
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
vi.mock('@/app/cms/(authed)/blog/_shared/series-fields', () => ({ SeriesFields: () => null }))

import { EditionEditor } from '@/app/cms/(authed)/newsletters/[id]/edit/edition-editor'
import { PostEditionEditor } from '@/app/cms/(authed)/blog/new/post-edition-editor'
import { EditorProvider } from '@/app/cms/(authed)/blog/[id]/edit/context'
import { DocumentCanvas } from '@/app/cms/(authed)/blog/[id]/edit/editor-client'
import { EMPTY_VERSION } from '@/app/cms/(authed)/blog/[id]/edit/types'
import { captureFocus } from '@/app/cms/(authed)/_shared/editor/new-item-leave'

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => { resolve = r })
  return { promise, resolve }
}
const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const change = (el: Element, value: string) => fireEvent.change(el, { target: { value } })
const body = () => screen.getByLabelText('Corpo') as HTMLTextAreaElement
/** Sai de qualquer campo e espera a folga: é quando a tela pode trocar. */
const leaveFields = async () => {
  act(() => { (document.activeElement as HTMLElement | null)?.blur() })
  await tick(400)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  nl.saveEdition.mockResolvedValue({ ok: true })
  blog.savePost.mockResolvedValue({ ok: true })
  const store = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() { return store.size },
    },
    writable: true,
  })
})
afterEach(() => {
  cleanup()
  window.sessionStorage.clear()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

type Edition = NonNullable<Parameters<typeof EditionEditor>[0]['edition']>
// Strict Mode monta duas vezes, como o next dev.
const newsletter = (edition: Edition | null) => (
  <StrictMode>
    <EditionEditor key={edition?.id ?? 'new'} edition={edition} siteId="s1" subscriberCount={3} types={[]} nowMs={Date.now()} />
  </StrictMode>
)
const subject = () => screen.getByPlaceholderText(/subject|assunto/i) as HTMLInputElement
const lastEdition = () => nl.saveEdition.mock.calls.at(-1)![1] as { subject: string; content_html?: string }

/** A edição como o servidor a releu: só o que foi na criação. */
const staleEdition = (id: string): Edition => ({
  id, subject: 'Assunto', preheader: null, content_json: null, content_html: null, status: 'draft',
  notes: null, newsletter_type_id: null, newsletter_types: null, segment: 'all', web_archive_enabled: true,
})

describe('newsletters/new: nada do que se digita some', () => {
  it('corpo antes, durante e depois da criação', async () => {
    const creation = deferred<{ ok: true; editionId: string }>()
    nl.createEdition.mockReturnValue(creation.promise)
    const view = render(newsletter(null))
    change(body(), 'antes')
    change(subject(), 'Assunto')
    fireEvent.blur(subject())
    change(body(), 'antes durante')
    await act(async () => { creation.resolve({ ok: true, editionId: 'n1' }) })
    await tick()
    expect(lastEdition().content_html).toBe('<p>antes durante</p>')
    await leaveFields()
    expect(router.replace).toHaveBeenCalledWith('/cms/newsletters/n1/edit')
    // Entre o pedido de navegação e a tela nova.
    change(body(), 'antes durante navegando')
    view.rerender(newsletter(staleEdition('n1')))
    await tick()
    expect(body().value).toBe('antes durante navegando')
    expect(lastEdition().content_html).toBe('<p>antes durante navegando</p>')
    change(body(), 'antes durante navegando depois')
    await tick(3100)
    expect(lastEdition().content_html).toBe('<p>antes durante navegando depois</p>')
    expect(nl.createEdition).toHaveBeenCalledTimes(1)
  })

  it('o assunto digitado sozinho cria um item só e grava o texto inteiro', async () => {
    const creation = deferred<{ ok: true; editionId: string }>()
    nl.createEdition.mockReturnValue(creation.promise)
    render(newsletter(null))
    change(subject(), 'Ass')
    await tick(3100)
    expect(nl.createEdition).toHaveBeenCalledTimes(1)
    change(subject(), 'Assunto inteiro')
    fireEvent.blur(subject())
    await act(async () => { creation.resolve({ ok: true, editionId: 'n2' }) })
    await tick(3100)
    expect(lastEdition().subject).toBe('Assunto inteiro')
    expect(nl.createEdition).toHaveBeenCalledTimes(1)
  })

  it('se gravar falha, não sai da tela; sai quando a nova tentativa grava', async () => {
    nl.createEdition.mockResolvedValue({ ok: true, editionId: 'n3' })
    nl.saveEdition.mockResolvedValueOnce({ ok: false, error: 'db' })
    render(newsletter(null))
    change(body(), 'texto')
    change(subject(), 'Assunto')
    fireEvent.blur(subject())
    await tick()
    expect(router.replace).not.toHaveBeenCalled()
    await tick(2100)
    await leaveFields()
    expect(router.replace).toHaveBeenCalledWith('/cms/newsletters/n3/edit')
  })

  it('digitando 15 s sem parar no corpo, não troca de tela e o autosave grava no id criado', async () => {
    nl.createEdition.mockResolvedValue({ ok: true, editionId: 'n4' })
    render(newsletter(null))
    change(subject(), 'Assunto')
    fireEvent.blur(subject())
    await tick()
    body().focus()
    for (let i = 0; i < 15; i++) { change(body(), `ab ${i}`); await tick(1000) }
    await tick(4000)
    expect(router.replace).not.toHaveBeenCalled()
    expect(nl.saveEdition.mock.calls.at(-1)![0]).toBe('n4')
    expect(lastEdition().content_html).toBe('<p>ab 14</p>')
  })

  it('pausa com o foco no corpo não troca; fora dos campos troca uma vez', async () => {
    nl.createEdition.mockResolvedValue({ ok: true, editionId: 'n20' })
    render(newsletter(null))
    change(subject(), 'Assunto')
    fireEvent.blur(subject())
    await tick()
    body().focus()
    change(body(), 'texto')
    await tick(3100)
    await tick(20_000)
    expect(router.replace).not.toHaveBeenCalled()
    // O foco só passa de um campo a outro: não conta.
    act(() => { body().blur() })
    await tick(200)
    act(() => { subject().focus() })
    await tick(1000)
    expect(router.replace).not.toHaveBeenCalled()
    await leaveFields()
    await tick(5000)
    expect(router.replace).toHaveBeenCalledTimes(1)
    expect(router.replace).toHaveBeenCalledWith('/cms/newsletters/n20/edit')
  })

  it('composição de teclado em curso segura a troca', async () => {
    nl.createEdition.mockResolvedValue({ ok: true, editionId: 'n21' })
    render(newsletter(null))
    change(subject(), 'Assunto')
    fireEvent.blur(subject())
    fireEvent.compositionStart(document.body)
    await leaveFields()
    await tick(3000)
    expect(router.replace).not.toHaveBeenCalled()
    fireEvent.compositionEnd(document.body)
    await tick(400)
    expect(router.replace).toHaveBeenCalledTimes(1)
  })

  it('voltou a um campo antes de a tela nova montar: foco e cursor voltam ali', async () => {
    nl.createEdition.mockResolvedValue({ ok: true, editionId: 'n22' })
    const view = render(newsletter(null))
    change(subject(), 'Assunto')
    fireEvent.blur(subject())
    await tick()
    await leaveFields()
    expect(router.replace).toHaveBeenCalledTimes(1)
    body().focus()
    change(body(), 'abcdef')
    body().setSelectionRange(2, 4)
    const old = body()
    view.rerender(newsletter(staleEdition('n22')))
    await tick(100)
    expect(body()).not.toBe(old)
    expect(document.activeElement).toBe(body())
    expect([body().selectionStart, body().selectionEnd]).toEqual([2, 4])
  })

  it('sem foco na origem, a tela nova não foca nada', async () => {
    nl.createEdition.mockResolvedValue({ ok: true, editionId: 'n23' })
    const view = render(newsletter(null))
    change(subject(), 'Assunto')
    fireEvent.blur(subject())
    await tick()
    await leaveFields()
    view.rerender(newsletter(staleEdition('n23')))
    await tick(3000)
    expect(document.activeElement).toBe(document.body)
  })

  it('a tela nova montada antes da gravação recebe o texto, e outro item não', async () => {
    nl.createEdition.mockResolvedValue({ ok: true, editionId: 'n5' })
    nl.saveEdition.mockImplementation(() => new Promise(() => {}))
    const view = render(newsletter(null))
    change(body(), 'só meu')
    change(subject(), 'Assunto')
    fireEvent.blur(subject())
    await tick()
    view.rerender(newsletter(staleEdition('outra')))
    await tick()
    expect(body().value).toBe('')
    view.rerender(newsletter(staleEdition('n5')))
    await tick()
    expect(body().value).toBe('só meu')
  })
})

const postNew = () => (
  <StrictMode>
    <PostEditionEditor key="new" locale="pt-BR" tagId={null} defaultLocale="pt-BR" tags={[]} supportedLocales={['pt-BR']} siteId="s1" />
  </StrictMode>
)

/** blog/[id] como o servidor o releu logo depois de criar: sem o corpo. */
function postEdit(id: string, lang: 'pt' | 'en' = 'pt', stored = { title: 'Título', slug: 'titulo-1700000000000' }) {
  const initialState = {
    postId: id, pipelineItemId: null, code: 'tg-01', siteId: 's1', siteTimezone: 'America/Sao_Paulo',
    activeStage: 'rascunho', editMode: 'edit', activeLang: lang, focus: false, inspectorOpen: false,
    categories: [],
    content: { [lang]: { ...EMPTY_VERSION, ...stored } },
    shared: {
      status: 'draft', category: '', tagId: null, tags: [], hashtags: [], hook: '', synopsis: '',
      plevel: null, previousPostId: null, continuesInNext: false, keyPoints: [],
      pullQuote: '', notes: [], colophon: '', coverPrompt: '', imagePrompts: {}, history: [],
    },
    saveStatus: 'idle', scrollToImageId: null,
  } as Parameters<typeof EditorProvider>[0]['initialState']
  return (
    <StrictMode>
      <EditorProvider key={id} initialState={initialState} saveAction={blog.savePost}>
        <DocumentCanvas />
      </EditorProvider>
    </StrictMode>
  )
}
const lastPost = () => blog.savePost.mock.calls.at(-1)![2] as { title: string; slug: string; content_html: string }

describe('blog/new: nada do que se digita some', () => {
  it('corpo antes, durante e depois da criação', async () => {
    const creation = deferred<{ ok: true; postId: string; slug: string }>()
    blog.createPost.mockReturnValue(creation.promise)
    const view = render(postNew())
    change(screen.getByLabelText('Post title'), 'Título')
    change(body(), 'antes')
    fireEvent.blur(screen.getByLabelText('Post title'))
    change(body(), 'antes durante')
    await act(async () => { creation.resolve({ ok: true, postId: 'p9', slug: 'titulo-1700000000000' }) })
    await tick()
    expect(lastPost().content_html).toBe('<p>antes durante</p>')
    // O sufixo do servidor fica: o endereço limpo pode ser de outro post.
    expect(lastPost().slug).toBe('titulo-1700000000000')
    await leaveFields()
    expect(router.replace).toHaveBeenCalledWith('/cms/blog/p9/edit')
    change(body(), 'antes durante navegando')
    view.rerender(postEdit('p9'))
    await tick()
    expect(body().value).toBe('antes durante navegando')
    expect(lastPost().content_html).toBe('<p>antes durante navegando</p>')
    change(body(), 'antes durante navegando depois')
    await tick(3100)
    expect(lastPost().content_html).toBe('<p>antes durante navegando depois</p>')
    expect(blog.createPost).toHaveBeenCalledTimes(1)
  })

  it('a memória não é aplicada a outro item nem a outro idioma', async () => {
    blog.createPost.mockResolvedValue({ ok: true, postId: 'p10', slug: 'titulo-1700000000000' })
    render(postNew())
    change(screen.getByLabelText('Post title'), 'Título')
    change(body(), 'texto em português')
    fireEvent.blur(screen.getByLabelText('Post title'))
    await tick()
    await leaveFields()
    expect(router.replace).toHaveBeenCalledWith('/cms/blog/p10/edit')
    cleanup()
    blog.savePost.mockClear()
    for (const [id, lang] of [['p11', 'pt'], ['p10', 'en']] as const) {
      render(postEdit(id, lang))
      await tick()
      expect(body().value).toBe('')
      cleanup()
    }
    expect(blog.savePost).not.toHaveBeenCalled()
  })

  it('voltou ao título antes de a tela do post montar: foco e cursor voltam ali', async () => {
    blog.createPost.mockResolvedValue({ ok: true, postId: 'p13', slug: 'titulo-1700000000000' })
    const view = render(postNew())
    change(screen.getByLabelText('Post title'), 'Título')
    fireEvent.blur(screen.getByLabelText('Post title'))
    await tick()
    await leaveFields()
    expect(router.replace).toHaveBeenCalledWith('/cms/blog/p13/edit')
    const before = screen.getByLabelText('Post title') as HTMLTextAreaElement
    act(() => { before.focus() })
    before.setSelectionRange(3, 3)
    view.rerender(postEdit('p13'))
    await tick(100)
    const after = screen.getByTestId('doc-title') as HTMLTextAreaElement
    expect(document.activeElement).toBe(after)
    expect(after.selectionStart).toBe(3)
  })

  it('criado pelo envio de imagem não navega', async () => {
    blog.createPost.mockResolvedValue({ ok: true, postId: 'p12', slug: 'sem-titulo-1' })
    render(postNew())
    await act(async () => { await tiptap.upload!(new File(['x'], 'a.png', { type: 'image/png' })) })
    await tick(11_000)
    expect(blog.createPost).toHaveBeenCalledTimes(1)
    expect(router.replace).not.toHaveBeenCalled()
  })
})

describe('blog: o endereço do rascunho acompanha o título', () => {
  const TS = '-1700000000000'
  const title = () => screen.getByLabelText('Post title')
  const docTitle = () => screen.getByTestId('doc-title') as HTMLTextAreaElement

  it('"Meu", sair do campo, voltar e completar: nas duas telas', async () => {
    const creation = deferred<{ ok: true; postId: string; slug: string }>()
    blog.createPost.mockReturnValue(creation.promise)
    const view = render(postNew())
    change(title(), 'Meu')
    fireEvent.blur(title())
    change(title(), 'Meu post')
    await act(async () => { creation.resolve({ ok: true, postId: 'p20', slug: `meu${TS}` }) })
    await tick()
    expect(lastPost().slug).toBe(`meu-post${TS}`)
    change(title(), 'Meu post sobre X')
    view.rerender(postEdit('p20', 'pt', { title: 'Meu', slug: `meu${TS}` }))
    await tick()
    expect(lastPost().slug).toBe(`meu-post-sobre-x${TS}`)
    change(docTitle(), '')
    change(docTitle(), 'Outro nome')
    await tick(3100)
    expect(lastPost().slug).toBe(`outro-nome${TS}`)
  })

  it('endereço editado à mão na criação não muda em nenhuma das telas', async () => {
    const creation = deferred<{ ok: true; postId: string; slug: string }>()
    blog.createPost.mockReturnValue(creation.promise)
    const view = render(postNew())
    change(title(), 'Meu')
    fireEvent.blur(title())
    change(screen.getByLabelText('Post slug'), 'meu-endereco')
    await act(async () => { creation.resolve({ ok: true, postId: 'p21', slug: `meu${TS}` }) })
    await tick()
    change(title(), 'Meu post')
    view.rerender(postEdit('p21', 'pt', { title: 'Meu', slug: `meu${TS}` }))
    await tick()
    change(docTitle(), 'Meu post sobre X')
    await tick(3100)
    expect(lastPost().slug).toBe('meu-endereco')
  })

  it('criado pelo envio de imagem com título preenchido: segue o título', async () => {
    blog.createPost.mockResolvedValue({ ok: true, postId: 'p22', slug: `foto${TS}` })
    render(postNew())
    change(title(), 'Foto')
    await act(async () => { await tiptap.upload!(new File(['x'], 'a.png', { type: 'image/png' })) })
    await tick()
    change(title(), 'Foto nova')
    await tick(3100)
    expect(lastPost().slug).toBe(`foto-nova${TS}`)
  })
})

/** Sai da tela antiga e volta a digitar antes de a nova montar, com o envio preso. */
async function leaveWithSaveInFlight(save: typeof nl.saveEdition, start: () => void) {
  const finish: ((r: { ok: boolean }) => void)[] = []
  const hang = () => new Promise((r) => { finish.push(r) })
  start()
  await tick()
  await leaveFields()
  expect(router.replace).toHaveBeenCalledTimes(1)
  save.mockClear()
  save.mockImplementationOnce(hang)
  change(body(), 'velho')
  await tick(3100)
  expect(save).toHaveBeenCalledTimes(1)
  return () => act(async () => { finish[0]!({ ok: true }) })
}

describe('item novo: gravação velha nunca chega depois da nova', () => {
  const startNewsletter = () => { change(body(), 'a'); change(subject(), 'Assunto'); fireEvent.blur(subject()) }
  const startPost = () => {
    change(screen.getByLabelText('Post title'), 'Título')
    change(body(), 'a')
    fireEvent.blur(screen.getByLabelText('Post title'))
  }

  it('newsletter: a tela nova espera o envio em andamento', async () => {
    nl.createEdition.mockResolvedValue({ ok: true, editionId: 'n6' })
    let view!: ReturnType<typeof render>
    const finishOld = await leaveWithSaveInFlight(nl.saveEdition, () => { view = render(newsletter(null)); startNewsletter() })
    change(body(), 'novo')
    view.rerender(newsletter(staleEdition('n6')))
    await tick()
    expect(nl.saveEdition).toHaveBeenCalledTimes(1)
    // Digitado durante a espera: também não passa na frente.
    change(body(), 'novo e mais')
    await tick(3100)
    expect(nl.saveEdition).toHaveBeenCalledTimes(1)
    await finishOld()
    await tick()
    expect(lastEdition().content_html).toBe('<p>novo e mais</p>')
  })

  it('newsletter: sair da tela nova durante a espera ainda envia', async () => {
    nl.createEdition.mockResolvedValue({ ok: true, editionId: 'n7' })
    let view!: ReturnType<typeof render>
    const finishOld = await leaveWithSaveInFlight(nl.saveEdition, () => { view = render(newsletter(null)); startNewsletter() })
    change(body(), 'novo')
    view.rerender(newsletter(staleEdition('n7')))
    await tick()
    view.unmount()
    await finishOld()
    await tick()
    expect(lastEdition().content_html).toBe('<p>novo</p>')
  })

  it('blog: a tela do post espera o envio em andamento', async () => {
    blog.createPost.mockResolvedValue({ ok: true, postId: 'p30', slug: 'titulo-1700000000000' })
    let view!: ReturnType<typeof render>
    const finishOld = await leaveWithSaveInFlight(blog.savePost, () => { view = render(postNew()); startPost() })
    change(body(), 'novo')
    view.rerender(postEdit('p30'))
    await tick()
    expect(blog.savePost).toHaveBeenCalledTimes(1)
    await finishOld()
    await tick()
    expect(lastPost().content_html).toBe('<p>novo</p>')
  })
})

describe('item novo: sair da tela antes de a criação responder', () => {
  it('newsletter: o digitado nesse intervalo vai ao servidor', async () => {
    const creation = deferred<{ ok: true; editionId: string }>()
    nl.createEdition.mockReturnValue(creation.promise)
    const view = render(newsletter(null))
    change(body(), 'antes')
    change(subject(), 'Assunto')
    fireEvent.blur(subject())
    change(body(), 'antes durante')
    view.unmount()
    await act(async () => { creation.resolve({ ok: true, editionId: 'n8' }) })
    await tick()
    expect(nl.saveEdition).toHaveBeenCalledTimes(1)
    expect(nl.saveEdition.mock.calls[0]![0]).toBe('n8')
    expect(lastEdition().content_html).toBe('<p>antes durante</p>')
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('blog: o digitado nesse intervalo vai ao servidor', async () => {
    const creation = deferred<{ ok: true; postId: string; slug: string }>()
    blog.createPost.mockReturnValue(creation.promise)
    const view = render(postNew())
    change(screen.getByLabelText('Post title'), 'Título')
    change(body(), 'antes')
    fireEvent.blur(screen.getByLabelText('Post title'))
    change(body(), 'antes durante')
    view.unmount()
    await act(async () => { creation.resolve({ ok: true, postId: 'p31', slug: 'titulo-1700000000000' }) })
    await tick()
    expect(blog.savePost).toHaveBeenCalledTimes(1)
    expect(blog.savePost.mock.calls[0]![0]).toBe('p31')
    expect(lastPost().content_html).toBe('<p>antes durante</p>')
    expect(lastPost().slug).toBe('titulo-1700000000000')
    expect(router.replace).not.toHaveBeenCalled()
  })
})

describe('item novo: gravação direta recusada deixa cópia local', () => {
  const refusals = [
    ['ok:false', () => Promise.resolve({ ok: false, error: 'db' })],
    ['exceção', () => Promise.reject(new Error('rede'))],
  ] as const

  it.each(refusals)('newsletter: %s', async (_name, refuse) => {
    const creation = deferred<{ ok: true; editionId: string }>()
    nl.createEdition.mockReturnValue(creation.promise)
    nl.saveEdition.mockImplementation(refuse)
    const view = render(newsletter(null))
    change(body(), 'não pode sumir')
    change(subject(), 'Assunto')
    fireEvent.blur(subject())
    view.unmount()
    await act(async () => { creation.resolve({ ok: true, editionId: 'n40' }) })
    await tick()
    expect(localStorage.getItem('editor-draft-n40')).toContain('não pode sumir')
  })

  it.each(refusals)('blog: %s', async (_name, refuse) => {
    const creation = deferred<{ ok: true; postId: string; slug: string }>()
    blog.createPost.mockReturnValue(creation.promise)
    blog.savePost.mockImplementation(refuse)
    const view = render(postNew())
    change(screen.getByLabelText('Post title'), 'Título')
    change(body(), 'não pode sumir')
    fireEvent.blur(screen.getByLabelText('Post title'))
    view.unmount()
    await act(async () => { creation.resolve({ ok: true, postId: 'p40', slug: 'titulo-1700000000000' }) })
    await tick()
    expect(localStorage.getItem('editor-draft-p40')).toContain('não pode sumir')
  })
})

describe('item novo: reload em /new', () => {
  const navigation = (type: string) =>
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ type, name: window.location.href } as unknown as PerformanceEntry])
  const marker = (kind: string) => window.sessionStorage.getItem(`cms:new-item:${kind}`)

  it('o id é marcado ao criar e apagado ao sair da tela', async () => {
    blog.createPost.mockResolvedValue({ ok: true, postId: 'p50', slug: 'titulo-1700000000000' })
    const view = render(postNew())
    change(screen.getByLabelText('Post title'), 'Título')
    fireEvent.blur(screen.getByLabelText('Post title'))
    await tick()
    expect(marker('blog')).toBe('p50')
    view.unmount()
    expect(marker('blog')).toBeNull()
  })

  it.each([
    ['blog', () => postNew(), '/cms/blog/x1/edit'],
    ['newsletter', () => newsletter(null), '/cms/newsletters/x1/edit'],
  ] as const)('%s: reload abre o item criado', async (kind, screenNew, url) => {
    navigation('reload')
    window.sessionStorage.setItem(`cms:new-item:${kind}`, 'x1')
    render(screenNew())
    await tick()
    expect(router.replace).toHaveBeenCalledWith(url)
  })

  it.each([
    ['blog', () => postNew()],
    ['newsletter', () => newsletter(null)],
  ] as const)('%s: "novo" clicado de novo abre em branco', async (kind, screenNew) => {
    navigation('navigate')
    window.sessionStorage.setItem(`cms:new-item:${kind}`, 'x1')
    render(screenNew())
    await tick(3000)
    expect(router.replace).not.toHaveBeenCalled()
    expect(marker(kind)).toBeNull()
  })
})

// ─── A troca tem uma trava única ────────────────────────────────────────────

const image = () => new File(['x'], 'a.png', { type: 'image/png' })
async function readyNewsletter(id: string) {
  nl.createEdition.mockResolvedValue({ ok: true, editionId: id })
  const view = render(newsletter(null))
  change(subject(), 'Assunto')
  fireEvent.blur(subject())
  await tick()
  return view
}
async function readyPost(id: string) {
  blog.createPost.mockResolvedValue({ ok: true, postId: id, slug: 'titulo-1700000000000' })
  const view = render(postNew())
  change(screen.getByLabelText('Post title'), 'Título')
  fireEvent.blur(screen.getByLabelText('Post title'))
  await tick()
  return view
}
const click = async (name: RegExp | string) => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
}
const moreMenu = () => screen.getByRole('button', { name: /more|actions|mais|op[cç]/i })
const held = async () => {
  await leaveFields()
  await tick(5000)
  expect(router.replace).not.toHaveBeenCalled()
}
const released = async () => {
  await tick(1000)
  expect(router.replace).toHaveBeenCalledTimes(1)
}

describe('item novo: ação em curso ou coisa aberta segura a troca', () => {
  it.each([
    ['newsletter', readyNewsletter, act_.uploadNewsletterImage, { ok: true, url: 'https://x/a.png' }],
    ['blog', readyPost, act_.uploadAsset, { url: 'https://x/a.png' }],
  ] as const)('%s: envio de imagem', async (_kind, ready, upload, result) => {
    const pending = deferred<unknown>()
    upload.mockReturnValue(pending.promise)
    await ready('h1')
    let done!: Promise<string | null>
    await act(async () => { done = tiptap.upload!(image()) })
    await held()
    await act(async () => { pending.resolve(result); await done })
    await released()
  })

  it.each([['newsletter', readyNewsletter], ['blog', readyPost]] as const)('%s: galeria aberta', async (_kind, ready) => {
    await ready('h2')
    act(() => tiptap.gallery!())
    await held()
    await click('Fechar galeria')
    await released()
  })

  it('seletor de arquivo do sistema: segura do clique até escolher ou cancelar', async () => {
    const input = document.body.appendChild(Object.assign(document.createElement('input'), { type: 'file' }))
    await readyNewsletter('h3')
    fireEvent.click(input)
    await held()
    fireEvent(input, new Event('cancel', { bubbles: true }))
    await released()
    input.remove()
  })

  it.each([['newsletter', readyNewsletter], ['blog', readyPost]] as const)('%s: menu aberto', async (_kind, ready) => {
    await ready('h4')
    const toggle = moreMenu()
    act(() => { fireEvent.click(toggle) })
    await held()
    act(() => { fireEvent.click(toggle) })
    await released()
  })

  it('blog: lista de status aberta e mudança de status em curso', async () => {
    const pending = deferred<{ ok: false; error: string }>()
    act_.movePost.mockReturnValue(pending.promise)
    await readyPost('h5')
    await click(/^draft/i)
    await held()
    await click(/idea/i)
    await held()
    await act(async () => { pending.resolve({ ok: false, error: 'invalid_transition' }) })
    await released()
  })

  it('blog: status que abre outra etapa não troca (os campos não existiriam lá)', async () => {
    act_.movePost.mockResolvedValue({ ok: true })
    await readyPost('h6')
    await click(/^draft/i)
    await click(/idea/i)
    await held()
  })

  it('blog: excluir segura; com exceção, solta', async () => {
    let fail!: () => void
    act_.deleteHubPost.mockReturnValue(new Promise((_, reject) => { fail = () => reject(new Error('rede')) }))
    await readyPost('h7')
    act(() => { fireEvent.click(moreMenu()) })
    await click(/delete|excluir/i)
    const confirm = screen.getByRole('dialog')
    await act(async () => {
      fireEvent.click([...confirm.querySelectorAll('button')].at(-1)!)
    })
    act(() => { fireEvent.click(screen.getByRole('button', { name: /cancel/i })) })
    await held()
    await act(async () => { fail() })
    await released()
  })

  it.each([
    ['newsletter', readyNewsletter, act_.duplicateEdition, { ok: true, editionId: 'copia' }],
    ['blog', readyPost, act_.duplicatePost, { ok: true, newPostId: 'copia' }],
  ] as const)('%s: duplicar segura e, dando certo, vai só à cópia', async (_kind, ready, duplicate, result) => {
    const pending = deferred<unknown>()
    duplicate.mockReturnValue(pending.promise)
    await ready('h8')
    act(() => { fireEvent.click(moreMenu()) })
    await click(/duplicate|duplicar/i)
    await held()
    await act(async () => { pending.resolve(result) })
    await tick(5000)
    expect(router.push).toHaveBeenCalledTimes(1)
    expect(router.replace).not.toHaveBeenCalled()
  })
})

const dek = () => screen.getByTestId('doc-dek')
function caretAt(el: Element) {
  const range = window.getSelection()!.getRangeAt(0)
  expect(el.contains(range.startContainer)).toBe(true)
  return range.startOffset
}

describe('item novo: o foco volta ao campo certo', () => {
  it('resumo do blog, que na tela do post é contenteditable', async () => {
    const view = await readyPost('f1')
    change(screen.getByLabelText('Post excerpt'), 'abcdef')
    await tick(3100)
    await leaveFields()
    const before = screen.getByLabelText('Post excerpt') as HTMLTextAreaElement
    act(() => { before.focus() })
    before.setSelectionRange(3, 3)
    view.rerender(postEdit('f1'))
    await tick(100)
    expect(document.activeElement).toBe(dek())
    expect(caretAt(dek())).toBe(3)
  })

  it('de um contenteditable guarda a posição do cursor', () => {
    const box = document.body.appendChild(document.createElement('div'))
    box.setAttribute('data-handoff-field', 'excerpt')
    box.setAttribute('contenteditable', 'true')
    box.tabIndex = 0
    box.textContent = 'abcdef'
    box.focus()
    window.getSelection()!.setBaseAndExtent(box.firstChild!, 2, box.firstChild!, 4)
    expect(captureFocus()).toEqual({ field: 'excerpt', start: 2, end: 4 })
    box.remove()
  })

  it('notas da newsletter, recolhidas na tela nova: abre e foca', async () => {
    const view = await readyNewsletter('f2')
    await leaveFields()
    const notes = () => screen.getByPlaceholderText(/internal notes/i) as HTMLTextAreaElement
    notes().closest('details')!.open = true
    act(() => { notes().focus() })
    view.rerender(newsletter(staleEdition('f2')))
    await tick(100)
    expect(notes().closest('details')!.open).toBe(true)
    expect(document.activeElement).toBe(notes())
  })
})

describe('item novo: troca logo depois de a pessoa voltar ao campo', () => {
  const lastPost = () => blog.savePost.mock.calls.at(-1)![2] as { title: string; excerpt: string | null; content_html: string | null }

  it.each([
    ['título', () => screen.getByLabelText('Post title'), () => screen.getByTestId('doc-title'), () => lastPost().title],
    ['resumo', () => screen.getByLabelText('Post excerpt'), () => null, () => lastPost().excerpt],
    ['corpo', () => body(), () => body(), () => lastPost().content_html?.replace(/<\/?p>/g, '')],
  ] as const)('%s', async (_name, before, after, saved) => {
    const view = await readyPost('s1')
    await leaveFields()
    expect(router.replace).toHaveBeenCalledTimes(1)
    act(() => { (before() as HTMLElement).focus() })
    change(before(), 'Texto digitado')
    view.rerender(postEdit('s1'))
    await tick(100)
    const field = after()
    expect(document.activeElement).toBe(field ?? dek())
    expect(field ? (field as HTMLTextAreaElement).value : dek().textContent).toBe('Texto digitado')
    await tick(3100)
    expect(saved()).toBe('Texto digitado')
  })

  it('nota', async () => {
    const view = await readyNewsletter('s2')
    await leaveFields()
    const notes = () => screen.getByPlaceholderText(/internal notes/i) as HTMLTextAreaElement
    act(() => { notes().focus() })
    change(notes(), 'Nota digitada')
    view.rerender(newsletter(staleEdition('s2')))
    await tick(3100)
    expect(notes().value).toBe('Nota digitada')
    expect((nl.saveEdition.mock.calls.at(-1)![1] as { notes?: string }).notes).toBe('Nota digitada')
  })

  it('imagem: o envio termina com a pessoa de volta ao corpo, depois a troca', async () => {
    const pending = deferred<unknown>()
    act_.uploadNewsletterImage.mockReturnValue(pending.promise)
    const view = await readyNewsletter('s3')
    let done!: Promise<string | null>
    await act(async () => { done = tiptap.upload!(image()) })
    await held()
    act(() => { body().focus() })
    await act(async () => { pending.resolve({ ok: true, url: 'https://x/a.png' }); change(body(), `foto ${await done}`) })
    await tick(3100)
    await leaveFields()
    act(() => { body().focus() })
    change(body(), 'foto https://x/a.png legenda')
    view.rerender(newsletter(staleEdition('s3')))
    await tick(3100)
    expect(body().value).toBe('foto https://x/a.png legenda')
    expect(lastEdition().content_html).toBe('<p>foto https://x/a.png legenda</p>')
  })
})

describe('item novo: reload de outra página não reabre o item', () => {
  it.each([['blog', () => postNew()], ['newsletter', () => newsletter(null)]] as const)('%s', async (kind, screenNew) => {
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      { type: 'reload', name: new URL('/cms/outra', window.location.href).href } as unknown as PerformanceEntry,
    ])
    window.sessionStorage.setItem(`cms:new-item:${kind}`, 'x1')
    render(screenNew())
    await tick(3000)
    expect(router.replace).not.toHaveBeenCalled()
  })
})
