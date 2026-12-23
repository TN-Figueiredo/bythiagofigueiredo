/** Prova o banco e a trava ANTES de gravar; depois define a senha do staff semeado, sorteada a cada execução. */
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { confereBanco } from '../h4-home/banco'
import { banco, STAFF_ID } from './apoio'

export default async function globalSetup() {
  for (const p of ['../../.env.local', '../../../api/.env.local']) {
    if (existsSync(resolve(__dirname, p))) throw new Error('há .env.local na árvore servida: o e2e do CMS não roda com ele')
  }
  const log = process.env.TRAVA_LOG
  if (!log || !process.env.NODE_OPTIONS?.includes('trava-rede')) {
    throw new Error('rode antes `source e2e/cms-junto/ambiente.sh`: sem a trava de rede o teste não começa')
  }
  confereBanco()

  // a trava está mesmo recusando saída neste processo (os servidores são provados no teardown, pelo log)
  const saiu = await fetch('http://example.com', { signal: AbortSignal.timeout(10_000) }).then(
    () => true,
    () => false,
  )
  if (saiu || !readFileSync(log, 'utf-8').includes('BLOQUEADO example.com')) {
    throw new Error('a trava de rede não bloqueou uma saída de prova')
  }

  const senha = randomBytes(18).toString('base64url')
  const { error } = await banco().auth.admin.updateUserById(STAFF_ID, { password: senha, email_confirm: true })
  if (error) throw new Error(`não deu para definir a senha do staff semeado: ${error.message}`)
  process.env.E2E_CMS_SENHA = senha
}
