// @vitest-environment node
// Toda página das áreas internas usa a guarda padrão.
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'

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
/** A fonte reimpressa pelo compilador, sem comentários: nome de guarda em comentário não conta. */
function semComentarios(src: string): string {
  const arvore = ts.createSourceFile('x.tsx', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  return ts.createPrinter({ removeComments: true }).printFile(arvore)
}
const read = (rel: string) => semComentarios(readFileSync(join(APP, rel), 'utf8'))
const pagesOf = (area: string) =>
  walk(join(APP, area))
    .map((f) => relative(APP, f))
    .filter((f) => /\/((page|layout)\.tsx|route\.ts)$/.test(f))

const OBS = `${CMS}/youtube/competitors`
/** Sem guarda no próprio arquivo, com o motivo. `delegado` é o arquivo que confere, e o teste o abre. */
const EXCECOES: Record<string, { motivo: string; delegado?: string; funcao?: string }> = {
  [`${CMS}/layout.tsx`]: { motivo: 'é a própria regra de papel da área' },
  [`${CMS}/analytics/fans/page.tsx`]: { motivo: 'só redireciona' },
  [`${CMS}/settings/instagram/page.tsx`]: { motivo: 'só redireciona' },
  [`${CMS}/newsletters/subscribers/page.tsx`]: { motivo: 'só redireciona' },
  [`${CMS}/newsletters/preview/confirm/[state]/page.tsx`]: { motivo: 'prévia com dados fixos' },
  [`${CMS}/newsletters/preview/unsubscribe/[state]/page.tsx`]: { motivo: 'prévia com dados fixos' },
  [`${CMS}/links/layout.tsx`]: { motivo: 'só moldura; o generateMetadata é conferido à parte' },
  [`${CMS}/links/settings/page.tsx`]: { motivo: 'componente de cliente; as actions conferem' },
  [`${CMS}/links/[id]/qr/layout.tsx`]: { motivo: 'só estilo' },
  [`${CMS}/social/layout.tsx`]: { motivo: 'só moldura' },
  [`${CMS}/social/[id]/og/page.tsx`]: { motivo: 'texto fixo' },
  [`${CMS}/contacts/[id]/page.tsx`]: { motivo: 'confere can_admin_site e redireciona antes de ler' },
  [`${CMS}/schedule/page.tsx`]: { motivo: 'a guarda fica no componente que lê', delegado: `${CMS}/schedule/page.tsx` },
  [`${OBS}/sugestoes/page.tsx`]: { motivo: 'abrirListaDaTela confere edição antes de ler', delegado: `${OBS}/_sugestoes/dados-da-tela.ts`, funcao: 'abrirListaDaTela' },
  [`${CMS}/conectar-ia/page.tsx`]: { motivo: 'confere sessão e a liberação da própria pessoa antes de mostrar algo' },
  [`${CMS}/youtube/ab-lab/[testId]/page.tsx`]: { motivo: 'a leitura confere edição', delegado: `${CMS}/youtube/ab-lab/queries.ts` },
  [`${OBS}/layout.tsx`]: { motivo: 'só folhas de estilo' },
  [`${OBS}/page.tsx`]: { motivo: 'montarCanais abre pela guarda', delegado: `${OBS}/_chrome/page-data.ts`, funcao: 'openObservatoryPage' },
  [`${OBS}/arquivo/page.tsx`]: { motivo: 'montarArquivo abre pela guarda', delegado: `${OBS}/_chrome/page-data.ts`, funcao: 'openObservatoryPage' },
  [`${OBS}/canal/[id]/page.tsx`]: { motivo: 'montarCanal abre pela guarda', delegado: `${OBS}/_chrome/page-data.ts`, funcao: 'openChannelPage' },
  [`${OBS}/comparar/page.tsx`]: { motivo: 'montarComparar abre pela guarda', delegado: `${OBS}/_chrome/page-data.ts`, funcao: 'openObservatoryPage' },
  [`${OBS}/insights/page.tsx`]: { motivo: 'montarInsights abre pela guarda', delegado: `${OBS}/_chrome/page-data.ts`, funcao: 'openObservatoryPage' },
  [`${OBS}/mudancas/page.tsx`]: { motivo: 'montarMudancas abre pela guarda', delegado: `${OBS}/_chrome/page-data.ts`, funcao: 'openObservatoryPage' },
  [`${OBS}/outliers/page.tsx`]: { motivo: 'montarOutliers abre pela guarda', delegado: `${OBS}/_chrome/page-data.ts`, funcao: 'openObservatoryPage' },
  [`${OBS}/video/[id]/page.tsx`]: { motivo: 'abre por openObservatoryPage', delegado: `${OBS}/_chrome/page-data.ts`, funcao: 'openObservatoryPage' },
  [`${OBS}/saiu/page.tsx`]: { motivo: 'montarFila confere edição antes de ler', delegado: `${OBS}/_saiu/dados.ts`, funcao: 'abrirFila' },
  [`${ADMIN}/page.tsx`]: { motivo: 'texto fixo' },
}

/** `const x = await requireSiteScope(...)` seguido de `if (!x.ok)` com saída. */
function confereSiteScope(code: string): boolean {
  // `medirEtapa` só cronometra: a guarda medida vale como a chamada direta.
  return [...code.matchAll(/const (\w+) = await (?:medirEtapa\('\w+', \(\) => )?requireSiteScope\(/g)].some((m) =>
    new RegExp(`if \\(!${m[1]}\\.ok\\)\\s*(\\{[^{}]*?)?\\b(redirect\\(|throw |return\\b)`).test(code.slice(m.index)),
  )
}

/** Do `export default function` até a chave que fecha a função na coluna zero. */
function corpoPadrao(code: string): string {
  const ini = code.search(/export default (async )?function/)
  if (ini < 0) return ''
  const resto = code.slice(ini)
  const fim = resto.search(/\n\}(\n|$)/)
  return fim < 0 ? resto : resto.slice(0, fim)
}

function confere(rel: string, code: string): boolean {
  // Em page e layout só vale o que está no export default: guarda no generateMetadata não protege a tela.
  const corpo = rel.endsWith('/route.ts') ? code : corpoPadrao(code)
  if (rel.startsWith(ADMIN)) return /await (requireArea|requireOrgAdmin)\(/.test(corpo) || (corpo.includes('is_org_admin') && corpo.includes('redirect('))
  return corpo.includes('await requireCmsPage(') || confereSiteScope(corpo)
}

/** Corpo de uma função declarada no topo do arquivo; vazio se ela não existe. */
function corpoDe(code: string, nome: string): string {
  const arvore = ts.createSourceFile('x.tsx', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const fn = arvore.statements.find((s) => ts.isFunctionDeclaration(s) && s.name?.text === nome)
  return fn ? fn.getText(arvore) : ''
}

/** Com `funcao`, só o corpo dela conta: guarda em outra função do mesmo arquivo não vale. */
const confereDelegado = (code: string, funcao?: string) => confereSiteScope(funcao ? corpoDe(code, funcao) : code)

/** O que pode ser esperado antes da guarda: o que vem do próprio pedido. */
const ANTES_DA_GUARDA = /^(params\b|searchParams\b|getSiteContext\(\)|tryGetSiteContext\(\))/

/** Página com o helper: nada além disso é esperado antes dele no corpo do export default. */
function foraDeOrdem(code: string): boolean {
  if (!code.includes('await requireCmsPage(')) return false
  const corpo = corpoPadrao(code)
  const guarda = corpo.indexOf('await requireCmsPage(')
  const antes = guarda < 0 ? corpo : corpo.slice(0, guarda)
  if (antes.includes('getSupabaseServiceClient()')) return true
  return [...antes.matchAll(/\bawait\s+([^\n;]+)/g)].some((m) => !ANTES_DA_GUARDA.test(m[1]!))
}

describe('o próprio verificador', () => {
  const rel = `${CMS}/x/page.tsx`
  const pagina = (corpo: string) => semComentarios(`export default async function Page({ params }) {\n${corpo}\n  return null\n}\n`)

  it('aceita a guarda padrão depois do que vem do pedido', () => {
    const src = pagina('const { id } = await params\nawait requireCmsPage()\nawait load(id)')
    expect(confere(rel, src) && !foraDeOrdem(src)).toBe(true)
  })

  it('recusa leitura antes da guarda', () => {
    expect(foraDeOrdem(pagina('await loadVideoHub(siteId)\nawait requireCmsPage()'))).toBe(true)
  })

  it('recusa resultado que só vira somente leitura', () => {
    const src = pagina("const editRes = await requireSiteScope({ area: 'cms', siteId, mode: 'edit' })\nconst readOnly = !editRes.ok")
    expect(confere(rel, src)).toBe(false)
  })

  it.each([
    ['tela em outro componente', 'export default async function Page() {\n  return <Tela />\n}'],
    ['leitura no retorno', 'export default async function Page() {\n  return ler()\n}'],
    ['export default sem function', 'const Page = async () => ler()\nexport default Page'],
  ])('recusa guarda só no generateMetadata: %s', (_nome, padrao) => {
    const src = semComentarios(`export async function generateMetadata() {\n  await requireCmsPage()\n  return {}\n}\n${padrao}\n`)
    expect(confere(rel, src)).toBe(false)
  })

  it('recusa delegado em que só outra função confere', () => {
    const guarda = "const r = await requireSiteScope({ area: 'cms', siteId, mode: 'edit' })\n  if (!r.ok) redirect('/')"
    const src = semComentarios(
      `export async function outra() {\n  ${guarda}\n}\nexport async function abrirListaDaTela() {\n  return ler()\n}\n`,
    )
    expect(confereDelegado(src, 'abrirListaDaTela')).toBe(false)
    expect(confereDelegado(src, 'outra')).toBe(true)
    expect(confereDelegado(src, 'sumiu')).toBe(false)
  })

  it('no ramo admin só vale o corpo do export default', () => {
    const adm = `${ADMIN}/x/page.tsx`
    const fora = (guarda: string) =>
      semComentarios(`export async function generateMetadata() {\n  ${guarda}\n  return {}\n}\nexport default async function Page() {\n  return ler()\n}\n`)
    expect(confere(adm, fora("await requireArea('admin')"))).toBe(false)
    expect(confere(adm, fora("const ok = await rpc('is_org_admin')\n  if (!ok) redirect('/')"))).toBe(false)
    expect(confere(adm, pagina("await requireArea('admin')"))).toBe(true)
  })

  it('aceita a guarda medida do delegado, e só na função chamada', () => {
    const src = semComentarios(
      "export async function abre() {\n  const a = await medirEtapa('guarda', () => requireSiteScope({ area: 'cms', siteId, mode: 'view' }))\n  if (!a.ok) redirect('/')\n}\nexport async function outra() {\n  return ler()\n}\n",
    )
    expect(confereDelegado(src, 'abre')).toBe(true)
    expect(confereDelegado(src, 'outra')).toBe(false)
  })

  it.each([`${OBS}/_chrome/page-data.ts`, `${OBS}/_saiu/dados.ts`])('%s sem a função chamada não passa', (delegado) => {
    const src = semComentarios(
      "export async function outra() {\n  const r = await requireSiteScope({ area: 'cms', siteId, mode: 'view' })\n  if (!r.ok) redirect('/')\n}\n",
    )
    const entradas = Object.values(EXCECOES).filter((e) => e.delegado === delegado)
    expect(entradas.length).toBeGreaterThan(0)
    expect(entradas.filter((e) => confereDelegado(src, e.funcao))).toEqual([])
  })

  it('recusa guarda que só existe em comentário', () => {
    expect(confere(rel, pagina('// await requireCmsPage()\n/* await requireCmsPage() */'))).toBe(false)
  })
})

describe('guarda das páginas internas', () => {
  const pages = [...pagesOf(CMS), ...pagesOf(ADMIN)]

  it('acha as páginas', () => {
    expect(pages.length).toBeGreaterThan(90)
  })

  it('toda página confere o papel ou está na lista curta', () => {
    expect(pages.filter((p) => !(p in EXCECOES) && !confere(p, read(p)))).toEqual([])
  })

  it('a lista não guarda entrada velha, e o delegado confere', () => {
    for (const [rel, { delegado, funcao }] of Object.entries(EXCECOES)) {
      expect(existsSync(join(APP, rel)), rel).toBe(true)
      if (delegado) expect(confereDelegado(read(delegado), funcao), delegado).toBe(true)
    }
  })

  it('o helper vem antes de qualquer outra espera', () => {
    expect(pages.filter((p) => foraDeOrdem(read(p)))).toEqual([])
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
