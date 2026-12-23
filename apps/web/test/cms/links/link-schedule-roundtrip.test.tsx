// @vitest-environment jsdom
/**
 * Fluxo inteiro das telas de criar/editar link: página → formulário real →
 * action real, com só o banco, a sessão e o router simulados.
 */
import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'

const db = vi.hoisted(() => ({
  row: {} as Record<string, unknown>,
  inserted: null as Record<string, unknown> | null,
  updated: null as Record<string, unknown> | null,
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  notFound: vi.fn(),
  redirect: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({
  getSiteContext: vi.fn(async () => ({ siteId: 'site-1' })),
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: vi.fn(async () => ({ ok: true, user: { id: 'u1' } })),
}))
vi.mock('@/lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({
    from: () => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        single: async () => ({ data: db.inserted ? { id: 'new-1' } : db.row, error: null }),
        insert: (v: Record<string, unknown>) => { db.inserted = v; return chain },
        update: (v: Record<string, unknown>) => { db.updated = v; return chain },
        then: (resolve: (v: unknown) => void) => resolve({ data: null, error: null }),
      }
      return chain
    },
  }),
}))

import EditLinkPage from '@/app/cms/(authed)/links/[id]/edit/page'
import { NewLinkFormWrapper } from '@/app/cms/(authed)/links/new/_form'

// Como o PostgREST devolve timestamptz: offset "+00:00", sem "Z".
const ROW = {
  id: 'link-1',
  site_id: 'site-1',
  code: 'abc',
  destination_url: 'https://example.com/a',
  title: 'Antigo',
  slug: 'meu-slug',
  source_type: 'social',
  redirect_type: 302,
  utm_source: 'instagram',
  utm_medium: 'social',
  utm_campaign: 'natal',
  utm_term: 'tenis',
  utm_content: 'banner',
  utm_id: 'gcamp-1',
  tags: ['a', 'b'],
  expires_at: '2027-07-15T15:30:00+00:00',
  activates_at: '2027-01-15T13:00:00+00:00',
  pass_click_ids: false,
  deleted_at: null,
}

const originalTz = process.env.TZ

beforeEach(() => {
  process.env.TZ = 'America/Sao_Paulo'
  db.row = { ...ROW }
  db.inserted = null
  db.updated = null
})
afterEach(() => cleanup())
afterAll(() => {
  if (originalTz === undefined) delete process.env.TZ
  else process.env.TZ = originalTz
})

const input = (id: string) => document.getElementById(id) as HTMLInputElement
const type = (id: string, value: string) => fireEvent.change(input(id), { target: { value } })

async function openEdit() {
  render(await EditLinkPage({ params: Promise.resolve({ id: 'link-1' }) }))
}

async function save() {
  fireEvent.click(screen.getByRole('button', { name: /save changes/i }))
  await waitFor(() => expect(db.updated).not.toBeNull())
  return db.updated as Record<string, unknown>
}

describe('criar link com data', () => {
  it('grava o instante da hora local digitada', async () => {
    render(<NewLinkFormWrapper siteId="site-1" />)
    type('destination_url', 'https://example.com/b')
    type('activates_at', '2027-01-15T10:00')
    type('expires_at', '2027-07-15T12:30')
    fireEvent.click(screen.getByRole('button', { name: /create link/i }))

    await waitFor(() => expect(db.inserted).not.toBeNull())
    expect(db.inserted).toMatchObject({
      activates_at: '2027-01-15T13:00:00.000Z',
      expires_at: '2027-07-15T15:30:00.000Z',
    })
  })
})

describe('editar link', () => {
  it('reabre com a hora local e todos os campos', async () => {
    await openEdit()
    expect(input('activates_at').value).toBe('2027-01-15T10:00')
    expect(input('expires_at').value).toBe('2027-07-15T12:30')
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false')
    expect(input('utm_id').value).toBe('gcamp-1')
  })

  it('salvar só o título preserva os outros campos', async () => {
    await openEdit()
    type('title', 'Novo')
    const updated = await save()

    const { updated_at: _updatedAt, ...written } = updated
    const { id: _id, site_id: _site, code: _code, deleted_at: _deleted, ...expected } = ROW
    expect(written).toEqual({
      ...expected,
      title: 'Novo',
      expires_at: '2027-07-15T15:30:00.000Z',
      activates_at: '2027-01-15T13:00:00.000Z',
    })
  })

  it('link sem datas continua sem datas', async () => {
    db.row = { ...ROW, expires_at: null, activates_at: null, pass_click_ids: true, utm_id: null }
    await openEdit()
    const updated = await save()
    expect(updated).toMatchObject({
      expires_at: null, activates_at: null, pass_click_ids: true, utm_id: null,
    })
  })
})
