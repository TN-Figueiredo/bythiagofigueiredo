// @vitest-environment node
/**
 * Teste de forma: nenhum teste (web e api) conecta no banco local por endereço fixo sem ler a variável. 54321/54322 é o
 * padrão do `supabase start` (e da CI), mas numa máquina com mais de uma pilha essas portas são de outro banco: quem fixa o
 * endereço ignora NEXT_PUBLIC_SUPABASE_URL / SUPABASE_URL / SUPABASE_DB_URL e lê e grava no banco errado.
 *
 * Vale o endereço fixo só quando é o padrão depois de ler a variável, a simulação dela (`vi.stubEnv`), a escolha por
 * `NA_CI`, um comentário, ou uma exceção declarada abaixo. Roda sem banco. Falha com o caminho do arquivo e a linha.
 */
import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, relative, sep } from 'node:path'

const APPS = fileURLToPath(new URL('../../../', import.meta.url)) // apps/
const RAIZES = ['web/test', 'web/src', 'web/lib', 'api/test']

/** Exceções explícitas (caminho relativo a apps/, com `/`) e o motivo de cada uma. */
const EXCECOES: Record<string, string> = {
  'web/test/helpers/db-skip.ts': 'declara LOCAL_SUPABASE_URL_DEFAULT, o padrão que localSupabaseUrl() usa depois de ler a variável',
  'web/test/helpers-env/local-db-url.test.ts': 'prova o valor padrão com a variável apagada',
  'web/test/youtube/observatorio/consumidores-semanal.test.ts': 'campo de um cliente falso em memória; não conecta',
  'web/test/unit/banco-local-forma.test.ts': 'este teste cita os padrões que procura',
  'web/test/helpers-env/banco-local-recusa.test.ts': 'prova a recusa e os padrões com env explícito; não conecta',
  'api/test/banco-local-recusa.test.ts': 'prova a recusa e os padrões com env explícito; não conecta',
  'api/test/helpers/db-skip.ts': 'declara os padrões que os auxiliares usam depois de ler a variável',
}

const FIXO = /(?:127\.0\.0\.1|localhost):5432[12](?!\d)|\bport:\s*5432[12](?!\d)/
const LE_A_VARIAVEL = /process\.env\.(?:NEXT_PUBLIC_SUPABASE_URL|SUPABASE_URL|SUPABASE_DB_URL)\s*(?:\?\?|\|\|)/

function linhasFixas(texto: string): number[] {
  const linhas = texto.split('\n')
  return linhas.flatMap((linha, i) => {
    if (!FIXO.test(linha) || /^\s*(\/\/|\/?\*)/.test(linha)) return []
    if (/vi\.stubEnv\(|\bNA_CI\b/.test(linha)) return []
    // `process.env.X ??` na mesma linha, ou na anterior quando a expressão quebra depois do operador
    const anterior = linhas[i - 1] ?? ''
    if (LE_A_VARIAVEL.test(linha) || (LE_A_VARIAVEL.test(anterior) && /(\?\?|\|\|)\s*$/.test(anterior))) return []
    return [i + 1]
  })
}

// m3b.ts exige a variável explícita e passa o valor por localDbUrl(); `!process.env.X` só pergunta se ela existe
const LE_DIRETO = /(?<!!)process\.env(?:\.SUPABASE_DB_URL\b|\[['"]SUPABASE_DB_URL['"]\])(?! \? dbUrlDoTeste\(\))/
const RAIZES_DE_TESTE = ['web/test', 'api/test'] // src e lib não podem importar auxiliar de teste

const leDireto = (texto: string): boolean =>
  texto.split('\n').some((l) => !/^\s*(\/\/|\/?\*)/.test(l) && LE_DIRETO.test(l))

const arquivos = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && /\.[cm]?[jt]sx?$/.test(e.name))
    .map((e) => join(e.parentPath, e.name))
    .filter((p) => !p.includes(`${sep}node_modules${sep}`))

describe('banco local: nenhum teste conecta por endereço fixo sem ler a variável', () => {
  it('fora das exceções declaradas, o endereço vem da variável', () => {
    const achados: string[] = []
    for (const raiz of RAIZES) {
      for (const p of arquivos(join(APPS, raiz))) {
        const rel = relative(APPS, p).split(sep).join('/')
        if (rel in EXCECOES) continue
        achados.push(...linhasFixas(readFileSync(p, 'utf8')).map((n) => `${rel}:${n}: use localSupabaseUrl() ou process.env.SUPABASE_DB_URL ?? padrão`))
      }
    }
    expect(achados).toEqual([])
  })

  it('SUPABASE_DB_URL só é lida pelos auxiliares, que recusam host remoto', () => {
    const fora = ['web/test/unit/banco-local-forma.test.ts', 'web/test/helpers/m3b.ts']
    const achados = RAIZES_DE_TESTE.flatMap((raiz) => arquivos(join(APPS, raiz)))
      .map((p) => relative(APPS, p).split(sep).join('/'))
      .filter((rel) => !fora.includes(rel))
      .filter((rel) => leDireto(readFileSync(join(APPS, rel), 'utf8')))
    expect(achados, 'use dbUrlDoTeste() (constante) ou localDbUrl() (na hora de conectar)').toEqual([])
  })

  it('a leitura direta: acusa o valor usado, libera a pergunta se existe (mutante)', () => {
    expect(RAIZES_DE_TESTE).toEqual(['web/test', 'api/test']) // src e lib não importam auxiliar de teste
    for (const r of ["const u = process.env['SUPABASE_DB_URL']", 'const u = process.env["SUPABASE_DB_URL"] ?? x', 'new Client(process.env.SUPABASE_DB_URL)']) {
      expect(leDireto(r), r).toBe(true)
    }
    for (const b of [
      'it.skipIf(!process.env.SUPABASE_DB_URL)',
      "it.skipIf(!process.env['SUPABASE_DB_URL'])",
      "const u = process.env.SUPABASE_DB_URL ? dbUrlDoTeste() : ''",
      'const u = process.env.SUPABASE_DB_URL_OUTRA',
    ]) expect(leDireto(b), b).toBe(false)
  })

  it('cada exceção ainda existe (a lista não apodrece)', () => {
    expect(Object.keys(EXCECOES).filter((rel) => !existsSync(join(APPS, rel)))).toEqual([])
  })

  it('o padrão pega o que deve e libera o que deve (mutante)', () => {
    const ruins = [
      "const SUPABASE_URL = 'http://127.0.0.1:54321'",
      "const PG_URL = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'",
      "createClient('http://localhost:54321', KEY)",
      "new Client({ host: '127.0.0.1', port: 54322 })",
      "const u = process.env.OUTRA ?? 'http://127.0.0.1:54321'",
    ]
    for (const r of ruins) expect(linhasFixas(r), r).toEqual([1])
    const bons = [
      "const u = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'",
      "const u =\n  process.env.SUPABASE_URL ||\n  'http://127.0.0.1:54321'",
      "vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321')",
      "const HOST = NA_CI ? '127.0.0.1:54321' : '127.0.0.1:54421'",
      '// padrão: 127.0.0.1:54321',
    ]
    for (const b of bons) expect(linhasFixas(b), b).toEqual([])
  })
})
