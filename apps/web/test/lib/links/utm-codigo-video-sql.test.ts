// @vitest-environment node
/**
 * Sem banco: tira do SQL da migration os padrões (tokens do %XX, apara e código),
 * monta a mesma regra em JS e compara com normalizeUtmValue nos mesmos casos.
 * Não executa o plpgsql; isso é test/integration/utm-codigo-video.test.ts.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'
import { normalizeUtmValue } from '../../../../../packages/links/src/core/utm-normalizer'
import { CODIGOS_PRESERVADOS, ROTULOS } from '../../helpers/utm-codigo-video-casos'

const sql = readFileSync(
  resolve(__dirname, '../../../../../supabase/migrations/20261225000001_links_utm_codigo_video.sql'),
  'utf8',
)

function trecho(re: RegExp): string {
  const m = re.exec(sql)
  if (!m?.[1]) throw new Error(`padrão não achado na migration: ${re}`)
  return m[1]
}

const tokens = new RegExp(trecho(/regexp_matches\(v, '([^']+)', 'g'\)/), 'gs')
// literal E'...': a barra dobrada do SQL vira uma só
const apara = new RegExp(trecho(/regexp_replace\(d, E'([^']+)'/).replace(/\\\\/g, '\\'), 'g')
const limite = Number(trecho(/IF length\(v\) <= (\d+) THEN/))
const codigo = new RegExp(trecho(/IF d ~ '([^']+)' THEN RETURN d/))

function regraDoSql(valor: string): string | null {
  if (valor.length > limite) return null
  const d = (valor.match(tokens) ?? [])
    .map(t => (/^%[0-7]/.test(t) ? String.fromCharCode(parseInt(t.slice(1), 16)) : t.length > 1 ? ' ' : t))
    .join('')
    .replace(apara, '')
  return codigo.test(d) ? d : null
}

describe('padrões da migration x normalizeUtmValue (TS): código de vídeo', () => {
  it.each(CODIGOS_PRESERVADOS)('os dois preservam %j', (entrada, saida) => {
    expect(regraDoSql(entrada)).toBe(saida)
    expect(normalizeUtmValue('utm_content', entrada)).toBe(saida)
  })

  it.each(ROTULOS)('nenhum dos dois trata %j como código', (entrada) => {
    expect(regraDoSql(entrada)).toBeNull()
    const ts = normalizeUtmValue('utm_content', entrada)
    expect(ts === null || !/[A-Z]/.test(ts)).toBe(true)
  })

  it('a regra do código só vale em utm_content', () => {
    expect(sql).toMatch(/IF field_name = 'utm_content' THEN/)
    expect(normalizeUtmValue('utm_campaign', 'dQw4w9WgXcQ')).toBe('dqw4w9wgxcq')
  })
})
