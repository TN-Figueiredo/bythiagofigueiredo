// @vitest-environment node
/** L103 T4: o `.csv.gz` baixado vira linhas para o `carregar` do banco descartável, ou uma recusa nomeada. */
import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { ArquivoRecusado, conferirSha, juntarPartes, lerArquivo, type MotivoDaRecusa } from '@/lib/youtube/observatorio/arquivo/ensaio/arquivo'
import { abrirDescartavel, type Coluna } from '@/lib/youtube/observatorio/arquivo/ensaio/banco'
import { linhaCsv } from '@/lib/youtube/observatorio/arquivo/csv'
import { hashSql, policySql } from '../../helpers/ensaio'

const sha = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex')
const gz = (texto: string | Buffer): Buffer => gzipSync(texto, { level: 9 })
const csv = (colunas: string[], linhas: Array<Array<string | null>>): string => [colunas, ...linhas].map(l => linhaCsv(l) + '\n').join('')

function recusa(fn: () => unknown, motivo: MotivoDaRecusa): void {
  let erro: unknown
  try { fn() } catch (e) { erro = e }
  expect(erro).toBeInstanceOf(ArquivoRecusado)
  expect((erro as ArquivoRecusado).motivo).toBe(motivo)
}

const COLS = ['a', 'b', 'c']
const LINHAS: Array<Array<string | null>> = [['com "aspas", vírgula', 'duas\r\nlinhas', null], ['', null, '9007199254740993']]

describe('lerArquivo', () => {
  it('ida e volta com linhaCsv: aspas, \\r\\n, nulo e vazio', () => {
    expect(lerArquivo(gz(csv(COLS, LINHAS)))).toEqual({ colunas: COLS, linhas: LINHAS })
  })

  const FIX = join(__dirname, '../../fixtures/arquivo-mensal')
  const ouro = JSON.parse(readFileSync(join(FIX, 'ouro.json'), 'utf8')) as Array<{ arquivo: string; colunas: string[]; linhas: Array<Array<string | null>>; sha256: string }>
  it.each(ouro)('lê o ouro $arquivo', o => {
    const bytes = readFileSync(join(FIX, o.arquivo))
    conferirSha(bytes, o.sha256)
    expect(lerArquivo(bytes)).toEqual({ colunas: o.colunas, linhas: o.linhas })
  })

  it('truncado: gzip cortado em qualquer ponto, arquivo vazio e CSV sem o fim da última linha', () => {
    const inteiro = gz(csv(COLS, LINHAS))
    for (let n = 0; n < inteiro.length; n++) recusa(() => lerArquivo(inteiro.subarray(0, n)), 'truncado')
    recusa(() => lerArquivo(gz('a,b\n1,2\n3,4')), 'truncado')
    recusa(() => lerArquivo(gz('')), 'truncado')
  })

  it('o que não é o nosso formato é recusado', () => {
    recusa(() => lerArquivo(Buffer.from('a,b\n1,2\n')), 'formato_invalido')
    recusa(() => lerArquivo(gz('a,b\n1\n')), 'formato_invalido')
    recusa(() => lerArquivo(gz('a,b\n"1,2\n')), 'formato_invalido')
    recusa(() => lerArquivo(gz(Buffer.from([0x61, 0x0a, 0xff, 0x0a]))), 'formato_invalido')
  })

  it('sha errado', () => {
    const bytes = gz(csv(COLS, LINHAS))
    expect(() => conferirSha(bytes, sha(bytes))).not.toThrow()
    recusa(() => conferirSha(bytes, sha(bytes.subarray(1))), 'sha_errado')
    recusa(() => conferirSha(bytes, ''), 'sha_errado')
  })
})

describe('juntarPartes', () => {
  const p1 = { colunas: ['a', 'b'], linhas: [['1', null]] }
  const p2 = { colunas: ['a', 'b'], linhas: [['2', '']] }

  it('um cabeçalho só e as linhas na ordem das partes', () => {
    expect(juntarPartes([p1, p2], 2)).toEqual({ colunas: ['a', 'b'], linhas: [['1', null], ['2', '']] })
  })

  it('parte faltando ou sobrando, e nenhuma parte', () => {
    recusa(() => juntarPartes([p1], 2), 'parte_faltando')
    recusa(() => juntarPartes([p1, p2], 1), 'parte_faltando')
    recusa(() => juntarPartes([], 0), 'parte_faltando')
  })

  it('cabeçalho diferente entre partes (nome, ordem ou número de colunas)', () => {
    for (const colunas of [['a', 'c'], ['b', 'a'], ['a'], ['a', 'b', 'c']]) {
      recusa(() => juntarPartes([p1, { colunas, linhas: [] }], 2), 'cabecalho_diferente')
    }
  })
})

describe('do arquivo lido ao banco descartável', { timeout: 120_000 }, () => {
  it('duas partes em .csv.gz → carregar → o hash esperado das linhas', async () => {
    const site = '00000000-0000-4000-8000-000000000001'
    const canal = '00000000-0000-4000-8000-00000000000a'
    const col = (nome: string, tipo: string, nulo = false): Coluna => ({ nome, tipo, nulo })
    const colunas = [
      col('video_id', 'uuid'), col('hour_slot', 'timestamp with time zone'), col('site_id', 'uuid'),
      col('views', 'bigint'), col('likes', 'bigint', true), col('nota', 'text', true),
    ]
    const nomes = colunas.map(c => c.nome)
    const linha = (hora: string, likes: string | null, nota: string | null): Array<string | null> =>
      ['10000000-0000-4000-8000-000000000001', `2026-10-05 ${hora}:00:00.123456+00`, site, '9007199254740993', likes, nota]
    const linhas = [linha('12', null, ''), linha('13', '0', null), linha('14', '5', 'a "b",\r\nc')]

    const lidas = [linhas.slice(0, 2), linhas.slice(2)].map(parte => {
      const bytes = gz(csv(nomes, parte))
      conferirSha(bytes, sha(bytes))
      return lerArquivo(bytes)
    })
    const inteiro = juntarPartes(lidas, 2)
    expect(inteiro.colunas).toEqual(nomes)

    const b = await abrirDescartavel({ tabela: 'competitor_video_hourly', colunas, pk: ['video_id', 'hour_slot'], policySql: policySql(), hashSql: hashSql() })
    try {
      await b.carregar({ site, canal }, inteiro.linhas)
      const r = await b.conferir(site, 'horaria', canal, '2026-10-01')
      const esperado = sha(linhas.map(l => '[' + l.map(v => (v === null ? 'null' : JSON.stringify(v))).join(', ') + ']').join('\n'))
      expect([r.linhas, r.hash]).toEqual(['3', esperado])
    } finally {
      await b.fechar()
    }
  })
})
