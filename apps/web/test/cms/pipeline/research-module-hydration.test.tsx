// @vitest-environment jsdom
/** O primeiro render do cliente é o do servidor; aba e explicador são lidos depois de montar. */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import { hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { ResearchModule } from '@/app/cms/(authed)/pipeline/research/_components/research-module'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }))
vi.mock('sonner', () => ({ toast: { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() } }))

const foco = {
  id: 'f1', site_id: 's', title: 'Foco de teste', description: null, state: 'ativo', horizon: 'agora', active: true,
  author: 'thiago', rationale: null, metric: null, window_label: null, started_at: null, ended_at: null,
  created_at: '2026-06-01T00:00:00Z', updated_at: '2026-06-01T00:00:00Z', themes: [], pinned_research: [], decisions: [],
} as never

const app = () => (
  <ResearchModule items={[]} stats={{ total: 0, fresca: 0, analise: 0, aplicada: 0, arquivada: 0 }} focos={[foco]} decisions={[]} themes={[]} nowMs={0} />
)

let root: Root | null = null
let host: HTMLElement
const setItem = vi.fn()

async function hydrate(hash: string, stored: string | null) {
  // Servidor: sem hash e sem localStorage.
  vi.stubGlobal('window', undefined)
  const html = renderToString(app())
  vi.unstubAllGlobals()
  vi.stubGlobal('localStorage', { getItem: () => stored, setItem })
  window.history.replaceState(null, '', `/cms/library/research${hash}`)
  host = document.body.appendChild(document.createElement('div'))
  host.innerHTML = html
  const errors: unknown[] = []
  await act(async () => { root = hydrateRoot(host, app(), { onRecoverableError: (e) => errors.push(e) }) })
  return errors
}

const selected = () => screen.getAllByRole('tab').find((t) => t.getAttribute('aria-selected') === 'true')!.textContent

afterEach(async () => {
  await act(async () => root?.unmount())
  host.remove()
  vi.unstubAllGlobals()
  setItem.mockClear()
})

describe('pesquisa: hydration', () => {
  it('#pesquisas hidrata sem erro e cai em Pesquisas, sem escrever nada', async () => {
    const replace = vi.spyOn(window.history, 'replaceState')
    const errors = await hydrate('#pesquisas', null)
    expect(errors).toEqual([])
    expect(selected()).toContain('Pesquisas')
    expect(window.location.hash).toBe('#pesquisas')
    expect(replace).toHaveBeenCalledTimes(1) // só o do próprio teste
    expect(setItem).not.toHaveBeenCalled()
    replace.mockRestore()
  })

  it('explicador dispensado hidrata sem erro e some', async () => {
    const errors = await hydrate('', 'dismissed')
    expect(errors).toEqual([])
    expect(host.querySelector('.explainer')).toBeNull()
    expect(selected()).toContain('Foco')
  })

  it('explicador não dispensado continua na tela', async () => {
    const errors = await hydrate('', null)
    expect(errors).toEqual([])
    expect(host.querySelector('.explainer')).not.toBeNull()
  })

  it('trocar de aba continua escrevendo o hash', async () => {
    await hydrate('', null)
    fireEvent.click(screen.getByRole('tab', { name: /Decisões/ }))
    expect(window.location.hash).toBe('#decisoes')
    expect(selected()).toContain('Decisões')
  })
})
