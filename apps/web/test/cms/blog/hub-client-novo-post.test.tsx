// @vitest-environment jsdom
/** Hub do blog: o que cria post leva ao editor, não ao redirect que volta para o próprio Hub. */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { HubClient } from '@/app/cms/(authed)/blog/_hub/hub-client'
import { EditorialTab } from '@/app/cms/(authed)/blog/_tabs/editorial/editorial-tab'
import { ptBR } from '@/app/cms/(authed)/blog/_i18n/pt-BR'

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }))
const url = vi.hoisted(() => ({ qs: '' }))
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/cms/blog',
  useSearchParams: () => new URLSearchParams(url.qs),
}))
vi.mock('@/app/cms/(authed)/blog/_components/tag-drawer', () => ({ TagDrawer: () => null }))
vi.mock('@/app/cms/(authed)/blog/actions', () => ({}))
vi.mock('@/app/cms/(authed)/pipeline/actions', () => ({}))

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

const replaced = () => new URL(router.replace.mock.calls.at(-1)![0] as string, 'http://x').searchParams
const seletor = () => screen.getByLabelText('Locale filter') as HTMLSelectElement

afterEach(() => { cleanup(); vi.clearAllMocks(); url.qs = '' })

describe('Novo Post', () => {
  it('o botão vai para /cms/blog/new', () => {
    render(hub())
    fireEvent.click(screen.getByRole('button', { name: 'Novo Post' }))
    expect(router.push).toHaveBeenCalledWith('/cms/blog/new')
  })

  it('o atalho n vai para /cms/blog/new', () => {
    render(hub())
    fireEvent.keyDown(document, { key: 'n' })
    expect(router.push).toHaveBeenCalledWith('/cms/blog/new')
  })

  it('"Nova Ideia" do quadro vazio vai para /cms/blog/new', () => {
    render(
      <EditorialTab
        data={{ posts: [] } as never} pipelineData={[]} strings={ptBR} siteId="s" locale={null}
        supportedLocales={['pt-BR']} siteTimezone="America/Sao_Paulo" defaultLocale="pt-BR"
      />,
    )
    expect(screen.getByRole('link', { name: 'Nova Ideia' }).getAttribute('href')).toBe('/cms/blog/new')
  })
})
