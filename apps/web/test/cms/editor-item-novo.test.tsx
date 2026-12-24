import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { StrictMode } from 'react'
import { render, screen, fireEvent, act } from '@testing-library/react'

// Item novo: o que se digita antes, durante e depois da criação chega ao servidor e continua
// na tela depois do redirecionamento. Editores de verdade; só o TipTap é uma textarea que,
// como ele, lê o conteúdo ao montar.

const nl = vi.hoisted(() => ({ saveEdition: vi.fn(), createEdition: vi.fn() }))
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }))

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), loading: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('next/dynamic', () => ({
  default: () => (props: { content?: unknown; onChange?: (json: object, html: string) => void }) => {
    if (!('content' in props)) return null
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
vi.mock('@/app/cms/(authed)/_shared/media/media-gallery-modal', () => ({ MediaGalleryModal: () => null }))
vi.mock('@/app/cms/(authed)/media/actions', () => ({ trackMediaUsageAction: vi.fn() }))
vi.mock('@/app/cms/(authed)/newsletters/actions', () => ({
  ...nl,
  sendTestEmail: vi.fn(), scheduleEdition: vi.fn(), sendNow: vi.fn(), duplicateEdition: vi.fn(),
  deleteEdition: vi.fn(), cancelEdition: vi.fn(), revertToDraft: vi.fn(), renderEmailPreview: vi.fn(),
  uploadNewsletterImage: vi.fn(), retryEdition: vi.fn(),
}))

import { EditionEditor } from '@/app/cms/(authed)/newsletters/[id]/edit/edition-editor'

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => { resolve = r })
  return { promise, resolve }
}
const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const change = (el: Element, value: string) => fireEvent.change(el, { target: { value } })
const body = () => screen.getByLabelText('Corpo') as HTMLTextAreaElement

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  nl.saveEdition.mockResolvedValue({ ok: true })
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
afterEach(() => { vi.useRealTimers() })

type Edition = NonNullable<Parameters<typeof EditionEditor>[0]['edition']>
// Strict Mode monta duas vezes, como o next dev.
const newsletter = (edition: Edition | null) => (
  <StrictMode>
    <EditionEditor key={edition?.id ?? 'new'} edition={edition} subscriberCount={3} types={[]} nowMs={Date.now()} />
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
    expect(router.replace).toHaveBeenCalledWith('/cms/newsletters/n3/edit')
  })

  it('digitando sem parar, a navegação sai em 10 s e a tela nova grava o que há em memória', async () => {
    nl.createEdition.mockResolvedValue({ ok: true, editionId: 'n4' })
    let finish!: (r: { ok: boolean }) => void
    nl.saveEdition.mockImplementationOnce(() => new Promise((r) => { finish = r }))
    const view = render(newsletter(null))
    change(body(), 'a')
    change(subject(), 'Assunto')
    fireEvent.blur(subject())
    await tick()
    change(body(), 'ab')
    await act(async () => { finish({ ok: true }) })
    for (let i = 0; i < 10; i++) { change(body(), `ab ${i}`); await tick(1100) }
    expect(router.replace).toHaveBeenCalledTimes(1)
    change(body(), 'final')
    view.rerender(newsletter(staleEdition('n4')))
    await tick()
    expect(body().value).toBe('final')
    expect(lastEdition().content_html).toBe('<p>final</p>')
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
