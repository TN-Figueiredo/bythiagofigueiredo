/** O teardown apaga usuários e conteúdo de teste: só depois de provar o banco. */
import './env'
import teardown from '../fixtures/global-teardown'
import { confereBanco } from './banco'

export default async function globalTeardown() {
  confereBanco()
  await teardown()
}
