import { describe, it, expect } from 'vitest'
import { buildInitialState, editorReducer } from '@/app/cms/(authed)/blog/[id]/edit/reducer'
import type { ServerData } from '@/app/cms/(authed)/blog/[id]/edit/reducer'
import type { EditorState } from '@/app/cms/(authed)/blog/[id]/edit/types'

// Rascunho nunca publicado e sem edição manual: o endereço acompanha o título, mantendo o
// sufixo do servidor (é ele que evita repetido).

const TS = '-1700000000000'

function open(over: Partial<ServerData> = {}): EditorState {
  return buildInitialState({
    postId: 'p1', code: 'tg-01', siteId: 's1', siteTimezone: 'America/Sao_Paulo', locale: 'pt-BR',
    status: 'draft', title: 'Meu', slug: `meu${TS}`, excerpt: '', contentJson: null, contentHtml: null,
    coverImageUrl: null, metaTitle: '', metaDesc: '', ogImageUrl: null, keyPoints: [], pullQuote: '',
    notes: [], colophon: '', coverPrompt: '', previousPostId: null, continuesInNext: false,
    hashtags: [], tags: [], hook: '', synopsis: '', plevel: '', history: [], category: null,
    tagId: null, categories: [], ...over,
  } as ServerData)
}
const type = (s: EditorState, title: string) => editorReducer(s, { type: 'SET_TITLE', title })
const slug = (s: EditorState) => s.content[s.activeLang]!.slug

describe('blog/[id]: endereço segue o título', () => {
  it('rascunho reaberto segue, com o sufixo do servidor', () => {
    expect(slug(type(open(), 'Meu post sobre X'))).toBe(`meu-post-sobre-x${TS}`)
  })

  it('título apagado e reescrito mantém o sufixo; vazio mantém o endereço', () => {
    const empty = type(open(), '')
    expect(slug(empty)).toBe(`meu${TS}`)
    expect(slug(type(type(empty, '!'), 'Outro'))).toBe(`outro${TS}`)
  })

  it('dois posts de mesmo título ficam com endereços diferentes', () => {
    const a = type(open(), 'Igual')
    const b = type(open({ slug: 'meu-1800000000000' }), 'Igual')
    expect(slug(a)).not.toBe(slug(b))
  })

  it('apóstrofo e título longo são reconhecidos como derivados', () => {
    expect(slug(type(open({ title: "Don't", slug: `don-t${TS}` }), 'Go'))).toBe(`go${TS}`)
    const long = 'a'.repeat(90)
    expect(slug(type(open({ title: long, slug: `${'a'.repeat(80)}${TS}` }), 'Go'))).toBe(`go${TS}`)
  })

  it.each([
    ['editado à mão', { slug: 'do-meu-jeito' }],
    ['publicado', { status: 'published' }],
    ['agendado', { status: 'scheduled' }],
    ['na fila', { status: 'queued' }],
    ['com publishedAt', { publishedAt: '2026-01-01T00:00:00Z' }],
  ] as Array<[string, Partial<ServerData>]>)('%s não muda sozinho', (_name, over) => {
    const s = open(over)
    expect(slug(type(s, 'Outro título'))).toBe(slug(s))
  })

  it('publicado ou agendado nesta tela deixa de seguir', () => {
    for (const action of [
      { type: 'PUBLISH' } as const,
      { type: 'STATUS_CONFIRMED', status: 'scheduled' } as const,
    ]) {
      const s = editorReducer(open(), action)
      expect(slug(type(s, 'Outro'))).toBe(`meu${TS}`)
    }
  })

  it('edição manual na tela para de seguir; regenerar volta a seguir', () => {
    const manual = editorReducer(open(), { type: 'SET_SLUG', slug: 'x' })
    expect(slug(type(manual, 'Outro'))).toBe('x')
    const back = editorReducer(manual, { type: 'SET_SLUG', slug: 'meu', touched: false })
    expect(slug(back)).toBe(`meu${TS}`)
    expect(slug(type(back, 'Outro'))).toBe(`outro${TS}`)
  })

  it('idioma secundário novo segue a mesma regra, com o sufixo do post', () => {
    const en = editorReducer(open(), { type: 'ADD_VERSION', lang: 'en' })
    expect(slug(type(en, 'My post'))).toBe(`my-post${TS}`)
  })

  it('idioma secundário do servidor: segue, salvo se editado à mão', () => {
    const sib = (s: string) => ({
      locale: 'en', title: 'My', slug: s, excerpt: '', contentJson: null, contentHtml: null,
      coverImageUrl: null, coverReady: false, metaTitle: '', metaDesc: '', ogImageUrl: null,
      published: false, publishedAt: null, updatedAt: null,
    })
    const en = (s: string) => editorReducer(open({ siblings: [sib(s)] }), { type: 'SET_LANG', lang: 'en' })
    expect(slug(type(en('my'), 'My post'))).toBe(`my-post${TS}`)
    expect(slug(type(en('custom'), 'My post'))).toBe('custom')
  })
})
