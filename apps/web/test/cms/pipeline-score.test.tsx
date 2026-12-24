/** content_pipeline.validation_score é jsonb com objeto; lista e hub do blog mostram o número calculado. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react'
import { computeValidationScore } from '@/lib/pipeline/validation'

let rows: Record<string, unknown>[] = []

/** 'col' ou 'alias:col->a->b', como o PostgREST devolve. */
function readColumn(row: Record<string, unknown>, column: string): [string, unknown] {
  const [alias, path = alias] = column.split(':') as [string, string?]
  const value = path.split('->').reduce<unknown>((v, k) => (v as Record<string, unknown> | null | undefined)?.[k] ?? null, row)
  return [alias, value]
}

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }))
vi.mock('@tn-figueiredo/cms-ui/client', () => ({ CmsTopbar: () => null }))
vi.mock('next/navigation', () => ({ notFound: vi.fn(), redirect: vi.fn() }))
let boardItems: { id: string; validation_score: number }[] = []
vi.mock('@/app/cms/(authed)/pipeline/_components/pipeline-board', () => ({
  PipelineBoard: ({ items }: { items: typeof boardItems }) => {
    boardItems = items
    return null
  },
}))
vi.mock('@/lib/cms/require-cms-page', () => ({ requireCmsPage: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({ getSiteContext: vi.fn().mockResolvedValue({ siteId: 's1' }) }))
vi.mock('@/lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({
    from: (table: string) => {
      let columns: string[] = []
      let single = false
      const query: unknown = new Proxy({}, {
        get: (_, prop) => {
          if (prop === 'then') {
            // devolve só as colunas pedidas, como o PostgREST
            const data = table !== 'content_pipeline' ? [] : rows.map((r) => Object.fromEntries(columns.map((c) => readColumn(r, c))))
            return (resolve: (v: unknown) => void) => resolve({ data: single ? data[0] ?? null : data, error: null })
          }
          return (arg: unknown) => {
            if (prop === 'single') single = true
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
import FormatBoardPage from '@/app/cms/(authed)/pipeline/[format]/page'
import { FORMATS, type Format } from '@/lib/pipeline/schemas'
import { loadPipelineItemDetail } from '@/lib/pipeline/load-pipeline-detail'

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

const section = (content: Record<string, unknown>) => ({ rev: 1, content, source: 'x', edited: false, updated_at: '' })
const cover = { image_url: 'https://example.com/c.webp' }
// cheia e torta: a torta tem metade dos campos em cada idioma, para um caminho ou idioma trocado mudar a nota
const FIXTURES = {
  cheia: {
    ...base, title_en: 'Title', synopsis: 'resumo', body_content: 'texto', tags: ['a'],
    production_checklist: [{ label: 'a', done: true }],
    sections: {
      draft_pt: section({ slug: 'a', excerpt: 'b' }), draft_en: section({ slug: 'c', excerpt: 'd' }),
      seo_pt: section({ meta_title: 't', meta_description: 'd' }), seo_en: section({ meta_title: 't', meta_description: 'd' }),
      images_shared: section({ cover }),
    },
  },
  torta: {
    ...base, title_pt: null, title_en: 'Title', synopsis: 'resumo',
    sections: {
      draft_pt: section({ slug: 'a' }), draft_en: section({ excerpt: 'd' }),
      seo_pt: section({ meta_title: 't' }), seo_en: section({ meta_title: 't', meta_description: 'd' }),
      images_shared: section({ cover }),
    },
  },
}
// meta_title só em inglês: seo_pt_title lendo o caminho do inglês (ou o inverso) muda a nota
const semTituloPt = {
  ...FIXTURES.cheia,
  sections: { ...FIXTURES.cheia.sections, seo_pt: section({ meta_description: 'd' }) },
}
const PARIDADE = { ...FIXTURES, semTituloPt }
type Row = (typeof PARIDADE)[keyof typeof PARIDADE]
/** A conta da tela do item, com a linha inteira. */
const fullScore = (row: Row, format: Format, language: string) =>
  computeValidationScore({ ...row, format, language }).overall
const CASES = FORMATS.flatMap((format) => ['pt-br', 'en', 'both'].flatMap((language) =>
  (['cheia', 'torta', 'semTituloPt'] as const).map((name) => [format, language, name] as const)))

describe('leitura leve dá a nota da linha inteira', () => {
  it.each(CASES)('%s %s %s: lista', async (format, language, name) => {
    rows = [{ ...PARIDADE[name], format, language }]
    render(await PipelineListPage())
    expect(screen.getByRole('meter').getAttribute('aria-valuenow')).toBe(String(fullScore(PARIDADE[name], format, language)))
  })

  it.each(CASES.filter(([format]) => format === 'blog_post'))('%s %s %s: hub', async (format, language, name) => {
    rows = [{ ...PARIDADE[name], format, language }]
    const [item] = await fetchPipelineData('s1')
    expect(item?.validation_score).toBe(fullScore(PARIDADE[name], format, language))
  })

  it.each(CASES.filter(([format]) => format !== 'blog_post'))('%s %s %s: quadro', async (format, language, name) => {
    rows = [{ ...PARIDADE[name], format, language }]
    boardItems = []
    render(await FormatBoardPage({ params: Promise.resolve({ format }), searchParams: Promise.resolve({}) }))
    expect(boardItems[0]?.validation_score).toBe(fullScore(PARIDADE[name], format, language))
  })
})

describe('checklist que não é lista', () => {
  it('chega à tela do item como lista vazia', async () => {
    rows = [{ ...base, production_checklist: {} }]
    const { item } = await loadPipelineItemDetail('i1', 's1')
    expect(item.production_checklist).toEqual([])
  })

  it('não derruba a lista', async () => {
    rows = [{ ...base, production_checklist: {} }]
    render(await PipelineListPage())
    expect(screen.getByRole('meter').getAttribute('aria-valuenow')).toBe('35')
  })

  it('não derruba o hub', async () => {
    rows = [{ ...base, format: 'blog_post', production_checklist: {} }]
    const [item] = await fetchPipelineData('s1')
    expect(item?.validation_score).toBe(22)
  })
})
