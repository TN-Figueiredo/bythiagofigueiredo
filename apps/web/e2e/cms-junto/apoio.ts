/**
 * `test` do e2e do CMS: toda chamada externa do navegador é respondida localmente, e o teste reprova com
 * erro no console, exceção na página ou resposta 5xx. Banco local conferido por service role.
 */
import { createClient } from '@supabase/supabase-js'
import { test as base, expect } from '@playwright/test'

export { expect }
export const STAFF_ID = '00000000-0000-0000-0000-000000000001'
export const STAFF_EMAIL = 'thiago@bythiagofigueiredo.com' // semeado por supabase/seeds/dev.sql
export const EXTERNA = /^https?:\/\/(?!([a-z0-9-]+\.)*localhost[:/]|127\.0\.0\.1[:/])/

export function banco() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
  if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) throw new Error('só contra o Supabase local')
  return createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
}

export const test = base.extend<{ toleraConsole: RegExp[]; vigia: void }>({
  // o teste que ESPERA 404/410 acrescenta aqui a mensagem que o Chromium põe no console
  toleraConsole: async ({}, use) => {
    await use([])
  },
  vigia: [
    async ({ context, toleraConsole }, use, info) => {
      const erros: string[] = []
      const externas = new Set<string>()
      await context.route(EXTERNA, async (rota) => {
        externas.add(new URL(rota.request().url()).hostname)
        const tipo = rota.request().resourceType()
        const corpo = { script: 'application/javascript', stylesheet: 'text/css', document: 'text/html' }[tipo as 'script']
        await rota.fulfill({ status: 200, contentType: corpo ?? 'text/plain', body: '' })
      })
      context.on('console', (m) => {
        if (m.type() === 'error') erros.push(`console: ${m.text()}`)
      })
      context.on('weberror', (e) => erros.push(`exceção: ${e.error().message}`))
      context.on('response', (r) => {
        if (r.status() >= 500) erros.push(`${r.status()} ${new URL(r.url()).pathname}`)
      })
      await use()
      if (externas.size) info.annotations.push({ type: 'externas simuladas', description: [...externas].join(', ') })
      expect(erros.filter((e) => !toleraConsole.some((r) => r.test(e)))).toEqual([])
    },
    { auto: true },
  ],
})
