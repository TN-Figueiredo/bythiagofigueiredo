/** Prova o banco ANTES de criar usuário; depois devolve o que uma fase "vazio" morta tenha deixado escondido. */
import type { FullConfig } from '@playwright/test'
import './env'
import setup from '../fixtures/global-setup'
import { confereBanco } from './banco'
import { restaurar } from './restaurar'
import { cliente } from './semente'

export default async function globalSetup(config: FullConfig) {
  confereBanco()
  await setup(config)
  await restaurar(cliente())
}
