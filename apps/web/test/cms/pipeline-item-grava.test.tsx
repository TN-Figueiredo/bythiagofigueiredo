// @vitest-environment jsdom
/** O item do Pipeline grava ou avisa: exceção, versão velha, gravações em fila e saída com texto pendente. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, cleanup, fireEvent, renderHook } from '@testing-library/react'
import { toast } from 'sonner'
import { PipelineItemDetail } from '@/app/cms/(authed)/pipeline/_components/pipeline-item-detail'
import { PipelineBodyEditor } from '@/app/cms/(authed)/pipeline/_components/pipeline-body-editor'
import { useItemWriter } from '@/app/cms/(authed)/pipeline/_components/use-item-writer'
import { saveFailed, useSaveFailures, resetSaveFailures } from '@/app/cms/(authed)/_shared/save-failed'
import { useSection } from '@/app/cms/(authed)/pipeline/_components/detail/use-section'

const h = vi.hoisted(() => ({ update: vi.fn(), get: vi.fn(), checklist: vi.fn(), advance: vi.fn(), retreat: vi.fn(), archive: vi.fn(), restore: vi.fn(), push: vi.fn() }))

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }) }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push, refresh: vi.fn() }),
  usePathname: () => '/cms/pipeline/items/a',
}))
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}))
vi.mock('@/app/cms/(authed)/pipeline/actions', () => ({
  updatePipelineItem: h.update,
  getPipelineItem: h.get,
  toggleChecklist: h.checklist,
  advancePipelineItem: h.advance,
  retreatPipelineItem: h.retreat,
  archivePipelineItem: h.archive,
  restorePipelineItem: h.restore,
  searchBlogPostsAction: vi.fn(),
}))

const base = {
  id: 'a', code: 'G14', title_pt: 'Titulo', title_en: null, format: 'video', stage: 'idea', language: 'pt-br',
  priority: 0, hook: 'gancho', synopsis: 'resumo', body_content: 'corpo', tags: [],
  production_checklist: [{ label: 'Task A', done: false, toggled_at: null }],
  format_metadata: {}, version: 1, is_archived: false, updated_at: '2026-05-01T00:00:00Z', validation_score: 0,
  sections: null, category: null, cover_image_url: null, blog_post_id: null, social_config: null,
  social_post_id: null, site_id: 's1',
}
const CONFLICT = { ok: false, error: 'Version conflict or item not found' }
const saved = (version: number, patch: Record<string, unknown> = {}) => ({ ok: true, data: { ...base, ...patch, version } })

const detail = () => render(<PipelineItemDetail nowMs={0} item={base} history={[]} dependencies={[]} />)
const body = () => render(<PipelineBodyEditor itemId="a" version={1} initialContent="corpo" format="video" code="V-1" />)
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })
// Texto não salvo fica na loja da faixa (sai quando salva); as ações do item seguem em toast.
const unsaved = () => renderHook(() => useSaveFailures()).result.current
const unsavedIds = () => unsaved().map((f) => f.id)
const errorIds = () => [...unsavedIds(), ...vi.mocked(toast.error).mock.calls.map((c) => (c[1] as { id?: string } | undefined)?.id)]
const messages = () => [
  ...vi.mocked(toast.error).mock.calls.map((c) => String(c[0])),
  ...unsaved().map((f) => (f.movedText === undefined ? 'Não salvou' : 'mudou em outro lugar')),
]

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  vi.useFakeTimers()
  vi.clearAllMocks()
  h.update.mockReset()
  h.get.mockReset()
  h.checklist.mockReset()
  h.advance.mockReset()
  h.retreat.mockReset()
  h.archive.mockReset()
  h.restore.mockReset()
})
afterEach(async () => {
  cleanup()
  await act(() => vi.runOnlyPendingTimersAsync())
  act(() => resetSaveFailures())
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('1. exceção ao gravar avisa e a próxima funciona', () => {
  it('campo do item', async () => {
    h.update.mockRejectedValueOnce(new Error('net')).mockResolvedValue(saved(2, { hook: 'ab' }))
    detail()
    type('Hook do conteudo', 'a')
    await wait(600)
    expect(errorIds()).toContain('save-failed:item:a:hook')
    type('Hook do conteudo', 'ab')
    await wait(600)
    expect(h.update).toHaveBeenLastCalledWith('a', 1, { hook: 'ab' })
    expect(unsavedIds()).toEqual([])
  })

  it('idioma e checklist', async () => {
    h.update.mockRejectedValue(new Error('net'))
    h.checklist.mockRejectedValue(new Error('net'))
    detail()
    fireEvent.change(screen.getByLabelText('Idioma do conteudo'), { target: { value: 'both' } })
    await wait(100)
    expect(errorIds()).toContain('save-failed:item:a:language')
    fireEvent.click(screen.getByRole('checkbox'))
    await wait(100)
    expect(errorIds()).toContain('save-failed:item:a:production_checklist:0')
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false)
  })

  it('corpo', async () => {
    h.update.mockRejectedValueOnce(new Error('net')).mockResolvedValue(saved(2, { body_content: 'xy' }))
    body()
    type('Body content editor', 'x')
    await wait(2100)
    expect(errorIds()).toContain('save-failed:body:a')
    type('Body content editor', 'xy')
    await wait(2100)
    expect(unsavedIds()).toEqual([])
  })

  it('seção', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('net')))
    const { result } = renderHook(() => useSection({ itemId: 'a', sectionKey: 'ideia_pt', initialData: null, itemVersion: 1 }))
    act(() => { result.current.setContent({ t: 'x' }) })
    await act(async () => { await result.current.save() })
    expect(errorIds()).toContain('save-failed:section:a:ideia_pt')
    expect(result.current.isDirty).toBe(true)
  })
})

describe('2. conflito de versão', () => {
  it('campo intacto lá fora: grava uma vez com a versão nova e traz os outros campos', async () => {
    h.update.mockResolvedValueOnce(CONFLICT).mockResolvedValueOnce(saved(6, { hook: 'novo', synopsis: 'de fora' }))
    h.get.mockResolvedValue(saved(5, { synopsis: 'de fora' }))
    detail()
    type('Hook do conteudo', 'novo')
    await wait(600)
    expect(h.update.mock.calls).toEqual([['a', 1, { hook: 'novo' }], ['a', 5, { hook: 'novo' }]])
    expect(field('Sinopse').value).toBe('de fora')
    expect(messages()).toEqual([])
  })

  it('campo mudou lá fora: não sobrescreve, avisa e o texto fica; digitar mais também não', async () => {
    h.update.mockResolvedValueOnce(CONFLICT)
    h.get.mockResolvedValue(saved(5, { hook: 'de fora' }))
    detail()
    type('Hook do conteudo', 'meu')
    await wait(600)
    type('Hook do conteudo', 'meu texto')
    await wait(600)
    expect(h.update).toHaveBeenCalledTimes(1)
    expect(field('Hook do conteudo').value).toBe('meu texto')
    expect(messages().every((m) => m.includes('mudou em outro lugar'))).toBe(true)
    expect(errorIds()).toContain('save-failed:item:a:hook')
  })

  it('o dado novo não apaga o que está sendo digitado em outro campo, nem deixa sobrescrever', async () => {
    h.update.mockResolvedValueOnce(CONFLICT).mockResolvedValueOnce(saved(6, { hook: 'novo', synopsis: 'de fora' }))
    h.get.mockResolvedValue(saved(5, { synopsis: 'de fora' }))
    detail()
    type('Hook do conteudo', 'novo')
    await wait(300)
    type('Sinopse', 'minha')
    await wait(900)
    expect(field('Sinopse').value).toBe('minha')
    expect(h.update).toHaveBeenCalledTimes(2)
    expect(errorIds()).toContain('save-failed:item:a:synopsis')
  })

  it('corpo intacto lá fora grava; corpo mudado não', async () => {
    h.update.mockResolvedValueOnce(CONFLICT).mockResolvedValueOnce(saved(6, { body_content: 'meu' }))
    h.get.mockResolvedValue(saved(5))
    body()
    type('Body content editor', 'meu')
    await wait(2100)
    expect(h.update).toHaveBeenLastCalledWith('a', 5, { body_content: 'meu' })
    h.update.mockReset()
    h.update.mockResolvedValue(CONFLICT)
    h.get.mockResolvedValue(saved(9, { body_content: 'de fora' }))
    type('Body content editor', 'meu 2')
    await wait(2100)
    expect(h.update).toHaveBeenCalledTimes(1)
    expect(field('Body content editor').value).toBe('meu 2')
    expect(messages().at(-1)).toContain('mudou em outro lugar')
  })

  it('seção: 412 grava uma vez com a versão atual', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 412, json: async () => ({ error: { current: 7 } }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: { rev: 1, source: 'user', edited: true, cowork_rev: null, updated_at: 't' }, meta: { item_version: 8 } }) })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useSection({ itemId: 'a', sectionKey: 'ideia_pt', initialData: null, itemVersion: 1 }))
    act(() => { result.current.setContent({ t: 'x' }) })
    await act(async () => { await result.current.save() })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect((fetchMock.mock.calls[1]![1] as { headers: Record<string, string> }).headers['X-Expected-Version']).toBe('7')
    expect(result.current.isDirty).toBe(false)
  })

  it('avançar com versão velha busca o item e tenta uma vez', async () => {
    h.advance.mockResolvedValueOnce({ ok: false, error: 'Version conflict' }).mockResolvedValueOnce({ ok: true })
    h.get.mockResolvedValue(saved(5))
    detail()
    fireEvent.click(screen.getByRole('button', { name: /Avan/i }))
    await wait(100)
    expect(h.advance.mock.calls).toEqual([['a', 1], ['a', 5]])
  })
})

describe('3. campos em sequência rápida', () => {
  it('a segunda gravação espera a primeira e usa a versão nova', async () => {
    let finish!: (v: unknown) => void
    h.update
      .mockImplementationOnce(() => new Promise((r) => { finish = r }))
      .mockResolvedValueOnce(saved(3, { hook: 'h', synopsis: 's' }))
    detail()
    type('Hook do conteudo', 'h')
    await wait(550)
    type('Sinopse', 's')
    await wait(600)
    expect(h.update).toHaveBeenCalledTimes(1)
    await act(async () => { finish(saved(2, { hook: 'h' })) })
    await wait(10)
    expect(h.update).toHaveBeenLastCalledWith('a', 2, { synopsis: 's' })
    expect(field('Sinopse').value).toBe('s')
  })
})

describe('4. sair com campo pendente', () => {
  const link = () => screen.getByRole('link', { name: 'Up Next' })

  it('o clique num link grava antes de sair', async () => {
    h.update.mockResolvedValue(saved(2, { hook: 'h' }))
    detail()
    type('Hook do conteudo', 'h')
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    await act(async () => { link().dispatchEvent(click) })
    expect(click.defaultPrevented).toBe(true)
    expect(h.update).toHaveBeenCalledWith('a', 1, { hook: 'h' })
    await wait(100)
  })

  it('se não grava, a pessoa é avisada', async () => {
    h.update.mockRejectedValue(new Error('net'))
    body()
    type('Body content editor', 'x')
    await act(async () => { fireEvent.click(link()) })
    await wait(100)
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('fechar a aba com texto pendente pede confirmação', async () => {
    detail()
    type('Hook do conteudo', 'h')
    const ev = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
  })

  it('desmontar com texto no debounce grava', async () => {
    h.update.mockResolvedValue(saved(2, { hook: 'h' }))
    const view = detail()
    type('Hook do conteudo', 'h')
    view.unmount()
    await wait(100)
    expect(h.update).toHaveBeenCalledWith('a', 1, { hook: 'h' })
  })
})

const click = async (name: RegExp) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })) }); await wait(100) }
const detailOf = (patch: Partial<typeof base> | Record<string, unknown>) =>
  render(<PipelineItemDetail nowMs={0} item={{ ...base, ...patch } as typeof base} history={[]} dependencies={[]} />)

describe('revisão: I1 a I5', () => {
  it('I2: campo que volta ao valor original dentro do debounce não sobrescreve a mudança de fora', async () => {
    let finish!: (v: unknown) => void
    h.update.mockImplementationOnce(() => new Promise((r) => { finish = r })).mockResolvedValue(saved(6, { hook: 'h', synopsis: 'de fora' }))
    h.get.mockResolvedValue(saved(5, { synopsis: 'de fora' }))
    detail()
    type('Hook do conteudo', 'h')
    await wait(550)
    type('Sinopse', 'x')
    type('Sinopse', 'resumo')
    await act(async () => { finish(CONFLICT) })
    await wait(700)
    expect(h.update.mock.calls.filter((c) => 'synopsis' in (c[2] as object))).toEqual([])
    expect(errorIds()).toContain('save-failed:item:a:synopsis')
  })

  it('I3: resposta perdida depois de gravar não vira conflito com o próprio texto', async () => {
    h.update
      .mockRejectedValueOnce(new Error('net'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(CONFLICT)
      .mockResolvedValueOnce(saved(3, { hook: 'abc' }))
    h.get.mockResolvedValue(saved(2, { hook: 'a' }))
    detail()
    for (const text of ['a', 'ab', 'abc']) {
      type('Hook do conteudo', text)
      await wait(600)
    }
    expect(h.update).toHaveBeenLastCalledWith('a', 2, { hook: 'abc' })
    expect(messages().some((m) => m.includes('mudou em outro lugar'))).toBe(false)
  })

  it('N1: envio recusado não conta como próprio quando o mesmo valor vem de fora', async () => {
    h.update.mockResolvedValueOnce({ ok: false, error: 'x' }).mockResolvedValueOnce(CONFLICT).mockResolvedValue(saved(3, { hook: 'ab' }))
    h.get.mockResolvedValue(saved(2, { hook: 'a' }))
    detail()
    for (const text of ['a', 'ab']) {
      type('Hook do conteudo', text)
      await wait(600)
    }
    expect(h.update).toHaveBeenCalledTimes(2)
    expect(messages().some((m) => m.includes('mudou em outro lugar'))).toBe(true)
  })

  it('I4: dois avanços seguidos usam a versão nova', async () => {
    h.advance.mockResolvedValueOnce(saved(2, { stage: 'roteiro' })).mockResolvedValueOnce(saved(3, { stage: 'gravacao' }))
    detail()
    await click(/Avancar/)
    await click(/Avancar/)
    expect(h.advance.mock.calls).toEqual([['a', 1], ['a', 2]])
    expect(messages()).toEqual([])
  })

  it('I4: restaurar traz o item e a versão novos', async () => {
    h.restore.mockResolvedValue(saved(2, { is_archived: false }))
    h.advance.mockResolvedValue(saved(3))
    detailOf({ is_archived: true })
    await click(/Restaurar/)
    expect(screen.queryByRole('button', { name: /Restaurar/ })).toBeNull()
    await click(/Avancar/)
    expect(h.advance).toHaveBeenCalledWith('a', 2)
  })

  it('I5: apagar o gancho grava sem aviso', async () => {
    h.update.mockResolvedValue(saved(2, { hook: null } as unknown as Record<string, unknown>))
    detail()
    type('Hook do conteudo', '')
    await wait(600)
    expect(h.update).toHaveBeenCalledWith('a', 1, { hook: '' })
    expect(messages()).toEqual([])
  })
})

describe('revisão: menores', () => {
  beforeEach(() => vi.stubGlobal('confirm', () => true))

  it('M1: arquivar espera os campos pendentes', async () => {
    h.update.mockResolvedValue(saved(2, { hook: 'h' }))
    h.archive.mockResolvedValue({ ok: true })
    detail()
    type('Hook do conteudo', 'h')
    await click(/Arquivar/)
    expect(h.update.mock.invocationCallOrder[0]).toBeLessThan(h.archive.mock.invocationCallOrder[0]!)
    expect(h.push).toHaveBeenCalledWith('/cms/pipeline/video')
  })

  it('M1: se o campo não grava, não arquiva nem sai', async () => {
    h.update.mockRejectedValue(new Error('net'))
    detail()
    type('Hook do conteudo', 'h')
    await click(/Arquivar/)
    expect(h.archive).not.toHaveBeenCalled()
    expect(h.push).not.toHaveBeenCalled()
  })

  it('M1: graduar não sai com campo sem gravar', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { entity_id: 'p1' } }) })
    vi.stubGlobal('fetch', fetchMock)
    h.update.mockRejectedValue(new Error('net'))
    detailOf({ format: 'blog_post' })
    type('Hook do conteudo', 'h')
    await click(/Criar novo post/)
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).endsWith('/graduate'))).toEqual([])
    expect(h.push).not.toHaveBeenCalled()
  })

  it('M2: falha ao buscar o item não vira "mudou em outro lugar"', async () => {
    h.update.mockResolvedValue(CONFLICT)
    h.get.mockResolvedValue({ ok: false, error: 'Item not found' })
    detail()
    type('Hook do conteudo', 'h')
    await wait(600)
    expect(errorIds()).toContain('save-failed:item:a:hook')
    expect(messages().some((m) => m.includes('mudou em outro lugar'))).toBe(false)
  })

  it('M3: segundo conflito sem mudança lá fora é falha, não "mudou em outro lugar"', async () => {
    h.update.mockResolvedValue(CONFLICT)
    h.get.mockResolvedValue(saved(1))
    detail()
    type('Titulo do conteudo', 'Repetido')
    await wait(600)
    expect(h.update).toHaveBeenCalledTimes(2)
    expect(errorIds()).toContain('save-failed:item:a:title_pt')
    expect(messages().some((m) => m.includes('mudou em outro lugar'))).toBe(false)
  })

  it('M4: o aviso de etapa sai no sucesso', async () => {
    h.advance.mockResolvedValueOnce({ ok: false, error: 'Falhou' }).mockResolvedValueOnce(saved(2))
    detail()
    await click(/Avancar/)
    await click(/Avancar/)
    expect(toast.dismiss).toHaveBeenCalledWith('save-failed:item:a:advance')
  })

  it('M6: descartar durante o conflito não manda a segunda gravação', async () => {
    let answer!: (v: unknown) => void
    h.update.mockResolvedValueOnce(CONFLICT).mockResolvedValue(saved(3))
    h.get.mockImplementation(() => new Promise((r) => { answer = r }))
    const { result } = renderHook(() => useItemWriter(base, { toastId: (f) => f, failedMessage: () => 'x' }))
    await act(async () => { void result.current.writeNow('hook', 'meu') })
    await act(async () => { result.current.discard(); answer(saved(2)) })
    await wait(100)
    expect(h.update).toHaveBeenCalledTimes(1)
  })
})

describe('clique repetido nos botões de etapa', () => {
  // Um act só: os dois cliques entram antes do render que desabilita o botão.
  const together = async (...names: RegExp[]) => {
    await act(async () => { for (const name of names) fireEvent.click(screen.getByRole('button', { name })) })
    await wait(100)
  }

  it('dois cliques em avançar no mesmo tick = um envio', async () => {
    h.advance.mockResolvedValue(saved(2, { stage: 'roteiro' }))
    detail()
    await together(/Avancar/, /Avancar/)
    expect(h.advance.mock.calls).toEqual([['a', 1]])
    expect(messages()).toEqual([])
  })

  it.each([[[/Avancar/, /Recuar/]], [[/Recuar/, /Avancar/]]])('avançar e recuar no mesmo tick = um envio (%s)', async (names) => {
    h.advance.mockResolvedValue(saved(2))
    h.retreat.mockResolvedValue(saved(2))
    detailOf({ stage: 'roteiro' })
    await together(...names)
    expect(h.advance.mock.calls.length + h.retreat.mock.calls.length).toBe(1)
  })

  it.each([
    ['recusa', /Avancar/, h.advance, () => h.advance.mockResolvedValueOnce({ ok: false, error: 'Falhou' })],
    ['exceção', /Avancar/, h.advance, () => h.advance.mockRejectedValueOnce(new Error('net'))],
    ['recusa', /Recuar/, h.retreat, () => h.retreat.mockResolvedValueOnce({ ok: false, error: 'Falhou' })],
    ['exceção', /Recuar/, h.retreat, () => h.retreat.mockRejectedValueOnce(new Error('net'))],
  ])('depois de %s, um clique novo em %s envia', async (_, name, action, fail) => {
    fail()
    action.mockResolvedValue(saved(2, { stage: 'roteiro' }))
    detailOf({ stage: 'roteiro' })
    await click(name)
    await click(name)
    expect(action.mock.calls).toEqual([['a', 1], ['a', 1]])
  })

  it('depois de sucesso, um clique novo envia com a versão nova', async () => {
    h.advance.mockResolvedValueOnce(saved(2, { stage: 'roteiro' })).mockResolvedValue(saved(3, { stage: 'gravacao' }))
    detail()
    await together(/Avancar/, /Avancar/)
    await click(/Avancar/)
    expect(h.advance.mock.calls).toEqual([['a', 1], ['a', 2]])
  })
})

describe('faixa e tela que fecha ou reabre', () => {
  const moved = () => unsaved().map((f) => f.movedText)
  const sectionHook = () => renderHook(() => useSection({ itemId: 'a', sectionKey: 'ideia_pt', initialData: null, itemVersion: 1 }))
  const ok = { ok: true, status: 200, json: async () => ({ data: { rev: 1, source: 'user', edited: true, cowork_rev: null, updated_at: 't' }, meta: { item_version: 8 } }) }
  const later = () => {
    let answer!: (v: unknown) => void
    return { promise: new Promise((r) => { answer = r }), answer: (v: unknown) => answer(v) }
  }

  it.each([
    ['409', [{ ok: false, status: 409, json: async () => ({}) }]],
    ['412 repetido', [
      { ok: false, status: 412, json: async () => ({ error: { current: 7 } }) },
      { ok: false, status: 412, json: async () => ({ error: { current: 9 } }) },
    ]],
  ])('seção fechada com %s: texto para copiar', async (_, answers) => {
    const fetchMock = vi.fn()
    for (const a of answers) fetchMock.mockResolvedValueOnce(a)
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchMock)
    const view = sectionHook()
    act(() => { view.result.current.setContent({ a: '<p>um</p><p>dois</p>', b: ['três'] }) })
    let done!: Promise<void>
    act(() => { done = view.result.current.save() })
    view.unmount()
    await act(async () => { await done })
    expect(moved()).toEqual(['um\n\ndois\n\ntrês'])
  })

  it('seção: descartar com envio em andamento não deixa faixa', async () => {
    let fail!: () => void
    vi.stubGlobal('fetch', vi.fn(() => new Promise((_, no) => { fail = () => no(new Error('net')) })))
    const { result } = sectionHook()
    act(() => { result.current.setContent({ t: 'x' }) })
    let saving!: Promise<void>
    act(() => { saving = result.current.save() })
    act(() => { result.current.discard() })
    await act(async () => { fail(); await saving })
    expect(unsavedIds()).toEqual([])
  })

  it('seção: usar a versão remota tira a faixa', async () => {
    const answers = [
      () => Promise.reject(new Error('net')),
      async () => ({ ok: false, status: 409, json: async () => ({}) }),
      async () => ({ ok: true, status: 200, json: async () => ({ data: { content: { t: 'fora' }, rev: 9, source: 'user', edited: true, updated_at: '' }, meta: { item_version: 9 } }) }),
    ]
    vi.stubGlobal('fetch', vi.fn(() => answers.shift()!()))
    const { result } = sectionHook()
    act(() => { result.current.setContent({ t: 'x' }) })
    await act(async () => { await result.current.save() })
    expect(unsavedIds()).toEqual(['save-failed:section:a:ideia_pt'])
    await act(async () => { await result.current.save() })
    act(() => { result.current.acceptRemote() })
    expect(result.current.content).toEqual({ t: 'fora' })
    expect(unsavedIds()).toEqual([])
  })

  it('seção reaberta: o texto antigo fica para copiar e a gravação nova não o apaga', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('net')).mockResolvedValue(ok))
    const first = sectionHook()
    act(() => { first.result.current.setContent('antigo') })
    await act(async () => { await first.result.current.save() })
    first.unmount()
    const second = sectionHook()
    act(() => { second.result.current.setContent('novo') })
    await act(async () => { await second.result.current.save() })
    expect(moved()).toEqual(['antigo'])
  })

  describe('aba da seção que falhou, aberta de novo', () => {
    const tab = () => renderHook(() => useSection({ itemId: 'a', sectionKey: 'ideia_pt', initialData: null, itemVersion: 1, restoreDraft: true }), { reactStrictMode: true })
    async function failAndReopen(fetchMock: ReturnType<typeof vi.fn>) {
      vi.stubGlobal('fetch', fetchMock)
      const first = tab()
      act(() => { first.result.current.setContent({ t: 'digitado' }) })
      await act(async () => { await first.result.current.save() })
      return first
    }

    it('o texto volta e "Tentar de novo" grava', async () => {
      const fetchMock = vi.fn().mockRejectedValueOnce(new Error('net')).mockResolvedValue(ok)
      const first = await failAndReopen(fetchMock)
      first.unmount()
      const { result } = tab()
      expect(result.current.content).toEqual({ t: 'digitado' })
      expect(result.current.isDirty).toBe(true)
      expect(moved()).toEqual([undefined])
      const retry = unsaved()[0]!.retry!
      await act(async () => { await retry() })
      expect(JSON.parse(fetchMock.mock.calls[1]![1].body).content).toEqual({ t: 'digitado' })
      expect(result.current.isDirty).toBe(false)
      expect(unsavedIds()).toEqual([])
    })

    it('a tentativa que falha depois de reabrir não cria outra faixa', async () => {
      const late = later()
      const first = await failAndReopen(vi.fn().mockRejectedValueOnce(new Error('net')).mockImplementationOnce(() => late.promise))
      const retry = unsaved()[0]!.retry!
      act(() => { void retry() })
      first.unmount()
      tab()
      await act(async () => { late.answer({ ok: false, status: 500 }) })
      await wait(10)
      expect(moved()).toEqual([undefined])
    })

    it('outra tela com a mesma seção, sem o rascunho, não apaga o texto antigo ao gravar', async () => {
      const first = await failAndReopen(vi.fn().mockRejectedValueOnce(new Error('net')).mockResolvedValue(ok))
      first.unmount()
      const other = sectionHook()
      act(() => { other.result.current.setContent({ t: 'outro' }) })
      await act(async () => { await other.result.current.save() })
      expect(moved()).toEqual(['digitado'])
    })

    it('depois de descartar, nada volta', async () => {
      const first = await failAndReopen(vi.fn().mockRejectedValue(new Error('net')))
      act(() => { first.result.current.discard() })
      first.unmount()
      expect(tab().result.current.content).toBeNull()
    })

    it('a tela do item usa o rascunho', () => {
      const draft = { content: 'texto digitado na aba', rev: 0 }
      for (const k of ['ideia_pt', 'ideia_shared']) saveFailed(`save-failed:section:a:${k}`, { retry: vi.fn(), text: 'x', draft })
      detail()
      expect(document.querySelector('[data-section-dirty]')?.getAttribute('data-section-dirty')).toBe('true')
    })
  })

  it('item reaberto: o texto antigo fica para copiar e a gravação nova não o apaga', async () => {
    h.update.mockRejectedValueOnce(new Error('net')).mockResolvedValue(saved(2, { hook: 'novo' }))
    const view = detail()
    type('Hook do conteudo', 'antigo')
    await wait(600)
    view.unmount()
    detail()
    type('Hook do conteudo', 'novo')
    await wait(600)
    expect(moved()).toEqual(['antigo'])
  })

  it('o texto antigo de um título não deixa o rodapé dizendo que o título não salvou', async () => {
    h.update.mockRejectedValueOnce(new Error('net')).mockResolvedValue(saved(2, { title_pt: 'novo' }))
    const view = detail()
    type('Titulo do conteudo', 'antigo')
    await wait(600)
    view.unmount()
    detail()
    type('Titulo do conteudo', 'novo')
    await wait(600)
    expect(moved()).toEqual(['antigo'])
    expect(screen.queryByText(/Título não salvou/)).toBeNull()
  })

  it('falha que chega depois de o item reabrir não toma o lugar da faixa viva', async () => {
    const late = later()
    h.update.mockImplementationOnce(() => late.promise)
    const view = detail()
    type('Hook do conteudo', 'antigo')
    await wait(600)
    view.unmount()
    detail()
    await act(async () => { late.answer({ ok: false, error: 'x' }) })
    await wait(100)
    expect(moved()).toEqual(['antigo'])
  })

  it('tentar de novo da tela fechada não apaga a faixa que já é da tela nova', async () => {
    const late = later()
    h.update.mockRejectedValueOnce(new Error('net'))
      .mockImplementationOnce(() => late.promise)
      .mockRejectedValue(new Error('net'))
    const writer = () => renderHook(() => useItemWriter(base, { toastId: (f) => f }))
    const first = writer()
    await act(async () => { await first.result.current.writeNow('hook', 'antigo') })
    const retry = unsaved()[0]!.retry!
    first.unmount()
    act(() => { void retry() })
    const second = writer()
    await act(async () => { await second.result.current.writeNow('hook', 'novo') })
    await act(async () => { late.answer(saved(2, { hook: 'antigo' })) })
    await wait(100)
    expect(unsavedIds()).toContain('hook')
    expect(unsaved().find((f) => f.id === 'hook')?.retry).toBeTruthy()
  })

  it('mudou em outro lugar: o texto para copiar é o último digitado', async () => {
    const answer = later()
    h.update.mockResolvedValue(CONFLICT)
    h.get.mockImplementation(() => answer.promise)
    detail()
    type('Hook do conteudo', 'meu')
    await wait(600)
    type('Hook do conteudo', 'meu texto')
    await act(async () => { answer.answer(saved(5, { hook: 'de fora' })) })
    expect(moved()).toEqual(['meu texto'])
  })

  it('checklist: uma faixa por tarefa, e descartar tira todas', async () => {
    h.checklist.mockRejectedValue(new Error('net'))
    h.update.mockRejectedValue(new Error('net'))
    detailOf({ production_checklist: [{ label: 'Task A', done: false, toggled_at: null }, { label: 'Task B', done: false, toggled_at: null }] })
    for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box)
    await wait(100)
    expect(unsavedIds()).toEqual(['save-failed:item:a:production_checklist:0', 'save-failed:item:a:production_checklist:1'])
    type('Hook do conteudo', 'h')
    await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Up Next' })) })
    await wait(100)
    await click(/Descartar|Sair sem salvar/)
    expect(unsavedIds()).toEqual([])
  })
})
