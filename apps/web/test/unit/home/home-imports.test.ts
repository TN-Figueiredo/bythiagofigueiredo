import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { execSync } from 'node:child_process'

const file = resolve(__dirname, '../../../src/app/(public)/components/home/home-page.tsx')
const src = readFileSync(file, 'utf8')

/** Nomes importados de caminhos que contêm `lib/home/`. */
function homeLibImports(code: string): string[] {
  const out: string[] = []
  const re = /import\s*\{([^}]*)\}\s*from\s*['"]([^'"]*lib\/home\/[^'"]*)['"]/g
  let m: RegExpExecArray | null
  while ((m = re.exec(code))) {
    for (const part of m[1].split(',')) {
      const n = part.trim().split(/\s+as\s+/)[0]
      if (n && !n.startsWith('type ')) out.push(n)
    }
  }
  return out
}

const ALLOWED = [
  'getFeaturedPost', 'getLatestPosts', 'getHomeChannels', 'getWeeklyPick', 'getHomeVideos',
  'getHomeInstagram', 'getHomeNewsletters', 'getLatestPublicEdition',
  // puros (sem banco), fora da lista de leitores
  'pickPrimaryNewsletter', 'guardReader', 'selectBlogPosts', 'selectYouTubeVideos', 'selectInstagramPosts',
]
const FORBIDDEN = [
  'getSubscriberCount', 'getMostReadPosts', 'getTopTags', 'getPostsByTag', 'getPostCount',
  'getVideoCount', 'getTagGroups', 'getNewslettersForLocale',
]

describe('home-page.tsx: imports de lib/home', () => {
  const names = homeLibImports(src)
  it('há imports de lib/home', () => expect(names.length).toBeGreaterThan(0))
  it('só nomes da lista fechada', () => {
    for (const n of names) expect(ALLOWED, n).toContain(n)
  })
  it('nenhum leitor proibido', () => {
    for (const f of FORBIDDEN) expect(src, f).not.toMatch(new RegExp(`\\b${f}\\b`))
  })
  it('getLatestPublicEdition vem de last-letter e getHomeInstagram de instagram', () => {
    expect(src).toMatch(/getLatestPublicEdition[^}]*\}\s*from\s*['"][^'"]*lib\/home\/last-letter['"]/)
    expect(src).toMatch(/getHomeInstagram[^}]*\}\s*from\s*['"][^'"]*lib\/home\/instagram['"]/)
  })
  it('sem InstagramFeed nem BookmarkPlaceholder', () => {
    expect(src).not.toMatch(/InstagramFeed|BookmarkPlaceholder/)
  })
  it('home.css é importado pela página', () => {
    expect(src).toMatch(/import\s+['"]\.\/home\.css['"]/)
  })
  it('getInstagramPosts não existe em apps/web (fora node_modules/.next)', () => {
    const root = resolve(__dirname, '../../..')
    let out = ''
    try {
      out = execSync(`grep -rln getInstagramPosts src lib app test 2>/dev/null | grep -v home-imports.test || true`, { cwd: root, encoding: 'utf8' })
    } catch { /* grep sem achado */ }
    expect(out.trim()).toBe('')
  })
})
