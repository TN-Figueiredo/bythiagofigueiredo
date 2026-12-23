/**
 * Home com dado: ordem dos posts, faixa do YouTube e um envio real do formulário com SES falso.
 * DEPENDE do ramo fix/h4-portao para os testes "ordem": sem ele o leitor ordena pela linha embutida
 * (achado I1) e o post antigo pode ir para o destaque. Enquanto o conserto não está na base, ficam em fixme (ver abaixo).
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { getSeedSiteId } from '../fixtures/seed-helpers'
import { ratioText } from './contraste'
import { APP_URL, SES_PORT } from './env'
import { subirSesFalso } from './ses-falso'
import { cliente, donoId, limpar, ok, semearCanalPt, semearPar, EMAIL_PREFIX } from './semente'

const temConsertoDeOrdem = readFileSync(resolve(__dirname, '../../lib/home/queries.ts'), 'utf-8').includes('home-featured-post-v3')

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
  const recentes = ok(
    await sb.from('blog_posts').select('id').eq('site_id', siteId).eq('status', 'published')
      .gte('published_at', new Date(Date.now() - 3600_000).toISOString()),
    'posts recentes',
  )
  if (recentes?.length) {
    throw new Error(`há ${recentes.length} post(s) publicado(s) na última hora no banco local: os testes de ordem ficariam ambíguos`)
  }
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
    // fora enquanto a base não tiver o conserto de fix/h4-portao (até 9207afc9c): a home ainda não ordena o destaque
    // pelo mais novo. O teste liga sozinho quando a chave de cache nova chegar em lib/home/queries.ts.
    test.fixme(!temConsertoDeOrdem, 'depende de fix/h4-portao, que não está nesta base')
    expect((await page.goto(HOME[lang]))?.status()).toBe(200)
    const destaque = page.locator('#destaque a.hm-card[href*="/blog/"]')
    const prefixo = lang === 'pt' ? '/pt' : ''
    await expect(destaque).toHaveAttribute('href', `${prefixo}/blog/${par[lang].novo}`)
    const lista = page.locator('#posts a.hm-card')
    await expect(lista.first()).toHaveAttribute('href', `${prefixo}/blog/${par[lang].antigo}`)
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

for (const tema of ['light', 'dark'] as const) {
  test(`(b) contraste do título do YouTube sobre a faixa, tema ${tema}`, async ({ page }) => {
    await page.goto(HOME.pt)
    await page.evaluate((th) => {
      document.documentElement.dataset.theme = th
      document.documentElement.classList.toggle('dark', th === 'dark')
    }, tema)
    await expect(page.locator('.hm-yt-h2')).toBeVisible()
    const r = await ratioText(page, '.hm-yt-h2')
    expect(r, 'título da faixa do YouTube').not.toBeNull()
    expect(r!.ratio, `fg ${r!.fg} / bg ${r!.bg}`).toBeGreaterThanOrEqual(4.5)
  })
}

// Marcas dos slots do blog e do AdSense. Os componentes de components/blog/ads não têm marca própria:
// soltos fora de um .blog-ad-slot, este teste não os vê.
const ANUNCIO = '[data-slot-key], .blog-ad-slot, ins.adsbygoogle'

test('sem slot de anúncio do blog nem do AdSense na home', async ({ page }) => {
  await page.goto(HOME.pt)
  await expect(page.locator('#destaque')).toBeVisible()
  await expect(page.locator(ANUNCIO)).toHaveCount(0)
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
      await sb.from('newsletter_subscriptions').select('status, newsletter_id, locale, confirmation_token_hash').eq('email', email),
      'inscrição',
    )
    expect(linhas).toEqual([
      { status: 'pending_confirmation', newsletter_id: tipo!.id, locale, confirmation_token_hash: expect.any(String) },
    ])

    const meus = ses.enviados.slice(antes)
    expect(meus.map((m) => m.to)).toEqual([[email]])
    // o token do link tem de ser o que foi gravado, senão a confirmação responde "Link não encontrado"
    const links = [...meus[0]!.html.matchAll(new RegExp(`${APP_URL}/newsletter/confirm/([^"'<\\s?#]+)`, 'g'))]
    const tokens = [...new Set(links.map((m) => m[1]!))]
    expect(tokens, 'um único token de confirmação no e-mail').toHaveLength(1)
    expect(createHash('sha256').update(tokens[0]!).digest('hex')).toBe(linhas![0]!.confirmation_token_hash)
  })
}
