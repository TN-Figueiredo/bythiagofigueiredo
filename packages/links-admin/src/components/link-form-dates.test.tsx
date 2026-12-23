import { describe, it, expect, vi, afterEach, afterAll } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { LinkForm } from './link-form'
import type { LinkFormData } from '../hooks/use-link-form'

const originalTz = process.env.TZ
afterEach(() => cleanup())
afterAll(() => {
  if (originalTz === undefined) delete process.env.TZ
  else process.env.TZ = originalTz
})

const base: LinkFormData & { id: string } = {
  id: 'link-1', destination_url: 'https://example.com', title: '', slug: '',
  source_type: 'manual', redirect_type: 307, active: true, tags: [],
  utm_source: '', utm_medium: '', utm_campaign: '', utm_term: '', utm_content: '', utm_id: '',
  expires_at: '', activates_at: '', click_limit: null, password: '', pass_click_ids: true,
}

const input = (id: string) => document.getElementById(id) as HTMLInputElement
const props = { onCancel: vi.fn(), siteId: 'site-1' }

// Fusos com e sem horário de verão, meia hora de offset e DST de 30 min.
const zones = ['America/Sao_Paulo', 'America/New_York', 'Europe/Lisbon', 'Asia/Kolkata', 'Australia/Lord_Howe', 'UTC']

// Janeiro, julho e as horas vizinhas das viradas de 2027 (EUA 14/03 e 07/11; UE 28/03 e 31/10).
const walls = [
  '2027-01-15T10:00', '2027-07-15T10:00',
  '2027-03-14T01:59', '2027-03-14T03:00', '2027-03-28T03:00',
  '2027-10-31T03:00', '2027-11-07T00:59', '2027-11-07T03:00',
]

describe.each(zones)('LinkForm datas em %s', (zone) => {
  it('o que se digita volta igual ao reabrir, nas duas datas', async () => {
    process.env.TZ = zone
    for (const wall of walls) {
      const onSubmit = vi.fn().mockResolvedValue({ ok: true })
      const first = render(<LinkForm {...props} link={base} onSubmit={onSubmit} />)
      fireEvent.change(input('activates_at'), { target: { value: wall } })
      fireEvent.change(input('expires_at'), { target: { value: wall } })
      expect(input('activates_at').value).toBe(wall)
      expect(input('expires_at').value).toBe(wall)
      fireEvent.click(screen.getByRole('button', { name: /save changes/i }))
      await waitFor(() => expect(onSubmit).toHaveBeenCalled())
      const sent = onSubmit.mock.calls[0]![0] as LinkFormData
      expect(sent.activates_at).toBe(new Date(wall).toISOString())
      expect(sent.expires_at).toBe(new Date(wall).toISOString())
      first.unmount()

      render(<LinkForm {...props} link={{ ...base, activates_at: sent.activates_at, expires_at: sent.expires_at }} onSubmit={onSubmit} />)
      expect(input('activates_at').value).toBe(wall)
      expect(input('expires_at').value).toBe(wall)
      cleanup()
    }
  })
})

describe('LinkForm datas já gravadas', () => {
  it('não mexer no campo mantém o instante, mesmo na hora repetida do fim do horário de verão', async () => {
    process.env.TZ = 'America/New_York'
    const second = '2027-11-07T06:30:00+00:00' // 01:30 EST, a segunda 01:30 do dia
    const onSubmit = vi.fn().mockResolvedValue({ ok: true })
    render(<LinkForm {...props} link={{ ...base, activates_at: second }} onSubmit={onSubmit} />)
    expect(input('activates_at').value).toBe('2027-11-07T01:30')
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect((onSubmit.mock.calls[0]![0] as LinkFormData).activates_at).toBe(second)
  })

  it('servidor em UTC e navegador em outro fuso: mostra a hora do navegador após hidratar', async () => {
    const link = { ...base, activates_at: '2027-01-15T13:00:00+00:00', expires_at: '2027-07-15T15:30:00+00:00' }
    const element = <LinkForm {...props} link={link} onSubmit={vi.fn()} />
    process.env.TZ = 'UTC'
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = renderToString(element)

    process.env.TZ = 'America/Sao_Paulo'
    const onRecoverableError = vi.fn()
    const consoleError = vi.spyOn(console, 'error')
    const root = await act(async () => hydrateRoot(container, element, { onRecoverableError }))
    expect(input('activates_at').value).toBe('2027-01-15T10:00')
    expect(input('expires_at').value).toBe('2027-07-15T12:30')
    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(consoleError).not.toHaveBeenCalled()
    consoleError.mockRestore()
    act(() => root.unmount())
    container.remove()
  })
})

describe('LinkForm ano com mais de 4 dígitos', () => {
  it.each(['activates_at', 'expires_at'])('%s não derruba a tela', (id) => {
    render(<LinkForm {...props} link={base} onSubmit={vi.fn()} />)
    for (const value of ['20267-01-01T10:00', '999999-01-01T10:00']) {
      const erros: unknown[] = []
      const onError = (e: ErrorEvent) => { erros.push(e.error); e.preventDefault() }
      window.addEventListener('error', onError)
      fireEvent.change(input(id), { target: { value } })
      window.removeEventListener('error', onError)
      expect(erros).toEqual([])
    }
    expect(input(id)).toBeTruthy()
  })
})
