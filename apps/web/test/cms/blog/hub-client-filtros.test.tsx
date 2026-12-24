// @vitest-environment jsdom
/** Hub do blog: idioma e tag partem da URL e a troca de aba os mantém. */
import { Suspense, use, useState } from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react'
import { HubClient } from '@/app/cms/(authed)/blog/_hub/hub-client'
import { ptBR } from '@/app/cms/(authed)/blog/_i18n/pt-BR'

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }))
const url = vi.hoisted(() => ({ qs: '' }))
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/cms/blog',
  useSearchParams: () => new URLSearchParams(url.qs),
}))
vi.mock('@/app/cms/(authed)/blog/_components/tag-drawer', () => ({ TagDrawer: () => null }))

const sharedData = {
  siteId: 's', siteTimezone: 'America/Sao_Paulo', defaultLocale: 'pt-BR', supportedLocales: ['pt-BR', 'en'],
  tags: [{ id: 't1', name: 'Viagem', color: '#123456', nameTranslations: null, postCount: 0 }],
  tabBadges: { editorial: 0 },
} as never

const hub = () => (
  <HubClient
    sharedData={sharedData} defaultTab="editorial" tabLabels={ptBR.tabs} allTagsLabel="Todas"
    allLocalesLabel="Todos" editLabel="Editar" locale="pt-BR" drawerStrings={ptBR.tagDrawer}
    commonStrings={ptBR.common} actionStrings={ptBR.actions}
  >
    <div />
  </HubClient>
)

// Navegação que não chega: a transição fica pendente e a URL continua a antiga, como antes de a página responder.
const nunca = new Promise<never>(() => {})
const Carregando = () => use(nunca)
function renderComRoteador(chega: (href: string) => boolean) {
  function Roteador() {
    const [destino, setDestino] = useState<string | null>(null)
    router.push.mockImplementation(setDestino)
    router.replace.mockImplementation(setDestino)
    return (
      <>
        <Suspense>{destino && !chega(destino) && <Carregando />}</Suspense>
        {hub()}
      </>
    )
  }
  render(<Roteador />)
}
const novoPost = () => screen.getByRole('button', { name: 'Novo Post' }) as HTMLButtonElement

const replaced = () => new URL(router.replace.mock.calls.at(-1)![0] as string, 'http://x').searchParams
const seletor = () => screen.getByLabelText('Locale filter') as HTMLSelectElement
const tag = () => screen.getByRole('radio', { name: 'Viagem' })
const aba = (name: string) => fireEvent.click(screen.getByRole('tab', { name }))

afterEach(() => { cleanup(); vi.resetAllMocks(); url.qs = '' })

describe('filtros na URL', () => {
  it('seletor e tag partem da URL', () => {
    url.qs = 'locale=en&tag=t1'
    render(hub())
    expect(seletor().value).toBe('en')
    expect(tag().getAttribute('aria-checked')).toBe('true')
  })

  it('trocar de aba mantém idioma e tag', () => {
    url.qs = 'locale=en&tag=t1'
    render(hub())
    aba(ptBR.tabs.schedule)
    expect(Object.fromEntries(replaced())).toEqual({ tab: 'schedule', locale: 'en', tag: 't1' })
  })

  it('voltar e avançar (URL muda) levam o seletor junto', () => {
    url.qs = 'locale=en&tag=t1'
    const view = render(hub())
    url.qs = ''
    view.rerender(hub())
    expect(seletor().value).toBe('')
    expect(tag().getAttribute('aria-checked')).toBe('false')
  })

  it('escolher o idioma e limpar escrevem na URL', () => {
    render(hub())
    fireEvent.change(seletor(), { target: { value: 'en' } })
    expect(replaced().get('locale')).toBe('en')
    fireEvent.change(seletor(), { target: { value: '' } })
    expect(replaced().get('locale')).toBeNull()
  })

  it('clicar na tag escreve a tag na URL', () => {
    render(hub())
    fireEvent.click(tag())
    expect(replaced().get('tag')).toBe('t1')
  })

  it('antes de a URL chegar, seletor e tag já mostram a escolha', async () => {
    renderComRoteador(() => false)
    await act(async () => { fireEvent.click(tag()) })
    await act(async () => { fireEvent.change(seletor(), { target: { value: 'en' } }) })
    expect(tag().getAttribute('aria-checked')).toBe('true')
    expect(seletor().value).toBe('en')
  })

  it('tag e depois idioma, antes de a URL chegar, mantêm os dois', async () => {
    renderComRoteador(() => false)
    await act(async () => { fireEvent.click(tag()) })
    await act(async () => { fireEvent.change(seletor(), { target: { value: 'en' } }) })
    expect(Object.fromEntries(replaced())).toEqual({ tag: 't1', locale: 'en' })
  })

  it('idioma e depois tag, antes de a URL chegar, mantêm os dois', async () => {
    renderComRoteador(() => false)
    await act(async () => { fireEvent.change(seletor(), { target: { value: 'en' } }) })
    await act(async () => { fireEvent.click(tag()) })
    expect(Object.fromEntries(replaced())).toEqual({ tag: 't1', locale: 'en' })
  })

  it('"Novo Post" interrompido por uma troca de aba volta a ficar livre', async () => {
    renderComRoteador((href) => href !== '/cms/blog/new')
    await act(async () => { fireEvent.click(novoPost()) })
    expect(novoPost().disabled).toBe(true)
    await act(async () => { aba(ptBR.tabs.schedule) })
    expect(novoPost().disabled).toBe(false)
  })
})
