// @vitest-environment node
/**
 * A nota que lista, quadro e hub calculam com a leitura leve é a da linha inteira, com linhas reais:
 * os valores de `sections->...` vêm do PostgREST, não de um mock.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import type { ReactElement, ReactNode } from 'react'
import { skipIfNoLocalDb } from '../helpers/db-skip'
import { clienteServico, seedSite } from '../helpers/db-seed'
import { apagarSitesDeTeste } from '../helpers/limpa-cena'
import { scoreFromRow, type ScorableRow } from '@/lib/pipeline/validation'

let siteId = ''

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock('next/navigation', () => ({ notFound: vi.fn(), redirect: vi.fn() }))
vi.mock('@tn-figueiredo/cms-ui/client', () => ({ CmsTopbar: () => null }))
vi.mock('@/app/cms/(authed)/pipeline/_components/pipeline-list-table', () => ({ PipelineListTable: () => null }))
vi.mock('@/app/cms/(authed)/pipeline/_components/pipeline-board', () => ({ PipelineBoard: () => null }))
vi.mock('@/lib/cms/require-cms-page', () => ({ requireCmsPage: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({ getSiteContext: async () => ({ siteId }) }))
vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: () => clienteServico() }))

import PipelineListPage from '@/app/cms/(authed)/pipeline/list/page'
import FormatBoardPage from '@/app/cms/(authed)/pipeline/[format]/page'
import { fetchPipelineData } from '@/app/cms/(authed)/blog/_hub/hub-queries'

type Scored = { id: string; validation_score: number }

/** As páginas são server components: os itens saem das props do elemento, sem renderizar. */
function itemsOf(node: ReactNode): Scored[] | undefined {
  if (Array.isArray(node)) return node.map(itemsOf).find(Boolean)
  const props = (node as ReactElement<{ items?: Scored[]; children?: ReactNode }> | null)?.props
  if (!props) return undefined
  return props.items ?? itemsOf(props.children)
}

const section = (content: Record<string, unknown>) => ({ rev: 1, content, source: 'x', edited: false, updated_at: '' })
const SECTIONS = {
  completas: {
    draft_pt: section({ slug: 'a', excerpt: 'b' }), draft_en: section({ slug: 'c', excerpt: 'd' }),
    seo_pt: section({ meta_title: 't', meta_description: 'd' }), seo_en: section({ meta_title: 't', meta_description: 'd' }),
    images_shared: section({ cover: { image_url: 'https://example.com/c.webp' } }),
  },
  // metade em cada idioma: caminho ou idioma trocado muda a nota
  parciais: {
    draft_pt: section({ slug: 'a' }), draft_en: section({ excerpt: 'd' }),
    seo_pt: section({ meta_description: 'd' }), seo_en: section({ meta_title: 't', meta_description: 'd' }),
  },
  vazias: {},
  nulas: null,
}
const FORMATOS = ['blog_post', 'video', 'newsletter', 'course'] as const
const IDIOMAS = ['pt-br', 'en'] as const
const TIPOS = Object.keys(SECTIONS) as (keyof typeof SECTIONS)[]
const CASOS = FORMATOS.flatMap((format) => IDIOMAS.flatMap((language) => TIPOS.map((tipo) => ({ format, language, tipo }))))
const chave = (format: string, language: string, tipo: string) => `${format} ${language} ${tipo}`

describe.skipIf(skipIfNoLocalDb())('nota do pipeline: leitura leve e linha inteira no banco local', () => {
  const ids = new Map<string, string>()
  const completa = new Map<string, number>()
  const leve = new Map<string, number>()
  const hub = new Map<string, number>()

  beforeAll(async () => {
    const db = clienteServico()
    siteId = (await seedSite(db)).siteId
    const { data, error } = await db.from('content_pipeline').insert(CASOS.map(({ format, language, tipo }, i) => ({
      site_id: siteId, code: `nota-${crypto.randomUUID()}`, format, language, stage: 'idea',
      title_pt: `Título ${i}`, title_en: `Title ${i}`, hook: 'gancho', synopsis: 'resumo', sections: SECTIONS[tipo],
    }))).select('id, format, language, code')
    if (error) throw error
    // o insert devolve na ordem enviada
    data.forEach((row, i) => ids.set(chave(CASOS[i]!.format, CASOS[i]!.language, CASOS[i]!.tipo), row.id as string))

    const inteiras = await db.from('content_pipeline').select('*').eq('site_id', siteId)
    if (inteiras.error) throw inteiras.error
    for (const row of inteiras.data) completa.set(row.id as string, scoreFromRow(row as unknown as ScorableRow))

    for (const item of itemsOf(await PipelineListPage()) ?? []) leve.set(item.id, item.validation_score)
    for (const item of await fetchPipelineData(siteId)) hub.set(item.id, item.validation_score as number)
    for (const format of FORMATOS.filter((f) => f !== 'blog_post')) {
      const page = await FormatBoardPage({ params: Promise.resolve({ format }), searchParams: Promise.resolve({}) })
      for (const item of itemsOf(page) ?? []) expect(item.validation_score).toBe(completa.get(item.id))
      expect(itemsOf(page)).toHaveLength(IDIOMAS.length * TIPOS.length)
    }
  }, 60_000)

  afterAll(async () => {
    if (!siteId) return
    const { error } = await clienteServico().from('content_pipeline').delete().eq('site_id', siteId)
    if (error) throw error
    await apagarSitesDeTeste('id = any($1::uuid[])', [[siteId]])
  })

  it.each(CASOS)('$format $language, sections $tipo: lista', ({ format, language, tipo }) => {
    const id = ids.get(chave(format, language, tipo))!
    expect(completa.get(id)).toBeGreaterThan(0)
    expect(leve.get(id)).toBe(completa.get(id))
  })

  it.each(CASOS.filter((c) => c.format === 'blog_post'))('$format $language, sections $tipo: hub', ({ format, language, tipo }) => {
    const id = ids.get(chave(format, language, tipo))!
    expect(hub.get(id)).toBe(completa.get(id))
  })

  // só o blog_post conta sections; nos outros formatos elas não mudam a nota
  it.each(FORMATOS.flatMap((format) => IDIOMAS.map((language) => ({ format, language }))))('$format $language: completas contra vazias e nulas', ({ format, language }) => {
    const nota = (tipo: string) => leve.get(ids.get(chave(format, language, tipo))!)!
    for (const sem of ['vazias', 'nulas']) {
      if (format === 'blog_post') expect(nota('completas')).toBeGreaterThan(nota(sem))
      else expect(nota('completas')).toBe(nota(sem))
    }
  })
})
