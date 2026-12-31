// @vitest-environment node
/** L103 T3: o banco descartável (PGlite) carrega o arquivo e devolve o hash da produção. Sem banco externo. */
import { describe, it, expect, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { abrirDescartavel, exigeVersao17, type BancoDescartavel, type Coluna, type LinhaDeTexto } from '@/lib/youtube/observatorio/arquivo/ensaio/banco'
import { hashSql, policySql } from '../../helpers/ensaio'

const SITE = '00000000-0000-4000-8000-000000000001'
const CANAL_A = '00000000-0000-4000-8000-00000000000a'
const CANAL_B = '00000000-0000-4000-8000-00000000000b'
const V1 = '10000000-0000-4000-8000-000000000001'
const V2 = '20000000-0000-4000-8000-000000000002'
const V3 = '30000000-0000-4000-8000-000000000003'
const MES = '2026-10-01'

const col = (nome: string, tipo: string, nulo = false): Coluna => ({ nome, tipo, nulo })
const COLUNAS: Coluna[] = [
  col('video_id', 'uuid'), col('hour_slot', 'timestamp with time zone'), col('taken_at', 'timestamp with time zone'),
  col('site_id', 'uuid'), col('views', 'bigint'), col('likes', 'bigint', true), col('comments', 'bigint', true),
]
const PK = ['video_id', 'hour_slot']

/** 2^53 + 1 e microssegundos: nada disso sobrevive a uma passada por `number` ou `Date`. */
const linha = (video: string, o: { likes?: string | null; comments?: string | null; views?: string } = {}): LinhaDeTexto => [
  video, '2026-10-05 13:00:00+00', '2026-10-05 13:07:09.123456+00', SITE,
  o.views ?? '9007199254740993', o.likes === undefined ? null : o.likes, o.comments === undefined ? '0' : o.comments,
]

/** O hash esperado, montado à parte: o texto do jsonb de cada linha, na ordem da PK. */
const esperado = (linhas: LinhaDeTexto[]): string => createHash('sha256')
  .update(linhas.map(l => '[' + l.map(v => (v === null ? 'null' : JSON.stringify(v))).join(', ') + ']').join('\n'), 'utf8').digest('hex')

const abertos: BancoDescartavel[] = []
async function abrir(colunas: Coluna[] = COLUNAS): Promise<BancoDescartavel> {
  const b = await abrirDescartavel({ tabela: 'competitor_video_hourly', colunas, pk: PK, policySql: policySql(), hashSql: hashSql() })
  abertos.push(b)
  return b
}
async function carregarEConferir(linhas: LinhaDeTexto[], colunas?: Coluna[]) {
  const b = await abrir(colunas)
  await b.carregar({ site: SITE, canal: CANAL_A }, linhas)
  return b.conferir(SITE, 'horaria', CANAL_A, MES)
}
afterEach(async () => { for (const b of abertos.splice(0)) await b.fechar() })

describe('banco descartável: o texto de cada valor volta igual', { timeout: 120_000 }, () => {
  it('nulo, bigint maior que 2^53 e microssegundos voltam com o mesmo texto', async () => {
    const linhas = [linha(V1), linha(V2, { likes: '0', comments: null })]
    const r = await carregarEConferir(linhas)
    expect(r.linhas).toBe('2')
    expect(r.soma).toBe('18014398509481986')
    expect(r.hash).toBe(esperado(linhas))
  })

  it('trocar nulo por 0 muda o hash; nulo por texto vazio é recusado na carga (bigint) e muda o hash numa coluna de texto', async () => {
    const base = await carregarEConferir([linha(V1)])
    const zero = await carregarEConferir([linha(V1, { likes: '0' })])
    expect(zero.hash).not.toBe(base.hash)
    await expect(carregarEConferir([linha(V1, { likes: '' })])).rejects.toThrow()

    const comNota = [...COLUNAS, col('nota', 'text', true)]
    const nulo = await carregarEConferir([[...linha(V1), null]], comNota)
    const vazio = await carregarEConferir([[...linha(V1), '']], comNota)
    expect(vazio.hash).toBe(esperado([[...linha(V1), '']]))
    expect(vazio.hash).not.toBe(nulo.hash)
  })

  it('duas unidades de canais diferentes: cada hash é o das linhas do seu arquivo', async () => {
    const b = await abrir()
    const deA = [linha(V1, { views: '10' }), linha(V2, { views: '20' })]
    const deB = [linha(V3, { views: '30' })]
    await b.carregar({ site: SITE, canal: CANAL_A }, deA)
    await b.carregar({ site: SITE, canal: CANAL_B }, deB)
    const a = await b.conferir(SITE, 'horaria', CANAL_A, MES)
    const bb = await b.conferir(SITE, 'horaria', CANAL_B, MES)
    expect([a.linhas, a.soma, a.hash]).toEqual(['2', '30', esperado(deA)])
    expect([bb.linhas, bb.soma, bb.hash]).toEqual(['1', '30', esperado(deB)])
  })

  it('mais de um bloco de carga: todas as linhas entram', async () => {
    const muitas: LinhaDeTexto[] = Array.from({ length: 5001 }, (_, i) =>
      [V1, `2026-10-${String(2 + Math.floor(i / 500)).padStart(2, '0')} 12:00:00.${String(i).padStart(4, '0')}01+00`, '2026-10-05 13:00:00+00', SITE, '1', null, null])
    const r = await carregarEConferir(muitas)
    expect([r.linhas, r.soma]).toEqual(['5001', '5001'])
  })

  it('o schema_fp existe sem carga nenhuma, é o das colunas na ordem e é o mesmo do conferir', async () => {
    const b = await abrir()
    const texto = COLUNAS.map(c => `${c.nome}:${c.tipo}`).join('\n')
    expect(b.schemaFp()).toBe(createHash('sha256').update(texto, 'utf8').digest('hex'))
    expect((await b.conferir(SITE, 'horaria', CANAL_A, MES)).schemaFp).toBe(b.schemaFp())
  })

  it('linha com número errado de campos é recusada e nada entra', async () => {
    const b = await abrir()
    await expect(b.carregar({ site: SITE, canal: CANAL_A }, [linha(V1), linha(V2).slice(1)])).rejects.toThrow(/6 campos/)
    expect((await b.conferir(SITE, 'horaria', CANAL_A, MES)).linhas).toBe('0')
  })

  it('vídeo que já está em outro canal é recusado e nada da unidade fica carregado', async () => {
    const b = await abrir()
    await b.carregar({ site: SITE, canal: CANAL_A }, [linha(V1)])
    const outraHora: LinhaDeTexto = [V1, '2026-10-06 09:00:00+00', ...linha(V1).slice(2)]
    await expect(b.carregar({ site: SITE, canal: CANAL_B }, [linha(V2), outraHora]))
      .rejects.toThrow('video_id já carregado em outro canal')
    expect((await b.conferir(SITE, 'horaria', CANAL_B, MES)).linhas).toBe('0')
    expect((await b.conferir(SITE, 'horaria', CANAL_A, MES)).linhas).toBe('1')
    // o V2 foi junto na volta atrás: ainda pode ser do canal A
    await b.carregar({ site: SITE, canal: CANAL_A }, [linha(V2)])
    expect((await b.conferir(SITE, 'horaria', CANAL_A, MES)).linhas).toBe('2')
  })

  it('conferir().linhas conta só o mês e o canal pedidos', async () => {
    const b = await abrir()
    const deNovembro: LinhaDeTexto = [V2, '2026-11-05 13:00:00+00', ...linha(V2).slice(2)]
    await b.carregar({ site: SITE, canal: CANAL_A }, [linha(V1), deNovembro])
    await b.carregar({ site: SITE, canal: CANAL_B }, [linha(V3)])
    const r = await b.conferir(SITE, 'horaria', CANAL_A, MES)
    expect([r.linhas, r.hash]).toEqual(['1', esperado([linha(V1)])])
  })

  it('erro no segundo bloco desfaz o primeiro', { timeout: 120_000 }, async () => {
    const b = await abrir()
    const muitas: LinhaDeTexto[] = Array.from({ length: 5001 }, (_, i) =>
      [V1, `2026-10-${String(2 + Math.floor(i / 500)).padStart(2, '0')} 12:00:00.${String(i).padStart(4, '0')}01+00`, '2026-10-05 13:00:00+00', SITE, i === 5000 ? 'x' : '1', null, null])
    await expect(b.carregar({ site: SITE, canal: CANAL_A }, muitas)).rejects.toThrow(/bigint/)
    expect((await b.conferir(SITE, 'horaria', CANAL_A, MES)).linhas).toBe('0')
  })

  it('só aceita Postgres 17', () => {
    for (const v of [160009, 180000, Number.NaN]) expect(() => exigeVersao17(v)).toThrow(/Postgres 17/)
    for (const v of [170000, 170005, 179999]) expect(() => exigeVersao17(v)).not.toThrow()
  })
})

const WEB = resolve(__dirname, '../../..')
const RAIZ = resolve(WEB, '../..')
const ENSAIO = join(WEB, 'src/lib/youtube/observatorio/arquivo/ensaio')
const CLI = join(WEB, 'src/lib/youtube/observatorio/arquivo/cli.ts')

describe('o tsx da raiz roda o banco descartável', () => {
  it('um script fora do web importa banco.ts e resolve o PGlite instalado', { timeout: 120_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'ensaio-tsx-'))
    try {
      const script = join(dir, 'abrir.ts')
      writeFileSync(script, `
        import { readFileSync } from 'node:fs'
        import { abrirDescartavel } from ${JSON.stringify(join(ENSAIO, 'banco'))}
        async function main() {
          const b = await abrirDescartavel({ tabela: 'competitor_video_hourly', colunas: [{ nome: 'video_id', tipo: 'uuid', nulo: false }],
            pk: ['video_id'], policySql: ${JSON.stringify(policySql())}, hashSql: ${JSON.stringify(hashSql())} })
          process.stdout.write(b.schemaFp())
          await b.fechar()
        }
        void main()
      `)
      const saida = execFileSync(join(RAIZ, 'node_modules/.bin/tsx'), [script], { cwd: RAIZ, encoding: 'utf8' })
      expect(saida).toMatch(/^[0-9a-f]{64}$/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

function arquivosDe(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    if (e.name === 'node_modules') return []
    const p = join(dir, e.name)
    return e.isDirectory() ? arquivosDe(p) : /\.[cm]?[jt]sx?$/.test(e.name) ? [p] : []
  })
}
/** Os módulos que o texto importa (`from`, `import`, `import()`, `require`) e que caem na pasta do ensaio. */
function importaOEnsaio(arquivo: string, texto: string): boolean {
  return [...texto.matchAll(/(?:\bfrom|\bimport|\brequire)\s*\(?\s*['"`]([^'"`]+)['"`]/g)].some(m => {
    const alvo = m[1]!
    const abs = alvo.startsWith('.') ? resolve(dirname(arquivo), alvo) : alvo.startsWith('@/') ? join(WEB, 'src', alvo.slice(2)) : alvo
    return abs === ENSAIO || abs.startsWith(ENSAIO + '/') || abs.includes('arquivo/ensaio')
  })
}

describe('cerca: o ensaio e o PGlite não chegam ao site', () => {
  it('o detector pega as formas de importar', () => {
    const de = join(WEB, 'src/lib/youtube/observatorio/arquivo/sessao.ts')
    for (const t of [`import x from './ensaio/banco'`, `await import('./ensaio/banco')`, `export * from '@/lib/youtube/observatorio/arquivo/ensaio/banco'`, `require("../arquivo/ensaio")`]) {
      expect(importaOEnsaio(de, t), t).toBe(true)
    }
    expect(importaOEnsaio(de, `import x from './csv'`)).toBe(false)
  })

  it('fora de arquivo/cli.ts e da própria pasta, ninguém em src ou scripts importa o ensaio nem o PGlite', () => {
    const todos = [join(WEB, 'src'), join(WEB, 'lib'), join(WEB, 'scripts'), join(RAIZ, 'scripts')].flatMap(arquivosDe)
    expect(todos).toContain(CLI)
    const fora = todos.filter(f => f !== CLI && !f.startsWith(ENSAIO + '/'))
    expect(fora.filter(f => importaOEnsaio(f, readFileSync(f, 'utf8'))).map(f => relative(RAIZ, f))).toEqual([])
    expect(todos.filter(f => !f.startsWith(ENSAIO + '/') && readFileSync(f, 'utf8').includes('@electric-sql/pglite'))).toEqual([])
  })

  it('o PGlite só aparece em devDependencies do web, em versão exata', () => {
    const pkg = JSON.parse(readFileSync(join(WEB, 'package.json'), 'utf8')) as Record<string, Record<string, string> | undefined>
    expect(pkg.devDependencies?.['@electric-sql/pglite']).toBe('0.3.14')
    expect(pkg.dependencies?.['@electric-sql/pglite']).toBeUndefined()
  })
})
