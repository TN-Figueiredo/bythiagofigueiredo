// apps/web/test/youtube/observatorio/arquivo-vaos-marcas.test.ts
// @vitest-environment node
// Os vãos (8/36/192 h) e as dez idades estão escritos no SQL das migrations A (marcas) e B (portão): aqui eles são amarrados ao MEASURE_RULES.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { MEASURE_RULES as R } from '@/lib/youtube/observatorio/medidas/regras'

/** Sem as linhas de comentário: a prosa não conta como código. */
const ler = (nome: string): string => readFileSync(resolve(__dirname, '../../../../../supabase/migrations', nome), 'utf8').replace(/^\s*--.*$/gm, '')
const A = ler('20261231000001_observatorio_marcas_dez_idades.sql')
const B = ler('20261231000002_observatorio_portao_marcas_dez_idades_e_piso.sql')
const IDADES = R.ages.join(', ')
const todos = (sql: string, re: RegExp): string[] => [...sql.matchAll(re)].map(m => m.slice(1).join(' '))
const repetido = (x: string, vezes: number): string[] => Array<string>(vezes).fill(x)

describe('migrations A e B x MEASURE_RULES', () => {
  it('A: as dez idades nas duas constraints e nas duas funções que geram os pares', () => {
    expect(todos(A, /age_days in \(([^)]*)\)/g)).toEqual(repetido(IDADES, 2))
    expect(todos(A, /unnest\(array\[([^\]]*)\]\) as i\(age_days\)/g)).toEqual(repetido(IDADES, 2))
  })
  it('A: o piso semanal e a idade em que ele começa (8 h e 36 h chegam por parâmetro, de MEASURE_RULES)', () => {
    const vaos = todos(A, /when (?:\w+\.)?age_days = (\d+) then p_gap_hours_day1\s+when (?:\w+\.)?age_days >= (\d+) then greatest\(p_gap_hours, (\d+)\) else p_gap_hours end/g)
    expect(vaos).toEqual(repetido(`1 ${R.curve.weeklyFromAge} ${R.weeklyGapHours}`, 4))
  })
  it('B: o portão tem os vãos e as dez idades fixos', () => {
    expect(todos(B, /case when i\.age_days = (\d+) then (\d+) when i\.age_days >= (\d+) then (\d+) else (\d+) end/g))
      .toEqual([`1 ${R.maxGapHoursDay1} ${R.curve.weeklyFromAge} ${R.weeklyGapHours} ${R.maxGapHours}`])
    expect(todos(B, /unnest\(array\[([^\]]*)\]\) as i\(age_days\)/g)).toEqual([IDADES])
  })
})
