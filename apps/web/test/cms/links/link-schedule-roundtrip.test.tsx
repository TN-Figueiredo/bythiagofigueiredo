// @vitest-environment jsdom
/**
 * Fluxo inteiro das telas de criar/editar link: página → formulário real →
 * action real, com só o banco, a sessão e o router simulados.
 */
import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'

const db = vi.hoisted(() => ({
  row: {} as Record<string, unknown>,
  list: null as Record<string, unknown>[] | null,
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
        is: () => chain,
        order: () => chain,
        single: async () => ({ data: db.inserted ? { id: 'new-1' } : db.row, error: null }),
        insert: (v: Record<string, unknown>) => { db.inserted = v; return chain },
        update: (v: Record<string, unknown>) => { db.updated = v; return chain },
        then: (resolve: (v: unknown) => void) => resolve({ data: db.list, error: null }),
      }
      return chain
    },
  }),
}))

import { Constants } from '@/types/database.types'
import EditLinkPage from '@/app/cms/(authed)/links/[id]/edit/page'
import { NewLinkFormWrapper } from '@/app/cms/(authed)/links/new/_form'
import { CreateLinkModal } from '@/app/cms/(authed)/links/_components/create-link-modal'
import { toSourceId } from '@/app/cms/(authed)/links/_components/to-source-id'
import { LinkDetail } from '@/app/cms/(authed)/links/[id]/_detail'
import { createLink, exportAnalyticsCsv, updateLink } from '@/app/cms/(authed)/links/actions'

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
  expires_at: '2025-07-15T15:30:00+00:00',
  activates_at: '2025-01-15T13:00:00+00:00',
  pass_click_ids: false,
  active: false,
  click_limit: 50,
  deleted_at: null,
}

const originalTz = process.env.TZ

beforeEach(() => {
  process.env.TZ = 'America/Sao_Paulo'
  db.row = { ...ROW }
  db.list = null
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
    type('activates_at', '2025-01-15T10:00')
    type('expires_at', '2025-07-15T12:30')
    fireEvent.click(screen.getByRole('button', { name: /create link/i }))

    await waitFor(() => expect(db.inserted).not.toBeNull())
    expect(db.inserted).toMatchObject({
      activates_at: '2025-01-15T13:00:00.000Z',
      expires_at: '2025-07-15T15:30:00.000Z',
    })
  })
})

describe('editar link', () => {
  it('reabre com a hora local e todos os campos', async () => {
    await openEdit()
    expect(input('activates_at').value).toBe('2025-01-15T10:00')
    expect(input('expires_at').value).toBe('2025-07-15T12:30')
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false')
    expect(input('utm_id').value).toBe('gcamp-1')
  })

  it('salvar só o título preserva os outros campos', async () => {
    await openEdit()
    type('title', 'Novo')
    const updated = await save()

    const { updated_at: _updatedAt, ...written } = updated
    const { id: _id, site_id: _site, code: _code, deleted_at: _deleted, ...expected } = ROW
    // `active` e `click_limit` só vão quando a pessoa mexe no campo.
    const { active: _active, click_limit: _limit, ...ficam } = expected
    expect(written).toEqual({
      ...ficam,
      title: 'Novo',
      expires_at: '2025-07-15T15:30:00.000Z',
      activates_at: '2025-01-15T13:00:00.000Z',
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

async function create() {
  fireEvent.click(screen.getByRole('button', { name: /create link/i }))
  await waitFor(() => expect(db.inserted).not.toBeNull())
  return db.inserted as Record<string, unknown>
}
const toggle = () => screen.getByRole('checkbox', { name: 'Active' }) as HTMLInputElement

describe('Active e Click Limit', () => {
  it('criar grava o link pausado e com limite', async () => {
    render(<NewLinkFormWrapper siteId="site-1" />)
    type('destination_url', 'https://example.com/b')
    type('click_limit', '25')
    fireEvent.click(toggle())
    expect(await create()).toMatchObject({ active: false, click_limit: 25 })
  })

  it('criar sem mexer grava ativo e sem limite', async () => {
    render(<NewLinkFormWrapper siteId="site-1" />)
    type('destination_url', 'https://example.com/b')
    expect(await create()).toMatchObject({ active: true, click_limit: null })
  })

  it('editar reabre com o que está gravado', async () => {
    await openEdit()
    expect(toggle().checked).toBe(false)
    expect(input('click_limit').value).toBe('50')
  })

  it('editar grava a mudança, e limite vazio vira sem limite', async () => {
    await openEdit()
    fireEvent.click(toggle())
    type('click_limit', '')
    expect(await save()).toMatchObject({ active: true, click_limit: null })
  })

  it('limite 0 no banco (a rota /go trata como sem limite) não trava o salvar', async () => {
    db.row = { ...ROW, click_limit: 0 }
    await openEdit()
    expect(input('click_limit').value).toBe('')
    expect(await save()).not.toHaveProperty('click_limit')
  })

  it.each([0, -1, 1.5, 2_147_483_648])('recusa limite %s', async (click_limit) => {
    const result = await createLink({ destination_url: 'https://example.com/b', click_limit })
    expect(result.ok).toBe(false)
    expect(db.inserted).toBeNull()
  })
})

describe('aba velha não religa link pausado', () => {
  it('salvar sem mexer no controle não envia `active`', async () => {
    db.row = { ...ROW, active: true }
    await openEdit()
    type('title', 'Novo')
    expect(await save()).not.toHaveProperty('active')
  })

  it('depois de salvar uma mudança, o próximo salvar não a repete', async () => {
    await openEdit()
    fireEvent.click(toggle())
    expect(await save()).toMatchObject({ active: true })
    await waitFor(() => expect(screen.getByRole('button', { name: /save changes/i })).toHaveProperty('disabled', false))
    db.updated = null
    expect(await save()).not.toHaveProperty('active')
  })
})

describe('aba velha não regrava o limite de cliques', () => {
  it('salvar sem mexer no campo não envia `click_limit`', async () => {
    await openEdit()
    type('title', 'Novo')
    expect(await save()).not.toHaveProperty('click_limit')
  })

  it('depois de salvar uma mudança, o próximo salvar não a repete', async () => {
    await openEdit()
    type('click_limit', '80')
    expect(await save()).toMatchObject({ click_limit: 80 })
    await waitFor(() => expect(screen.getByRole('button', { name: /save changes/i })).toHaveProperty('disabled', false))
    db.updated = null
    expect(await save()).not.toHaveProperty('click_limit')
  })
})

describe('origem `print`', () => {
  it('o selo da edição mostra "QR / impresso"', async () => {
    db.row = { ...ROW, source_type: 'print' }
    await openEdit()
    expect(screen.getByText('QR / impresso', { selector: 'span.mono' })).toBeTruthy()
    expect(screen.queryByText('print')).toBeNull()
  })

  it('o detalhe mostra "QR / impresso" no selo e na linha Origem', () => {
    render(
      <LinkDetail
        link={{
          id: 'link-1', code: 'abc', slug: null, title: 'T', destination_url: 'https://example.com/a',
          source_type: 'print', tags: [], active: true, redirect_type: 302, expires_at: null,
          total_clicks: 0, unique_visitors: 0, last_clicked_at: null,
          created_at: '2025-01-15T13:00:00+00:00', utm_id: null, pass_click_ids: true,
          activates_at: null, health_checked_at: null, launched_at: null,
          health_status: null,
        }}
        dailyClicks={[]}
        topCountry={null}
        linkId="link-1"
        shortUrl="https://go.example.com/abc"
        qrCards={[]}
      />,
    )
    expect(screen.getAllByText('QR / impresso')).toHaveLength(2)
    expect(screen.queryByText('print')).toBeNull()
  })

  it('o CSV exporta a origem como QR, não como Manual', async () => {
    db.list = [{ ...ROW, source_type: 'print', created_at: '2025-01-15T13:00:00+00:00' }]
    const result = await exportAnalyticsCsv()
    if (!result.ok) throw new Error(result.error)
    const [header, row] = result.csv.trim().split(/\r?\n/)
    const coluna = header!.split(',').indexOf('Origem')
    expect(coluna).toBeGreaterThan(-1)
    expect(row!.split(',')[coluna]).toContain('QR')
    expect(row).not.toContain('Manual')
  })
})

describe('modal "Novo link"', () => {
  const noModal = async (source: string) => {
    render(<CreateLinkModal open onClose={vi.fn()} onSubmit={createLink} />)
    fireEvent.change(screen.getByPlaceholderText(/https:/i), { target: { value: 'https://example.com/m' } })
    fireEvent.click(screen.getByRole('button', { name: source }))
    fireEvent.click(screen.getByRole('button', { name: /criar/i }))
    await waitFor(() => expect(db.inserted).not.toBeNull())
    return db.inserted as Record<string, unknown>
  }

  it('sem `active` nem `click_limit` no pedido, grava ativo e sem limite', async () => {
    expect(await noModal('Social')).toMatchObject({ source_type: 'social', active: true, click_limit: null })
  })

  it('"QR / impresso" grava `print` e volta a aparecer como `qr`', async () => {
    expect(await noModal('QR / impresso')).toMatchObject({ source_type: 'print' })
    expect(toSourceId('print')).toBe('qr')
    expect(toSourceId('ab_test')).toBe('manual')
  })
})

describe('esvaziar campos', () => {
  it('título, tags e UTM apagados gravam vazio', async () => {
    await openEdit()
    type('title', '')
    for (const id of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id']) {
      type(id, '')
    }
    fireEvent.click(screen.getByRole('button', { name: 'Remove tag a' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove tag b' }))
    expect(await save()).toMatchObject({
      title: null, tags: [],
      utm_source: null, utm_medium: null, utm_campaign: null,
      utm_term: null, utm_content: null, utm_id: null,
    })
  })

  it('campo que não veio no pedido fica intocado', async () => {
    await updateLink('link-1', { destination_url: 'https://example.com/c' })
    expect(Object.keys(db.updated as object).sort()).toEqual(['destination_url', 'updated_at'])
  })
})

describe('tipo de origem', () => {
  // Valores do enum link_source_type, direto dos tipos gerados do banco.
  it.each([...Constants.public.Enums.link_source_type])('salva %s sem mudar o tipo', async (source_type) => {
    db.row = { ...ROW, source_type }
    await openEdit()
    expect(await save()).toMatchObject({ source_type })
  })
})
