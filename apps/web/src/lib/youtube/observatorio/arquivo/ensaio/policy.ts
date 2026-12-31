/**
 * L103 (ensaiar-restauracao): os dois SQL que o banco descartável recebe, lidos do repo (nada de cópia aqui).
 * Só `node:`/relativo (o `tsx` da raiz importa este módulo).
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** O `create or replace function public.obs_archive_policy()` da M3b (a M5 só muda `released`, que o hash não lê). */
export function policySqlDaM3b(sql: string): string {
  const de = sql.indexOf('create or replace function public.obs_archive_policy()')
  const ate = sql.indexOf('\n$$;', de)
  if (de < 0 || ate < 0) throw new Error('obs_archive_policy() não encontrada na M3b')
  return sql.slice(de, ate + 4)
}

/** `raiz` é a raiz do repositório. Arquivo que falta é erro lançado. */
export function lerSqlDoEnsaio(raiz: string): { policySql: string; hashSql: string } {
  const migrations = join(raiz, 'supabase/migrations')
  const m3b = readdirSync(migrations).find(n => n.endsWith('_manutencao_m3b_arquivo.sql'))
  if (!m3b) throw new Error('a migration da M3b não está no repositório')
  return {
    policySql: policySqlDaM3b(readFileSync(join(migrations, m3b), 'utf8')),
    hashSql: readFileSync(join(raiz, 'supabase/sql/obs-archive-hash.sql'), 'utf8'),
  }
}
