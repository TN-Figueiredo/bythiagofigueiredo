// @vitest-environment jsdom
/** Hub das newsletters: o tipo parte da URL e a troca de aba o mantém. */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { HubClient } from '@/app/cms/(authed)/newsletters/_hub/hub-client'

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }))
const url = vi.hoisted(() => ({ qs: '' }))
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/cms/newsletters',
  useSearchParams: () => new URLSearchParams(url.qs),
}))
vi.mock('@/app/cms/(authed)/newsletters/_components/type-drawer', () => ({ TypeDrawer: () => null }))

const sharedData = {
  types: [{ id: 'n1', name: 'Semanal', color: '#123456', badge: null, subscriberCount: 0 }],
  tabBadges: { editorial: 0, automations: 0, schedule: 0 },
} as never

const tabLabels = {
  overview: 'Visão', editorial: 'Editorial', schedule: 'Agenda',
  automations: 'Automações', audience: 'Público', 'test-center': 'Testes',
}

const hub = () => (
  <HubClient
    sharedData={sharedData} defaultTab="overview" tabLabels={tabLabels} allTypesLabel="Todos"
    editLabel="Editar" locale="pt-BR" drawerStrings={{} as never}
  >
    <div />
  </HubClient>
)

const replaced = () => new URL(router.replace.mock.calls.at(-1)![0] as string, 'http://x').searchParams
const tipo = () => screen.getByRole('radio', { name: 'Semanal' })
const aba = (name: string) => fireEvent.click(screen.getByRole('tab', { name }))

afterEach(() => { cleanup(); vi.clearAllMocks(); url.qs = '' })

describe('tipo na URL', () => {
  it('o seletor parte da URL', () => {
    url.qs = 'type=n1'
    render(hub())
    expect(tipo().getAttribute('aria-checked')).toBe('true')
  })

  it('trocar de aba mantém o tipo', () => {
    url.qs = 'type=n1'
    render(hub())
    aba('Agenda')
    expect(Object.fromEntries(replaced())).toEqual({ tab: 'schedule', type: 'n1' })
  })

  it('voltar e avançar (URL muda) levam o seletor junto', () => {
    url.qs = 'type=n1'
    const view = render(hub())
    url.qs = ''
    view.rerender(hub())
    expect(tipo().getAttribute('aria-checked')).toBe('false')
  })

  it('escolher o tipo escreve na URL', () => {
    render(hub())
    fireEvent.click(tipo())
    expect(replaced().get('type')).toBe('n1')
  })
})
