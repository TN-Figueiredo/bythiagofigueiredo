import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { EditorState } from '@/app/cms/(authed)/blog/[id]/edit/types'

/* SEO vazio no banco continua vazio: a tela herda o título/resumo, sem gravar. */

let fromMap: Record<string, unknown> = {}
function makeChain(data: unknown) {
  const res = { data, error: null }
  const chain = {
    select: () => chain,
    eq: () => chain,
    order: () => chain,
    single: () => Promise.resolve(res),
    maybeSingle: () => Promise.resolve(res),
    then: (resolve: (v: typeof res) => void) => Promise.resolve(res).then(resolve),
  }
  return chain
}

vi.mock('@/lib/cms/site-context', () => ({
  getSiteContext: vi.fn().mockResolvedValue({ siteId: 's1', orgId: 'o1', defaultLocale: 'pt-BR' }),
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: () => Promise.resolve({ ok: true, user: { id: 'u1' } }),
}))
vi.mock('@/lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({ from: (t: string) => makeChain(fromMap[t] ?? null) }),
}))
vi.mock('@/lib/pipeline/blog-link', () => ({
  getPipelineItemForPost: vi.fn().mockResolvedValue(null),
}))
vi.mock('@/app/cms/(authed)/blog/[id]/edit/editor-client', () => ({
  EditorClient: () => null,
}))

let screenState: EditorState
vi.mock('@/app/cms/(authed)/blog/[id]/edit/context', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/app/cms/(authed)/blog/[id]/edit/context')>()),
  useEditorState: () => screenState,
  useEditorDispatch: () => vi.fn(),
  useEditorVersion: () => screenState.content[screenState.activeLang],
}))

import BlogEditorPage from '@/app/cms/(authed)/blog/[id]/edit/page'
import { buildSnapshot, buildSavePayload } from '@/app/cms/(authed)/blog/[id]/edit/context'
import { editorReducer } from '@/app/cms/(authed)/blog/[id]/edit/reducer'
import { StageSeo } from '@/app/cms/(authed)/blog/[id]/edit/stages/stage-seo'

const tx = (over: Record<string, unknown> = {}) => ({
  locale: 'pt-BR',
  title: 'Meu 21625',
  slug: 'meu-21625',
  excerpt: 'Resumo inicial',
  content_json: null,
  content_html: null,
  meta_title: null,
  meta_description: null,
  og_image_url: null,
  reading_time_min: 1,
  key_points: [],
  notes: [],
  ...over,
})

async function load(translations: unknown[]): Promise<EditorState> {
  fromMap = {
    blog_posts: { id: 'p1', site_id: 's1', status: 'draft', cover_image_url: null, category: null, tag_id: null },
    blog_translations: translations,
    blog_tags: [],
    post_hashtags: [],
  }
  const el = (await BlogEditorPage({ params: Promise.resolve({ id: 'p1' }) })) as unknown as {
    props: { initialState: EditorState }
  }
  return el.props.initialState
}

const payloadOf = (s: EditorState) => buildSavePayload(buildSnapshot(s))

describe('SEO herdado do título e do resumo', () => {
  it('vazio no banco continua vazio ao salvar depois de mudar o título e o resumo', async () => {
    let state = await load([tx()])
    state = editorReducer(state, { type: 'SET_TITLE', title: 'Meu 21625 post sobre X' })
    state = editorReducer(state, { type: 'SET_EXCERPT', excerpt: 'Resumo novo' })
    expect(payloadOf(state).meta_title).toBeNull()
    expect(payloadOf(state).meta_description).toBeNull()
  })

  it('o outro idioma também não recebe o título como título de SEO', async () => {
    const state = await load([tx(), tx({ locale: 'en', title: 'Mine', slug: 'mine' })])
    const other = state.activeLang === 'pt' ? 'en' : 'pt'
    expect(state.content[other]?.metaTitle).toBe('')
    expect(state.content[other]?.metaDesc).toBe('')
  })

  it('escrito à mão grava e não acompanha; apagado à mão volta a gravar vazio', async () => {
    let state = await load([tx()])
    state = editorReducer(state, { type: 'SET_FIELD', field: 'metaTitle', value: 'SEO à mão' })
    state = editorReducer(state, { type: 'SET_TITLE', title: 'Outro título' })
    expect(payloadOf(state).meta_title).toBe('SEO à mão')
    state = editorReducer(state, { type: 'SET_FIELD', field: 'metaTitle', value: '' })
    expect(payloadOf(state).meta_title).toBeNull()
  })

  it('valor antigo já gravado não é reescrito', async () => {
    let state = await load([tx({ meta_title: 'Congelado', meta_description: 'Velha' })])
    state = editorReducer(state, { type: 'SET_TITLE', title: 'Outro título' })
    expect(payloadOf(state).meta_title).toBe('Congelado')
    expect(payloadOf(state).meta_description).toBe('Velha')
  })

  it('a aba SEO mostra o título e o resumo atuais como valor herdado', async () => {
    screenState = { ...(await load([tx()])), activeStage: 'seo' }
    screenState = editorReducer(screenState, { type: 'SET_TITLE', title: 'Meu 21625 post sobre X' })
    render(<StageSeo />)
    const title = screen.getByLabelText(/meta t[ií]tulo/i) as HTMLInputElement
    const desc = screen.getByLabelText(/meta descri[cç][aã]o/i) as HTMLTextAreaElement
    expect(title.value).toBe('')
    expect(title.placeholder).toBe('Meu 21625 post sobre X')
    expect(desc.placeholder).toBe('Resumo inicial')
    const counter = screen.getByTestId('meta-title-counter').textContent
    expect(counter).toContain('22 chars')
    expect(counter).toContain('herdado do título')
    expect(screen.getByTestId('meta-desc-counter').textContent).toContain('herdado do resumo')
  })
})
