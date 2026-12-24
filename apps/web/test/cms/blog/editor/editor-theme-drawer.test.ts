// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(
  join(__dirname, '../../../../src/app/cms/(authed)/blog/[id]/edit/editor-theme.css'),
  'utf8',
)

describe('editor do blog: painel de detalhes e a barra inferior do CMS', () => {
  // A barra do CmsShell é fixa, h-14, só abaixo de 768px, e fica por cima do drawer.
  it('o conteúdo rolável ganha folga da altura da barra, só no celular', () => {
    expect(css).toMatch(
      /@media \(max-width: 767\.98px\) \{\s*\.blog-editor \.drawer-body \{ padding-bottom: calc\(16px \+ 3\.5rem \+ env\(safe-area-inset-bottom\)\); \}\s*\}/,
    )
  })
})
