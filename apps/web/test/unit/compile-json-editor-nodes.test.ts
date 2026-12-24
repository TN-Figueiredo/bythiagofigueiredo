// @vitest-environment node
import { describe, it, expect } from 'vitest'
import DOMPurify from 'isomorphic-dompurify'
import type { JSONContent } from '@tiptap/core'
import { compileJsonContent } from '@/lib/cms/compile-json'

const doc = (...content: JSONContent[]): JSONContent => ({ type: 'doc', content })
const text = (t: string): JSONContent => ({ type: 'text', text: t })
const img = (attrs: Record<string, unknown>): JSONContent => ({ type: 'blogImage', attrs })
const html = async (...n: JSONContent[]) => (await compileJsonContent(doc(...n))).html

describe('compileJsonContent — nós do editor do blog', () => {
  it('blogImage sai com src, alt e legenda', async () => {
    const out = await html(img({ src: 'https://cdn.example.com/g.jpg', alt: 'Um gato', caption: 'Na janela' }))
    expect(out).toContain('<img src="https://cdn.example.com/g.jpg" alt="Um gato"')
    expect(out).toContain('<figcaption class="pb-figcaption">Na janela</figcaption>')
  })

  it('blogImage sem src não gera nada', async () => {
    expect(await html(img({ src: null, alt: 'x' }))).toBe('')
  })

  it('blogImage ganha o mesmo espaçamento de image', async () => {
    const p: JSONContent = { type: 'paragraph', content: [text('a')] }
    expect(await html(p, img({ src: '/a.jpg' }))).toContain('<div class="sp-md"><figure')
  })

  it('escapa alt e legenda', async () => {
    const out = await html(img({ src: '/a.jpg', alt: '"><script>x</script>', caption: '<b>oi</b>' }))
    expect(out).not.toContain('<script>')
    expect(out).not.toContain('<b>')
  })

  it.each(['https://e.com/a.jpg', 'http://e.com/a.jpg', '/uploads/a.jpg'])('src aceito: %s', async (src) => {
    expect(await html(img({ src }))).toContain(`src="${src}"`)
    expect(await html({ type: 'image', attrs: { src } })).toContain(`src="${src}"`)
  })

  it.each(['javascript:alert(1)', 'data:image/png;base64,AA', '//evil.com/a.jpg', '/\\evil.com/a.jpg', 'ftp://e.com/a.jpg'])(
    'src recusado: %s',
    async (src) => {
      expect(await html(img({ src }))).not.toContain('<img')
      expect(await html({ type: 'image', attrs: { src } })).not.toContain('<img')
    },
  )

  it('a imagem sobrevive ao sanitizador da página pública', async () => {
    const clean = DOMPurify.sanitize(await html(img({ src: 'https://e.com/a.jpg', alt: 'Um gato', caption: 'c' })))
    expect(clean).toContain('<figure class="pb-figure">')
    expect(clean).toContain('alt="Um gato"')
    expect(clean).toContain('src="https://e.com/a.jpg"')
    expect(clean).toContain('<figcaption')
  })

  it('mergeTag dentro de parágrafo não some', async () => {
    const out = await html({ type: 'paragraph', content: [text('Oi '), { type: 'mergeTag', attrs: { tag: 'first_name' } }] })
    expect(out).toContain('<span class="pb-merge-tag" data-tag="first_name">{{first_name}}</span>')
  })

  it('callout com mergeTag mantém o texto em volta', async () => {
    const out = await html({ type: 'callout', content: [text('antes '), { type: 'mergeTag', attrs: { tag: 'n' } }, text(' depois')] })
    expect(out).toContain('antes ')
    expect(out).toContain('{{n}}')
    expect(out).toContain(' depois')
  })

  it('playlistEmbed sai com o nome escapado; sem nome não gera nada', async () => {
    const out = await html({ type: 'playlistEmbed', attrs: { playlistName: 'A <b>', playlistSlug: 'a' } })
    expect(out).toContain('<div class="pb-playlist" data-playlist-slug="a"><p>A &lt;b&gt;</p></div>')
    expect(await html({ type: 'playlistEmbed', attrs: { playlistName: '' } })).toBe('')
  })
})
