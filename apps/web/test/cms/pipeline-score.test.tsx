/** content_pipeline.validation_score é jsonb com objeto; lista e hub do blog mostram o número calculado. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react'
import { computeValidationScore } from '@/lib/pipeline/validation'

let rows: Record<string, unknown>[] = []

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }))
vi.mock('@tn-figueiredo/cms-ui/client', () => ({ CmsTopbar: () => null }))
vi.mock('@/lib/cms/require-cms-page', () => ({ requireCmsPage: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({ getSiteContext: vi.fn().mockResolvedValue({ siteId: 's1' }) }))
vi.mock('@/lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({
    from: (table: string) => {
      let columns: string[] = []
      const query: unknown = new Proxy({}, {
        get: (_, prop) => {
          if (prop === 'then') {
            // devolve só as colunas pedidas, como o PostgREST
            const data = table !== 'content_pipeline' ? [] : rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => columns.includes(k))))
            return (resolve: (v: unknown) => void) => resolve({ data, error: null })
          }
          return (arg: unknown) => {
            if (prop === 'select') columns = String(arg).replace(/\w+:\w+![\s\S]*/, '').split(',').map((c) => c.trim())
            return query
          }
        },
      })
      return query
    },
  }),
}))

import PipelineListPage from '@/app/cms/(authed)/pipeline/list/page'
import { fetchPipelineData } from '@/app/cms/(authed)/blog/_hub/hub-queries'

const base = {
  id: 'i1', code: 'A-1', title_pt: 'Título', title_en: null, format: 'video', stage: 'draft', priority: 1,
  language: 'pt-br', updated_at: '2026-01-01T00:00:00Z', created_at: '2026-01-01T00:00:00Z',
  hook: 'gancho', synopsis: null, body_content: null, tags: [], production_checklist: [], format_metadata: {}, sections: null,
}
// formato gravado por advanceItem (services/items.ts)
const storedObject = computeValidationScore({ ...base, format: 'video' })
const STORED: [string, unknown][] = [['objeto', storedObject], ['vazio', {}], ['nulo', null], ['número antigo', 91]]

beforeEach(() => cleanup())

describe('/cms/pipeline/list', () => {
  it.each(STORED)('validation_score %s: mostra a nota calculada', async (_, stored) => {
    rows = [{ ...base, validation_score: stored }]
    render(await PipelineListPage())
    expect(screen.getByRole('meter').getAttribute('aria-valuenow')).toBe('35') // título 20 + gancho 15
  })

  it('não manda o conteúdo do item para o cliente', async () => {
    rows = [{ ...base, validation_score: {} }]
    expect(JSON.stringify(await PipelineListPage())).not.toContain('gancho')
  })

  it('ordena por nota', async () => {
    rows = [
      { ...base, id: 'lo', code: 'LO', hook: null, validation_score: storedObject },
      { ...base, id: 'hi', code: 'HI', body_content: 'texto', validation_score: {} },
      { ...base, id: 'mid', code: 'MID', validation_score: null },
    ]
    render(await PipelineListPage())
    const codes = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getByRole('link').textContent)
    fireEvent.click(screen.getByText('VVS'))
    expect(codes()).toEqual(['HI', 'MID', 'LO'])
    fireEvent.click(screen.getByText(/VVS/, { selector: 'th' }))
    expect(codes()).toEqual(['LO', 'MID', 'HI'])
  })
})

describe('hub do blog', () => {
  const blog = { ...base, format: 'blog_post' }

  it.each(STORED)('validation_score %s: o cartão recebe a nota calculada', async (_, stored) => {
    rows = [{ ...blog, validation_score: stored }]
    const [item] = await fetchPipelineData('s1')
    expect(item?.validation_score).toBe(22) // título 12 + gancho 10
  })

  it('conta sinopse e sections, como a tela do item', async () => {
    const section = (content: Record<string, unknown>) => ({ rev: 1, content, source: 'x', edited: false, updated_at: '' })
    rows = [{ ...blog, synopsis: 'resumo', sections: { draft_pt: section({ slug: 'a', excerpt: 'b' }) }, validation_score: storedObject }]
    const [item] = await fetchPipelineData('s1')
    expect(item?.validation_score).toBe(40) // 22 + sinopse 8 + slug 5 + excerpt 5
  })
})
