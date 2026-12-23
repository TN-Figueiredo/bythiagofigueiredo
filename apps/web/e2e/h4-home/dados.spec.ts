/**
 * Home com dado: ordem dos posts, faixa do YouTube e um envio real do formulário com SES falso.
 * DEPENDE do ramo fix/h4-portao para os testes "ordem": sem ele o leitor ordena pela linha embutida
 * (achado I1) e o post antigo pode ir para o destaque. Vermelho antes do merge é o esperado.
 */
import { test, expect } from '@playwright/test'
import { getSeedSiteId } from '../fixtures/seed-helpers'
import { APP_URL, SES_PORT } from './env'
import { subirSesFalso } from './ses-falso'
import { cliente, donoId, limpar, ok, semearCanalPt, semearPar, EMAIL_PREFIX } from './semente'

test.use({ storageState: { cookies: [], origins: [] } })
test.describe.configure({ mode: 'serial' })

const sb = cliente()
let siteId = ''
let ses: Awaited<ReturnType<typeof subirSesFalso>>
let par: Record<'pt' | 'en', { novo: string; antigo: string }>
let videos: string[] = []

test.beforeAll(async () => {
  ses = await subirSesFalso(SES_PORT)
  siteId = await getSeedSiteId(sb)
  await limpar(sb, siteId)
  const dono = await donoId(sb)
  // PT grava o novo antes do antigo; EN, o contrário
  par = {
    pt: await semearPar(sb, siteId, dono, 'pt-BR', ['novo', 'antigo']),
    en: await semearPar(sb, siteId, dono, 'en', ['antigo', 'novo']),
  }
  videos = await semearCanalPt(sb, siteId)
})

test.afterAll(async () => {
  if (siteId) await limpar(sb, siteId)
  await ses?.fechar()
})

const HOME = { pt: '/pt', en: '/' } as const

for (const lang of ['pt', 'en'] as const) {
  test(`ordem: o post mais novo está em "Em destaque" (${lang}) [depende de fix/h4-portao]`, async ({ page }) => {
    expect((await page.goto(HOME[lang]))?.status()).toBe(200)
    const destaque = page.locator('#destaque a.hm-card[href*="/blog/"]')
    await expect(destaque).toHaveAttribute('href', new RegExp(`/blog/${par[lang].novo}$`))
    const lista = page.locator('#posts a.hm-card')
    await expect(lista.first()).toHaveAttribute('href', new RegExp(`/blog/${par[lang].antigo}$`))
    await expect(page.locator(`#posts a[href$="/blog/${par[lang].novo}"]`)).toHaveCount(0)
  })
}

test('YouTube: o mais novo no destaque e os 3 seguintes na faixa (pt)', async ({ page }) => {
  await page.goto(HOME.pt)
  await expect(page.locator(`#destaque a[href*="${videos[0]}"]`)).toHaveCount(1)
  const faixa = page.locator('#youtube a.hm-yt-link')
  await expect(faixa).toHaveCount(3)
  for (const [i, id] of videos.slice(1).entries()) {
    await expect(faixa.nth(i)).toHaveAttribute('href', `https://www.youtube.com/watch?v=${id}`)
  }
})

for (const lang of ['pt', 'en'] as const) {
  test(`envio real do formulário: sucesso, linha pendente e e-mail no SES falso (${lang})`, async ({ page }) => {
    const locale = lang === 'pt' ? 'pt-BR' : 'en'
    const email = `${EMAIL_PREFIX}${lang}-${Date.now()}@test.example`
    const antes = ses.enviados.length
    const tipo = ok(
      await sb.from('newsletter_types').select('id').eq('site_id', siteId).eq('locale', locale)
        .eq('active', true).eq('is_internal', false).order('sort_order').order('id').limit(1).maybeSingle(),
      'newsletter principal',
    )
    expect(tipo, `há newsletter ativa em ${locale} no banco local`).not.toBeNull()

    await page.goto(HOME[lang])
    const form = page.locator('.hm-form--hero')
    await expect(form.locator('.hm-btn')).toBeEnabled()
    await form.locator('input[type="email"]').fill(email)
    await form.locator('.hm-btn').click()
    await expect(form.getByRole('status')).toBeVisible({ timeout: 20_000 })
    await expect(form.getByRole('alert')).toHaveCount(0)

    const linhas = ok(
      await sb.from('newsletter_subscriptions').select('status, newsletter_id, locale').eq('email', email),
      'inscrição',
    )
    expect(linhas).toEqual([{ status: 'pending_confirmation', newsletter_id: tipo!.id, locale }])

    const meus = ses.enviados.slice(antes)
    expect(meus.map((m) => m.to)).toEqual([[email]])
    expect(meus[0]!.html).toContain(`${APP_URL}/newsletter/confirm/`)
  })
}
