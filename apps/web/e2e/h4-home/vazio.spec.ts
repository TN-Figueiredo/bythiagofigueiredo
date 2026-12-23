/**
 * Home vazia: sem post, sem vídeo, sem Instagram e sem newsletter ativa → 200 e as seções somem.
 * Esconde o que há (status/active/is_hidden) e devolve no fim. O que foi mexido fica em
 * e2e/.auth/h4-vazio-restaurar.json até ser devolvido; execução morta é restaurada na seguinte.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { test, expect } from '@playwright/test'
import { getSeedSiteId } from '../fixtures/seed-helpers'
import './env'
import { cliente, limpar, ok } from './semente'

test.use({ storageState: { cookies: [], origins: [] } })

const sb = cliente()
const DIARIO = resolve(__dirname, '../.auth/h4-vazio-restaurar.json')
const ALVOS = [
  { tabela: 'blog_posts', coluna: 'status', ligado: 'published', desligado: 'draft' },
  { tabela: 'newsletter_types', coluna: 'active', ligado: true, desligado: false },
  { tabela: 'youtube_videos', coluna: 'is_hidden', ligado: false, desligado: true },
] as const

async function restaurar() {
  if (!existsSync(DIARIO)) return
  const feito = JSON.parse(readFileSync(DIARIO, 'utf-8')) as Record<string, string[]>
  for (const a of ALVOS) {
    const ids = feito[a.tabela] ?? []
    if (ids.length) ok(await sb.from(a.tabela).update({ [a.coluna]: a.ligado }).in('id', ids), `restaurar ${a.tabela}`)
  }
  rmSync(DIARIO)
}

test.beforeAll(async () => {
  const siteId = await getSeedSiteId(sb)
  await restaurar()
  await limpar(sb, siteId)
  const ig = ok(await sb.from('instagram_accounts').select('id').eq('site_id', siteId), 'instagram')
  if (ig?.length) throw new Error('o banco local tem conta do Instagram neste site: a fase vazio exige nenhuma')
  const feito: Record<string, string[]> = {}
  for (const a of ALVOS) {
    const rows = ok(await sb.from(a.tabela).select('id').eq('site_id', siteId).eq(a.coluna, a.ligado), a.tabela)
    feito[a.tabela] = (rows ?? []).map((r) => r.id as string)
  }
  mkdirSync(dirname(DIARIO), { recursive: true })
  writeFileSync(DIARIO, JSON.stringify(feito))
  for (const a of ALVOS) {
    const ids = feito[a.tabela]!
    if (ids.length) ok(await sb.from(a.tabela).update({ [a.coluna]: a.desligado }).in('id', ids), `esconder ${a.tabela}`)
  }
})

test.afterAll(restaurar)

for (const [lang, url] of [['pt', '/pt'], ['en', '/']] as const) {
  test(`home vazia responde 200, sem seções e com inscrições pausadas (${lang})`, async ({ page }) => {
    const erros: string[] = []
    page.on('pageerror', (e) => erros.push(e.message))
    expect((await page.goto(url))?.status()).toBe(200)
    await expect(page.locator('h1')).toBeVisible()
    for (const sel of ['#destaque', '#posts', '#youtube', '#instagram', '.hm-close']) {
      await expect(page.locator(sel), sel).toHaveCount(0)
    }
    const form = page.locator('.hm-form--hero')
    await expect(form.locator('input[type="email"]')).toBeDisabled()
    await expect(form.locator('.hm-btn')).toBeDisabled()
    await expect(form.locator('.hm-msg')).toBeVisible()
    await expect(form.getByRole('alert'), 'pausada não é falha de leitura').toHaveCount(0)
    expect(erros).toEqual([])
  })
}
