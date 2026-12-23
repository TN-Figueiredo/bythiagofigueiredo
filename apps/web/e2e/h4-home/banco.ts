/** Chama confere-banco.sh; lança se o Supabase local não for comprovadamente o deste repo. */
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

export function confereBanco() {
  execFileSync('bash', [resolve(__dirname, 'confere-banco.sh')], { stdio: 'inherit' })
}
