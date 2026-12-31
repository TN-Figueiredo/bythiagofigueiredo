/** L103 (ensaiar-restauracao): o que os testes do banco descartável leem do repo. */
import { readFileSync } from 'node:fs'
import { policySqlDaM3b } from '../../src/lib/youtube/observatorio/arquivo/ensaio/policy'
import { HASH_SQL_CAMINHO, M3B_SQL } from './m3b'

export const policySql = (): string => policySqlDaM3b(M3B_SQL())

export const hashSql = (): string => readFileSync(HASH_SQL_CAMINHO, 'utf8')
