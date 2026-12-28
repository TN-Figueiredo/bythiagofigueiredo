import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { StrictMode } from 'react'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'

// Item novo: o que se digita antes, durante e depois da criação chega ao servidor, e a tela
// continua em /new até a pessoa agir ou sair. Editores de verdade; só o TipTap é uma textarea que,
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
  createFromPipeline: vi.fn(),
}))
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

import { SaveFailedBands } from '@/app/cms/(authed)/_shared/save-failed-bands'
import { resetSaveFailures } from '@/app/cms/(authed)/_shared/save-failed'
import { EditionEditor } from '@/app/cms/(authed)/newsletters/[id]/edit/edition-editor'
import { PostEditionEditor } from '@/app/cms/(authed)/blog/new/post-edition-editor'
import { NewPostWithPipelineSource } from '@/app/cms/(authed)/blog/new/new-post-with-pipeline-source'
import { toast } from 'sonner'
import { getCmsEditorLabels } from '@/app/cms/(authed)/blog/_shared/labels'

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => { resolve = r })
  return { promise, resolve }
}
const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const change = (el: Element, value: string) => fireEvent.change(el, { target: { value } })
const body = () => screen.getByLabelText('Corpo') as HTMLTextAreaElement
/** Sai de qualquer campo e espera bem mais que a antiga folga da troca. */
const leaveFields = async () => {
  act(() => { (document.activeElement as HTMLElement | null)?.blur() })
  await tick(5000)
}
const stayed = () => {
  expect(router.replace).not.toHaveBeenCalled()
  expect(router.push).not.toHaveBeenCalled()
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
  resetSaveFailures()
  window.sessionStorage.clear()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

type Edition = NonNullable<Parameters<typeof EditionEditor>[0]['edition']>
// Strict Mode monta duas vezes, como o next dev.
const newsletter = (edition: Edition | null, key = edition?.id ?? 'new') => (
  <StrictMode>
    <EditionEditor key={key} edition={edition} siteId="s1" subscriberCount={3} types={[]} nowMs={Date.now()} />
  </StrictMode>
)
const subject = () => screen.getByPlaceholderText(/subject|assunto/i) as HTMLInputElement
const lastEdition = () => nl.saveEdition.mock.calls.at(-1)![1] as { subject: string; content_html?: string }

const postNew = (key = 'new') => (
  <StrictMode>
    <PostEditionEditor key={key} locale="pt-BR" tagId={null} defaultLocale="pt-BR" tags={[]} supportedLocales={['pt-BR']} siteId="s1" />
  </StrictMode>
)
const lastPost = () => blog.savePost.mock.calls.at(-1)![2] as { title: string; slug: string; excerpt: string | null; content_html: string }
const title = () => screen.getByLabelText('Post title')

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
  change(title(), 'Título')
  fireEvent.blur(title())
  await tick()
  return view
}
const click = async (name: RegExp | string) => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
}
const moreMenu = () => screen.getByRole('button', { name: /more|actions|mais|op[cç]/i })

// A troca automática /new -> [id] foi removida (L59 H4): os testes que a cobriam viraram
// "não navega". Saíram os de texto, foco e cursor passados de uma tela à outra e os da espera
// pela gravação da tela antiga: sem troca não existe segunda tela para receber nada.
describe('item novo: a tela não troca sozinha', () => {
  it('newsletter: digitar com pausas, foco dentro e fora, não navega e grava no id criado', async () => {
    const creation = deferred<{ ok: true; editionId: string }>()
    nl.createEdition.mockReturnValue(creation.promise)
    render(newsletter(null))
    change(body(), 'antes')
    change(subject(), 'Assunto')
    fireEvent.blur(subject())
    change(body(), 'antes durante')
    await act(async () => { creation.resolve({ ok: true, editionId: 'n1' }) })
    await tick()
    expect(lastEdition().content_html).toBe('<p>antes durante</p>')
    await leaveFields()
    stayed()
    for (let i = 0; i < 5; i++) {
      act(() => { body().focus() })
      change(body(), `texto ${i}`)
      await tick(4000)
      await leaveFields()
    }
    stayed()
    expect(nl.saveEdition.mock.calls.at(-1)![0]).toBe('n1')
    expect(lastEdition().content_html).toBe('<p>texto 4</p>')
    expect(nl.createEdition).toHaveBeenCalledTimes(1)
  })

  it('blog: digitar com pausas, foco dentro e fora, não navega e grava no id criado', async () => {
    const creation = deferred<{ ok: true; postId: string; slug: string }>()
    blog.createPost.mockReturnValue(creation.promise)
    render(postNew())
    change(title(), 'Título')
    change(body(), 'antes')
    fireEvent.blur(title())
    change(body(), 'antes durante')
    await act(async () => { creation.resolve({ ok: true, postId: 'p9', slug: 'titulo-1700000000000' }) })
    await tick()
    expect(lastPost().content_html).toBe('<p>antes durante</p>')
    // O sufixo do servidor fica: o endereço limpo pode ser de outro post.
    expect(lastPost().slug).toBe('titulo-1700000000000')
    await leaveFields()
    stayed()
    for (let i = 0; i < 5; i++) {
      act(() => { body().focus() })
      change(body(), `texto ${i}`)
      await tick(4000)
      await leaveFields()
    }
    stayed()
    expect(blog.savePost.mock.calls.at(-1)![0]).toBe('p9')
    expect(lastPost().content_html).toBe('<p>texto 4</p>')
    expect(blog.createPost).toHaveBeenCalledTimes(1)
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

  it('criado pelo envio de imagem não navega', async () => {
    blog.createPost.mockResolvedValue({ ok: true, postId: 'p12', slug: 'sem-titulo-1' })
    render(postNew())
    await act(async () => { await tiptap.upload!(image()) })
    await tick(11_000)
    expect(blog.createPost).toHaveBeenCalledTimes(1)
    stayed()
  })

  it('blog: mudar o status deixa a tela em /new mostrando o status novo', async () => {
    act_.movePost.mockResolvedValue({ ok: true })
    await readyPost('p13')
    await click(/^draft/i)
    await click(/idea/i)
    await leaveFields()
    expect(screen.getByRole('button', { name: /^idea/i })).toBeTruthy()
    stayed()
  })
})

describe('blog/new: o endereço do rascunho acompanha o título', () => {
  const TS = '-1700000000000'

  it('"Meu", sair do campo, voltar e completar', async () => {
    const creation = deferred<{ ok: true; postId: string; slug: string }>()
    blog.createPost.mockReturnValue(creation.promise)
    render(postNew())
    change(title(), 'Meu')
    fireEvent.blur(title())
    change(title(), 'Meu post')
    await act(async () => { creation.resolve({ ok: true, postId: 'p20', slug: `meu${TS}` }) })
    await tick()
    expect(lastPost().slug).toBe(`meu-post${TS}`)
    change(title(), 'Meu post sobre X')
    await tick(3100)
    expect(lastPost().slug).toBe(`meu-post-sobre-x${TS}`)
  })

  it('endereço editado à mão na criação não muda', async () => {
    const creation = deferred<{ ok: true; postId: string; slug: string }>()
    blog.createPost.mockReturnValue(creation.promise)
    render(postNew())
    change(title(), 'Meu')
    fireEvent.blur(title())
    change(screen.getByLabelText('Post slug'), 'meu-endereco')
    await act(async () => { creation.resolve({ ok: true, postId: 'p21', slug: `meu${TS}` }) })
    await tick()
    change(title(), 'Meu post')
    await tick(3100)
    expect(lastPost().slug).toBe('meu-endereco')
  })

  it('criado pelo envio de imagem com título preenchido: segue o título', async () => {
    blog.createPost.mockResolvedValue({ ok: true, postId: 'p22', slug: `foto${TS}` })
    render(postNew())
    change(title(), 'Foto')
    await act(async () => { await tiptap.upload!(image()) })
    await tick()
    change(title(), 'Foto nova')
    await tick(3100)
    expect(lastPost().slug).toBe(`foto-nova${TS}`)
  })
})

/** O clique do "Hub" que chega ao documento sem preventDefault: é o que o navegador seguiria. */
const hubFollowed = vi.fn()
function followHub(e: Event) {
  const link = (e.target as Element).closest('a')
  if (!link || link.textContent?.trim() !== 'Hub') return
  if (!e.defaultPrevented) hubFollowed()
  e.preventDefault()
}

describe('item novo: navegação pedida pela pessoa grava antes', () => {
  beforeEach(() => document.addEventListener('click', followHub))
  afterEach(() => document.removeEventListener('click', followHub))

  const hub = async () => { await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Hub' })) }) }
  const duplicate = async () => { act(() => { fireEvent.click(moreMenu()) }); await click(/duplicate|duplicar/i) }
  const remove = async () => {
    act(() => { fireEvent.click(moreMenu()) })
    await click(/delete|excluir/i)
    const confirm = screen.getByRole('dialog')
    await act(async () => { fireEvent.click([...confirm.querySelectorAll('button')].at(-1)!) })
  }
  const screens = {
    blog: {
      ready: () => readyPost('g1'),
      save: blog.savePost,
      sent: () => lastPost().content_html,
      actions: {
        Hub: { run: hub, done: hubFollowed },
        duplicar: { run: duplicate, done: act_.duplicatePost },
        excluir: { run: remove, done: act_.deleteHubPost },
      },
    },
    newsletter: {
      ready: () => readyNewsletter('g2'),
      save: nl.saveEdition,
      sent: () => lastEdition().content_html,
      actions: {
        Hub: { run: hub, done: hubFollowed },
        duplicar: { run: duplicate, done: act_.duplicateEdition },
      },
    },
  }
  const cases = Object.entries(screens).flatMap(([kind, screen_]) =>
    Object.keys(screen_.actions).map((action) => [kind as keyof typeof screens, action] as const))

  beforeEach(() => {
    act_.duplicatePost.mockResolvedValue({ ok: true, newPostId: 'copia' })
    act_.duplicateEdition.mockResolvedValue({ ok: true, editionId: 'copia' })
    act_.deleteHubPost.mockResolvedValue({ ok: true })
  })

  const actionOf = (kind: keyof typeof screens, name: string) =>
    (screens[kind].actions as Record<string, { run: () => Promise<void>; done: ReturnType<typeof vi.fn> }>)[name]!

  it.each(cases)('%s, %s: o texto pendente vai ao servidor antes', async (kind, name) => {
    const { ready, save, sent } = screens[kind]
    const { run, done } = actionOf(kind, name)
    await ready()
    change(body(), 'pendente')
    save.mockClear()
    await run()
    await tick()
    expect(sent()).toBe('<p>pendente</p>')
    expect(done).toHaveBeenCalledTimes(1)
    expect(save.mock.invocationCallOrder[0]!).toBeLessThan(done.mock.invocationCallOrder[0]!)
  })

  it.each(cases)('%s, %s: gravação falhou, avisa e fica', async (kind, name) => {
    const { ready, save } = screens[kind]
    const { run, done } = actionOf(kind, name)
    await ready()
    change(body(), 'pendente')
    save.mockResolvedValue({ ok: false, error: 'db' })
    await run()
    await tick()
    expect(done).not.toHaveBeenCalled()
    // O link "Hub" é barrado pela NavigationGuard (diálogo); as ações por código avisam por toast.
    if (name === 'Hub') expect(screen.getByRole('dialog', { name: 'Alterações não salvas' })).toBeTruthy()
    else expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/still on this page/))
    stayed()
  })
})

describe('item novo: a criação que lança não trava', () => {
  it('blog: avisa, e a próxima saída do título cria de novo, uma vez só', async () => {
    blog.createPost.mockRejectedValueOnce(new Error('rede'))
    blog.createPost.mockResolvedValue({ ok: true, postId: 'p60', slug: 'titulo-1700000000000' })
    render(postNew())
    change(title(), 'Título')
    fireEvent.blur(title())
    await tick()
    expect(screen.getByRole('alert').textContent).toBe('Não salvou. Não feche a página.')
    fireEvent.blur(title())
    await tick()
    fireEvent.blur(title())
    await tick()
    expect(blog.createPost).toHaveBeenCalledTimes(2)
    change(body(), 'depois')
    await tick(5000)
    expect(blog.savePost.mock.calls.at(-1)![0]).toBe('p60')
    expect(screen.queryByText('Não salvou. Não feche a página.')).toBeNull()
  })

  it.each([
    ['blog', postNew, () => title(), blog.createPost, { ok: true, postId: 'p61', slug: 's' }],
    ['newsletter', () => newsletter(null), () => subject(), nl.createEdition, { ok: true, editionId: 'n61' }],
  ] as const)('%s: "Tentar de novo" cria e a faixa sai', async (_n, view, field, create, answer) => {
    create.mockRejectedValueOnce(new Error('rede'))
    create.mockResolvedValue(answer)
    render(view())
    change(field(), 'Título')
    fireEvent.blur(field())
    await tick()
    await click('Tentar de novo')
    await tick()
    expect(create).toHaveBeenCalledTimes(2)
    expect(screen.queryByText('Não salvou. Não feche a página.')).toBeNull()
  })

  it('newsletter: avisa, e a próxima saída do assunto cria de novo, uma vez só', async () => {
    nl.createEdition.mockRejectedValueOnce(new Error('rede'))
    nl.createEdition.mockResolvedValue({ ok: true, editionId: 'n60' })
    render(newsletter(null))
    change(subject(), 'Assunto')
    fireEvent.blur(subject())
    await tick()
    expect(screen.getByRole('alert').textContent).toBe('Não salvou. Não feche a página.')
    fireEvent.blur(subject())
    await tick()
    fireEvent.blur(subject())
    await tick()
    expect(nl.createEdition).toHaveBeenCalledTimes(2)
    change(body(), 'depois')
    await tick(5000)
    expect(nl.saveEdition.mock.calls.at(-1)![0]).toBe('n60')
  })
})

describe('item novo: sair com texto e sem id avisa', () => {
  const screens = [
    ['blog', postNew, () => title(), blog.createPost, '/cms/blog'],
    ['newsletter', () => newsletter(null), () => subject(), nl.createEdition, '/cms/newsletters'],
  ] as const
  let link: HTMLAnchorElement | undefined
  afterEach(() => link?.remove())
  const unload = () => {
    const e = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(e)
    return e.defaultPrevented
  }
  /** `false` = o clique foi barrado. */
  const clickLink = (href: string) => {
    link?.remove()
    // O clique liberado navega de verdade no DOM de teste: volta para /new.
    window.history.replaceState(null, '', '/new')
    link = document.body.appendChild(Object.assign(document.createElement('a'), { href }))
    return fireEvent.click(link)
  }

  it.each(screens)('%s: saída confirmada tira a faixa, e a criação em voo não põe outra', async (_kind, screenNew, field, create, hub) => {
    create.mockRejectedValueOnce(new Error('rede'))
    let fail!: (e: Error) => void
    create.mockReturnValue(new Promise((_r, reject) => { fail = reject }))
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(screenNew())
    change(field(), 'Texto')
    fireEvent.blur(field())
    await tick()
    expect(screen.getByRole('alert')).toBeTruthy()
    await act(async () => { clickLink(hub) })
    expect(screen.queryByText('Não salvou. Não feche a página.')).toBeNull()
    expect(create).toHaveBeenCalledTimes(1)
    fireEvent.blur(field())
    await act(async () => { clickLink(hub) })
    await act(async () => { fail(new Error('rede')) })
    expect(screen.queryByText('Não salvou. Não feche a página.')).toBeNull()
  })

  it.each(screens)('%s: título ou assunto, criação falhada', async (_kind, screenNew, field, create, hub) => {
    create.mockRejectedValue(new Error('rede'))
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(screenNew())
    expect(unload()).toBe(false)
    expect(clickLink(hub)).toBe(true)
    change(field(), 'Texto')
    fireEvent.blur(field())
    await tick()
    expect(unload()).toBe(true)
    expect(clickLink(hub)).toBe(false)
    expect(confirm).toHaveBeenCalledTimes(1)
    await act(async () => { fireEvent.keyDown(document, { key: 'Escape' }) })
    expect(router.push).not.toHaveBeenCalled()
    confirm.mockReturnValue(true)
    expect(clickLink(hub)).toBe(true)
    await act(async () => { fireEvent.keyDown(document, { key: 'Escape' }) })
    expect(router.push).toHaveBeenCalledWith(hub)
  })

  it.each(screens)('%s: só o corpo, e o link de voltar', async (_kind, screenNew) => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(screenNew())
    change(body(), 'só o corpo')
    expect(unload()).toBe(true)
    await act(async () => { fireEvent.click(document.querySelector('a[href^="/cms/"]')!) })
    expect(confirm).toHaveBeenCalled()
    expect(hubFollowed).not.toHaveBeenCalled()
  })

  it.each(screens)('%s: link dentro do texto do editor não pergunta', async (_kind, screenNew) => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(screenNew())
    change(body(), 'só o corpo')
    link?.remove()
    const editor = document.body.appendChild(document.createElement('div'))
    editor.setAttribute('contenteditable', 'true')
    editor.innerHTML = '<a href="/x"><strong>x</strong></a>'
    // O jsdom não navega: o link fica só no editor, como no TipTap com openOnClick:false.
    expect(fireEvent.click(editor.querySelector('strong')!)).toBe(true)
    editor.remove()
    expect(confirm).not.toHaveBeenCalled()
    window.history.replaceState(null, '', '/')
  })

  const fillSeo = (placeholder: string) => async () => {
    await click('Customize')
    change(screen.getByPlaceholderText(placeholder), 'só este campo')
  }
  it.each([
    ['blog: meta título', postNew, fillSeo('Leave empty to use post title')],
    ['blog: meta descrição', postNew, fillSeo('Leave empty to use excerpt')],
    ['blog: notas', postNew, async () => {
      const list = screen.getByText(getCmsEditorLabels().notes).parentElement!
      const add = list.querySelector('button')!
      await act(async () => { fireEvent.click(add) })
      // Item em branco ainda não é texto.
      expect(unload()).toBe(false)
      change(list.querySelector('input')!, 'só este campo')
    }],
    ['newsletter: notas', () => newsletter(null), async () => {
      change(screen.getByPlaceholderText('Internal notes (not included in email)'), 'só este campo')
    }],
  ] as const)('%s preenchido sozinho avisa', async (_name, screenNew, fill) => {
    render(screenNew())
    expect(unload()).toBe(false)
    await fill()
    expect(unload()).toBe(true)
  })

  it.each(screens)('%s: depois de criado, não pergunta', async (kind) => {
    const confirm = vi.spyOn(window, 'confirm')
    await (kind === 'blog' ? readyPost('p61') : readyNewsletter('n61'))
    await tick(5000)
    expect(unload()).toBe(false)
    clickLink('/cms/outra')
    expect(confirm).not.toHaveBeenCalled()
  })
})

describe('blog/new: seletor do pipeline', () => {
  const source = () => (
    <NewPostWithPipelineSource locale="pt-BR" defaultLocale="pt-BR" tags={[]} supportedLocales={['pt-BR']} siteId="s1" />
  )
  const createFromPipeline = async () => {
    await click(/Do Pipeline/)
    await click('Escolher item')
    await click(/Criar post a partir de/)
  }

  it('some depois de o post existir', async () => {
    blog.createPost.mockResolvedValue({ ok: true, postId: 'p70', slug: 'titulo-1700000000000' })
    render(source())
    change(title(), 'Título')
    expect(screen.queryByRole('button', { name: /Do Pipeline/ })).not.toBeNull()
    fireEvent.blur(title())
    await tick()
    expect(screen.queryByRole('button', { name: /Do Pipeline/ })).toBeNull()
    expect((title() as HTMLTextAreaElement).value).toBe('Título')
  })

  it('com texto e sem id, pergunta antes de criar outro post', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    act_.createFromPipeline.mockResolvedValue({ ok: true, postId: 'p71' })
    render(source())
    change(body(), 'digitado')
    await createFromPipeline()
    expect(confirm).toHaveBeenCalled()
    expect(act_.createFromPipeline).not.toHaveBeenCalled()
    confirm.mockReturnValue(true)
    await click(/Criar post a partir de/)
    expect(router.push).toHaveBeenCalledWith('/cms/blog/p71/edit')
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

describe('item novo: tentar de novo depois de a tela fechar', () => {
  const MSG = 'Não salvou. Não feche a página.'
  const refusals = [
    ['ok:false', () => Promise.resolve({ ok: false, error: 'db' })],
    ['exceção', () => Promise.reject(new Error('rede'))],
  ] as const
  const screens = [
    ['blog', postNew, () => title(), blog.createPost, blog.savePost, { ok: true, postId: 'p80', slug: 'sem-titulo-1700000000000' }, 'editor-draft-p80'],
    ['newsletter', () => newsletter(null), () => subject(), nl.createEdition, nl.saveEdition, { ok: true, editionId: 'n80' }, 'editor-draft-n80'],
  ] as const

  /** Criação recusada, corpo escrito, título apagado ou não, tela fechada. */
  async function failAndLeave(view: () => React.ReactElement, field: () => Element, keepTitle: boolean) {
    const screenView = render(view())
    change(field(), 'Título')
    fireEvent.blur(field())
    await tick()
    change(body(), 'não pode sumir')
    if (!keepTitle) change(field(), '')
    screenView.unmount()
    render(<SaveFailedBands layout />)
  }

  describe.each(screens)('%s', (_n, view, field, create, save, answer, draftKey) => {
    it('dois rascunhos recusados: cada um tem a sua faixa', async () => {
      create.mockRejectedValue(new Error('rede'))
      await failAndLeave(view, field, true)
      cleanup()
      await failAndLeave(view, field, true)
      expect(screen.getAllByText(MSG)).toHaveLength(2)
    })

    it.each(refusals)('gravação %s: a faixa fica, com cópia local, até gravar', async (_r, refuse) => {
      create.mockRejectedValueOnce(new Error('rede'))
      create.mockResolvedValue(answer)
      save.mockImplementationOnce(refuse)
      await failAndLeave(view, field, true)
      await click('Tentar de novo')
      await tick()
      expect(save).toHaveBeenCalledTimes(1)
      expect(screen.getAllByText(MSG)).toHaveLength(1)
      expect(localStorage.getItem(draftKey)).toContain('não pode sumir')
      await click('Tentar de novo')
      await tick()
      expect(create).toHaveBeenCalledTimes(2)
      expect(save).toHaveBeenCalledTimes(2)
      expect(screen.queryByText(MSG)).toBeNull()
    })

    it('gravação recusada e item reaberto: a faixa antiga só oferece copiar, em texto simples', async () => {
      create.mockRejectedValueOnce(new Error('rede'))
      create.mockResolvedValue(answer)
      save.mockImplementation(() => Promise.resolve({ ok: false, error: 'db' }))
      await failAndLeave(view, field, true)
      await click('Tentar de novo')
      await tick()
      cleanup()
      render(_n === 'blog'
        ? <PostEditionEditor locale="pt-BR" tagId={null} defaultLocale="pt-BR" tags={[]} supportedLocales={['pt-BR']} siteId="s1" existingPostId="p80" initialStatus="draft" initialTitle="Título" />
        : newsletter({ id: 'n80', subject: 'Título', preheader: null, content_json: null, content_html: null, status: 'draft', notes: null, newsletter_type_id: null, newsletter_types: null, segment: 'all', web_archive_enabled: true }))
      render(<SaveFailedBands layout />)
      await tick()
      expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull()
      const writeText = vi.fn().mockResolvedValue(undefined)
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
      await click('Copiar texto')
      expect(writeText.mock.calls[0]![0]).toContain('não pode sumir')
      expect(writeText.mock.calls[0]![0]).not.toContain('<p>')
    })

    it.runIf(_n === 'newsletter')('sem assunto: tentar de novo vira "Copiar texto"', async () => {
      // Como o servidor: sem assunto ele recusa a criação.
      create.mockImplementation((d: { subject: string }) => d.subject.trim()
        ? Promise.reject(new Error('rede')) : Promise.resolve({ ok: false, error: 'subject_required' }))
      await failAndLeave(view, field, false)
      expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull()
      expect(screen.getByRole('button', { name: 'Copiar texto' })).toBeTruthy()
    })

    it.runIf(_n === 'blog')('sem título o corpo vai ao servidor', async () => {
      create.mockRejectedValueOnce(new Error('rede'))
      create.mockResolvedValue(answer)
      await failAndLeave(view, field, false)
      await click('Tentar de novo')
      await tick()
      expect(save).toHaveBeenCalledTimes(1)
      expect(JSON.stringify(save.mock.calls[0])).toContain('não pode sumir')
      if (save === blog.savePost) {
        expect(lastPost().title).toBe('Sem título')
        expect(lastPost().slug).toBe('sem-titulo-1700000000000')
      }
      expect(screen.queryByText(MSG)).toBeNull()
    })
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

describe('item novo: reload de outra página não reabre o item', () => {
  it.each([['blog', () => postNew()], ['newsletter', () => newsletter(null)]] as const)('%s: mesmo caminho, só o query mudou', async (kind, screenNew) => {
    window.history.replaceState(null, '', '/cms/x/new?type=2')
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      { type: 'reload', name: new URL('/cms/x/new', window.location.href).href } as unknown as PerformanceEntry,
    ])
    window.sessionStorage.setItem(`cms:new-item:${kind}`, 'x1')
    render(screenNew())
    await tick(3000)
    expect(router.replace).not.toHaveBeenCalled()
    window.history.replaceState(null, '', '/')
  })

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

describe('blog/new: criação falhada tenta de novo ao continuar escrevendo', () => {
  const created = { ok: true as const, postId: 'p80', slug: 'titulo-1700000000000' }
  async function failedPost() {
    blog.createPost.mockResolvedValueOnce({ ok: false, error: 'db' })
    const view = render(postNew())
    change(title(), 'Título')
    fireEvent.blur(title())
    await tick()
    expect(blog.createPost).toHaveBeenCalledTimes(1)
    return view
  }

  it('digitar no corpo cria depois da pausa, que reinicia a cada tecla, e grava o corpo', async () => {
    await failedPost()
    blog.createPost.mockResolvedValue(created)
    change(body(), 'co')
    await tick(2000)
    change(body(), 'corpo')
    await tick(2000)
    expect(blog.createPost).toHaveBeenCalledTimes(1)
    await tick(1000)
    expect(blog.createPost).toHaveBeenCalledTimes(2)
    expect(blog.savePost.mock.calls.at(-1)![0]).toBe('p80')
    expect(lastPost().content_html).toBe('<p>corpo</p>')
  })

  it.each([
    ['resumo', async () => change(screen.getByLabelText('Post excerpt'), 'campo')],
    ['meta descrição', async () => {
      await click('Customize')
      change(screen.getByPlaceholderText('Leave empty to use excerpt'), 'campo')
    }],
    ['notas', async () => {
      const list = screen.getByText(getCmsEditorLabels().notes).parentElement!
      await act(async () => { fireEvent.click(list.querySelector('button')!) })
      change(list.querySelector('input')!, 'campo')
    }],
  ] as const)('mudar só %s também tenta de novo e grava', async (_name, fill) => {
    await failedPost()
    blog.createPost.mockResolvedValue(created)
    await fill()
    await tick(3000)
    expect(blog.createPost).toHaveBeenCalledTimes(2)
    expect(JSON.stringify(blog.savePost.mock.calls.at(-1)![2])).toContain('campo')
  })

  it('parado depois da falha: não chama de novo', async () => {
    await failedPost()
    await tick(60_000)
    expect(blog.createPost).toHaveBeenCalledTimes(1)
  })

  it('falha dupla: um aviso só, e sem mudança não há terceira', async () => {
    await failedPost()
    blog.createPost.mockResolvedValue({ ok: false, error: 'db' })
    change(body(), 'corpo')
    await tick(60_000)
    expect(blog.createPost).toHaveBeenCalledTimes(2)
    expect(screen.getAllByText('Não salvou. Não feche a página.')).toHaveLength(1)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('criação em voo e digitar: uma só, e o digitado é gravado', async () => {
    await failedPost()
    const creation = deferred<typeof created>()
    blog.createPost.mockReturnValue(creation.promise)
    change(body(), 'antes')
    await tick(3000)
    expect(blog.createPost).toHaveBeenCalledTimes(2)
    change(body(), 'durante')
    change(screen.getByLabelText('Post excerpt'), 'resumo durante')
    await click('Customize')
    change(screen.getByPlaceholderText('Leave empty to use excerpt'), 'seo durante')
    await tick(10_000)
    expect(blog.createPost).toHaveBeenCalledTimes(2)
    await act(async () => { creation.resolve(created) })
    await tick()
    expect(lastPost()).toMatchObject({ content_html: '<p>durante</p>', excerpt: 'resumo durante', meta_description: 'seo durante' })
  })

  it('criar pela saída do título cancela a pausa pendente', async () => {
    await failedPost()
    blog.createPost.mockResolvedValue({ ok: false, error: 'db' })
    change(body(), 'corpo')
    fireEvent.blur(title())
    await tick(60_000)
    expect(blog.createPost).toHaveBeenCalledTimes(2)
  })

  it('título apagado: a pausa não cria', async () => {
    await failedPost()
    change(title(), '')
    change(body(), 'corpo')
    await tick(60_000)
    expect(blog.createPost).toHaveBeenCalledTimes(1)
  })

  it('desmontar cancela', async () => {
    const view = await failedPost()
    change(body(), 'corpo')
    view.unmount()
    await tick(60_000)
    expect(blog.createPost).toHaveBeenCalledTimes(1)
  })
})
