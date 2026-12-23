// @vitest-environment node
/**
 * Dívida M3b-AP. Sem banco: `aplicarM3b` reaplica as migrations posteriores que redefinem funções da M3b; a lista sai do conteúdo.
 * Aqui fica a guarda da derivação: se ela deixar de ver uma redefinição (ou surgir uma por um caminho que ela não lê), falha sem Docker.
 */
import { describe, it, expect } from 'vitest'
import { lerMigrations } from '../helpers/migrations'
import { M3B_SQL, funcoesCriadas, redefinicoesPosteriores, sqlM3bAte } from '../helpers/m3b'

const versoes = (sql: string): string[] => redefinicoesPosteriores(sql).map(m => m.arquivo.slice(0, 14))

describe('aplicarM3b: migrations posteriores que redefinem funções da M3b', () => {
  it('no repositório, em ordem (migration nova que redefine função da M3b: conferir que reaplica por cima e acrescentar aqui)', () => {
    expect(versoes(M3B_SQL())).toEqual([
      '20261025000004', '20261025000005', '20261027000003', '20261028000001',
      '20261028000003', '20261028000004', '20261029000002', '20261029000004',
    ])
  })

  it('parte parcial só puxa quem redefine função do trecho: competitor_channel_remove é da parte 6', () => {
    expect(versoes(sqlM3bAte(5))).not.toContain('20261025000004')
    expect(versoes(sqlM3bAte(5))).toContain('20261028000003')
    expect(versoes(sqlM3bAte(6))).toContain('20261025000004')
  })

  it('pega a redefinição nova e ignora função alheia, comentário e migration anterior', () => {
    const def = (f: string): string => `create or replace function public.${f}() returns int language sql as $$ select 1 $$;`
    const m3b = def('obs_archive_x')
    const migs = [
      { arquivo: '20990101000000_antes.sql', sql: def('obs_archive_x') },
      { arquivo: '20990101000001_manutencao_m3b_arquivo.sql', sql: m3b },
      { arquivo: '20990101000002_alheia.sql', sql: def('outra') },
      { arquivo: '20990101000003_comentario.sql', sql: `-- ${def('obs_archive_x')}` },
      { arquivo: '20990101000004_nova.sql', sql: `CREATE FUNCTION obs_archive_x () returns int language sql as $$ select 2 $$;` },
    ]
    expect(redefinicoesPosteriores(m3b, migs).map(m => m.arquivo)).toEqual(['20990101000004_nova.sql'])
  })

  // A derivação lê `create function`. Reescrita por `pg_get_functiondef` + replace não tem esse texto: se citar função da M3b, tem de ser vista.
  it('nenhuma migration fora da lista reescreve função da M3b por pg_get_functiondef', () => {
    const migs = lerMigrations()
    const nomes = [...funcoesCriadas(M3B_SQL())]
    const listadas = new Set(redefinicoesPosteriores(M3B_SQL(), migs).map(m => m.arquivo))
    const depois = migs.filter(m => m.arquivo > migs.find(x => x.arquivo.endsWith('_manutencao_m3b_arquivo.sql'))!.arquivo)
    const escondidas = depois.filter(m => !listadas.has(m.arquivo) && /pg_get_functiondef/i.test(m.sql)
      && nomes.some(f => new RegExp(`\\b${f}\\b`).test(m.sql)))
    expect(escondidas.map(m => m.arquivo)).toEqual([])
  })
})
