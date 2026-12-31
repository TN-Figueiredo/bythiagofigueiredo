/** L103 (ensaiar-restauracao): o que os testes do banco descartável leem do repo. */
import { readFileSync } from 'node:fs'
import { HASH_SQL_CAMINHO, M3B_SQL } from './m3b'

/** O `create or replace function public.obs_archive_policy()` da M3b (a M5 só muda `released`, que o hash não lê). */
export function policySql(): string {
  const sql = M3B_SQL()
  const de = sql.indexOf('create or replace function public.obs_archive_policy()')
  const ate = sql.indexOf('\n$$;', de)
  if (de < 0 || ate < 0) throw new Error('obs_archive_policy() não encontrada na M3b')
  return sql.slice(de, ate + 4)
}

export const hashSql = (): string => readFileSync(HASH_SQL_CAMINHO, 'utf8')
