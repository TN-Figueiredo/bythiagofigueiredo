// @vitest-environment node
// Toda página das áreas internas confere o papel antes de ler. O layout não basta: a página é renderizada por conta própria.
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'

const APP = join(__dirname, '..', '..', 'src', 'app')
const CMS = 'cms/(authed)'
const ADMIN = 'admin/(authed)'

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, e.name)
    if (e.isDirectory()) walk(full, out)
    else if (/\.tsx?$/.test(e.name)) out.push(full)
  }
  return out
}
const read = (rel: string) => readFileSync(join(APP, rel), 'utf8')
const pagesOf = (area: string) =>
  walk(join(APP, area))
    .map((f) => relative(APP, f))
    .filter((f) => /\/(page|layout)\.tsx$/.test(f))

const OBS = `${CMS}/youtube/competitors`
/** Sem guarda no próprio arquivo, com o motivo. `delegado` é o arquivo que confere, e o teste o abre. */
const EXCECOES: Record<string, { motivo: string; delegado?: string }> = {
  [`${CMS}/layout.tsx`]: { motivo: 'é a própria regra de papel da área' },
  [`${CMS}/analytics/fans/page.tsx`]: { motivo: 'só redireciona' },
  [`${CMS}/settings/instagram/page.tsx`]: { motivo: 'só redireciona' },
  [`${CMS}/newsletters/subscribers/page.tsx`]: { motivo: 'só redireciona' },
  [`${CMS}/newsletters/preview/confirm/[state]/page.tsx`]: { motivo: 'prévia com dados fixos' },
  [`${CMS}/newsletters/preview/unsubscribe/[state]/page.tsx`]: { motivo: 'prévia com dados fixos' },
  [`${CMS}/links/settings/page.tsx`]: { motivo: 'componente de cliente; as actions conferem' },
  [`${CMS}/links/[id]/qr/layout.tsx`]: { motivo: 'só estilo' },
  [`${CMS}/social/layout.tsx`]: { motivo: 'só moldura' },
  [`${CMS}/social/[id]/og/page.tsx`]: { motivo: 'texto fixo' },
  [`${CMS}/contacts/[id]/page.tsx`]: { motivo: 'confere can_admin_site e redireciona antes de ler' },
  [`${CMS}/conectar-ia/page.tsx`]: { motivo: 'confere sessão e a liberação da própria pessoa antes de mostrar algo' },
  [`${CMS}/youtube/ab-lab/[testId]/page.tsx`]: { motivo: 'a leitura confere edição', delegado: `${CMS}/youtube/ab-lab/queries.ts` },
  [`${OBS}/layout.tsx`]: { motivo: 'só folhas de estilo' },
  [`${OBS}/page.tsx`]: { motivo: 'montarCanais abre pela guarda', delegado: `${OBS}/_chrome/page-data.ts` },
  [`${OBS}/arquivo/page.tsx`]: { motivo: 'montarArquivo abre pela guarda', delegado: `${OBS}/_chrome/page-data.ts` },
  [`${OBS}/canal/[id]/page.tsx`]: { motivo: 'montarCanal abre pela guarda', delegado: `${OBS}/_chrome/page-data.ts` },
  [`${OBS}/comparar/page.tsx`]: { motivo: 'montarComparar abre pela guarda', delegado: `${OBS}/_chrome/page-data.ts` },
  [`${OBS}/insights/page.tsx`]: { motivo: 'montarInsights abre pela guarda', delegado: `${OBS}/_chrome/page-data.ts` },
  [`${OBS}/mudancas/page.tsx`]: { motivo: 'montarMudancas abre pela guarda', delegado: `${OBS}/_chrome/page-data.ts` },
  [`${OBS}/outliers/page.tsx`]: { motivo: 'montarOutliers abre pela guarda', delegado: `${OBS}/_chrome/page-data.ts` },
  [`${OBS}/video/[id]/page.tsx`]: { motivo: 'abre por openObservatoryPage', delegado: `${OBS}/_chrome/page-data.ts` },
  [`${OBS}/saiu/page.tsx`]: { motivo: 'montarFila confere edição antes de ler', delegado: `${OBS}/_saiu/dados.ts` },
  [`${ADMIN}/page.tsx`]: { motivo: 'texto fixo' },
}

/** `const x = await requireSiteScope(...)` seguido do uso de `x.ok`. */
function confereSiteScope(src: string): boolean {
  return [...src.matchAll(/const (\w+) = await requireSiteScope\(/g)].some((m) => src.includes(`${m[1]}.ok`))
}
function confere(rel: string, src: string): boolean {
  if (rel.startsWith(ADMIN)) return /await (requireArea|requireOrgAdmin)\(/.test(src) || (src.includes('is_org_admin') && src.includes('redirect('))
  return src.includes('await requireCmsPage(') || confereSiteScope(src)
}

describe('guarda das páginas internas', () => {
  const pages = [...pagesOf(CMS), ...pagesOf(ADMIN)]

  it('acha as páginas', () => {
    expect(pages.length).toBeGreaterThan(90)
  })

  it('toda página confere o papel ou está na lista curta', () => {
    expect(pages.filter((p) => !(p in EXCECOES) && !confere(p, read(p)))).toEqual([])
  })

  it('a lista não guarda entrada velha, e o delegado confere', () => {
    for (const [rel, { delegado }] of Object.entries(EXCECOES)) {
      expect(existsSync(join(APP, rel)), rel).toBe(true)
      if (delegado) expect(confereSiteScope(read(delegado)), delegado).toBe(true)
    }
  })

  it('o helper vem antes do cliente de serviço', () => {
    const fora = pages.filter((p) => {
      const src = read(p)
      const corpo = src.slice(src.search(/export default (async )?function/))
      // guarda só em generateMetadata: coberta no teste seguinte
      if (!corpo.includes('await requireCmsPage(')) return src.includes('await requireCmsPage(') && corpo.includes('getSupabaseServiceClient()')
      const guarda = corpo.indexOf('await requireCmsPage(')
      const leitura = corpo.indexOf('getSupabaseServiceClient()')
      return guarda < 0 || (leitura >= 0 && leitura < guarda)
    })
    expect(fora).toEqual([])
  })

  it('generateMetadata que lê direto do banco confere antes', () => {
    const fora = pages.filter((p) => {
      const src = read(p)
      const ini = src.indexOf('function generateMetadata')
      if (ini < 0) return false
      const corpo = src.slice(ini, src.indexOf('\n}', ini))
      const leitura = corpo.indexOf('getSupabaseServiceClient()')
      const guarda = corpo.indexOf('await requireCmsPage(')
      return leitura >= 0 && (guarda < 0 || guarda > leitura)
    })
    expect(fora).toEqual([])
  })

  it('ninguém descarta o resultado da guarda', () => {
    const solta = /(?:^|[;{}])[ \t]*await requireSite(?:Admin)?Scope\(/m
    expect(walk(APP).filter((f) => solta.test(readFileSync(f, 'utf8'))).map((f) => relative(APP, f))).toEqual([])
  })
})
