/**
 * Home redesenhada (H4, T16): alvos de 44 px, contraste (spec §5.3), rolagem lateral (H7), h1 em 2 linhas,
 * teclado, JS desligado, widget do Turnstile em foco, altura do cabeçalho e folga do retrato.
 *
 * Roda no projeto `no-db` (sem sessão): `npx playwright test --project=no-db home-redesenho`.
 * Precisa do Supabase local DESTE repo (o site `localhost` resolve por `sites.domains`) e do `.env.test`
 * (chave de teste do Turnstile `1x00000000000000000000AA`: o widget só renderiza no foco do campo).
 * Dado: dois posts publicados (PT e EN) com título de 80 caracteres sem espaço, semeados aqui e apagados no fim.
 */
import { test, expect, type Page } from '@playwright/test'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { getSeedSiteId, seedBlogPost } from '../../fixtures/seed-helpers'

test.use({ storageState: { cookies: [], origins: [] } })

type Lang = 'pt' | 'en'
const HOME: Record<Lang, string> = { pt: '/pt', en: '/' }
const BLOG: Record<Lang, string> = { pt: '/pt/blog', en: '/blog' }
const LANGS: Lang[] = ['pt', 'en']
const THEMES = ['light', 'dark'] as const

const LONG_TITLE = 'Supercalifragilisticexpialidocious'.repeat(2) + 'AbcdefghijklmnopqrstuvwxyzAbcdefghij'

let sb: SupabaseClient
const seededPosts: string[] = []
const SLUG_PREFIX = 't16-longo-'

/** Apaga posts semeados (por id ou por prefixo de slug); qualquer erro de banco derruba o teste (falha alto). */
async function purge(ids: string[]) {
  if (ids.length === 0) return
  const t = await sb.from('blog_translations').delete().in('post_id', ids)
  if (t.error) throw new Error(`limpeza blog_translations: ${t.error.message}`)
  const p = await sb.from('blog_posts').delete().in('id', ids)
  if (p.error) throw new Error(`limpeza blog_posts: ${p.error.message}`)
}

test.beforeAll(async () => {
  sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const siteId = await getSeedSiteId(sb)
  // sobra de execução morta (Ctrl-C, CI cancelada): o afterAll não rodou, limpa por prefixo
  const { data: sobra, error: sobraErr } = await sb.from('blog_translations').select('post_id').like('slug', `${SLUG_PREFIX}%`)
  if (sobraErr) throw new Error(`busca de sobra: ${sobraErr.message}`)
  await purge([...new Set((sobra ?? []).map((r) => r.post_id as string))])
  const { data: users } = await sb.auth.admin.listUsers({ perPage: 1000 })
  const owner = users?.users.find((u) => u.email === 'e2e-admin@test.local')?.id
  if (!owner) throw new Error('e2e-admin@test.local não existe: o global-setup não rodou?')
  const stamp = Date.now()
  for (const locale of ['pt-BR', 'en'] as const) {
    const id = await seedBlogPost(
      sb,
      siteId,
      owner,
      { locale, title: `${LONG_TITLE} ${locale}`, slug: `${SLUG_PREFIX}${locale}-${stamp}`, content_mdx: '# Teste\n\ntexto' },
      { status: 'published', published_at: new Date(stamp - 24 * 3600 * 1000).toISOString() },
    )
    seededPosts.push(id)
  }
})

test.afterAll(async () => {
  if (!sb) return
  await purge(seededPosts)
})

async function open(page: Page, url: string, width: number, theme: 'light' | 'dark' = 'light', height = 900) {
  await page.setViewportSize({ width, height })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const res = await page.goto(url, { waitUntil: 'domcontentloaded' })
  expect(res?.status(), `${url} deve responder 200`).toBe(200)
  await page.evaluate((th) => {
    document.documentElement.dataset.theme = th
    document.documentElement.classList.toggle('dark', th === 'dark')
  }, theme)
  await expect(page.locator('h1').first()).toBeVisible()
  // formulário hidratado: o botão só habilita depois do useEffect
  await expect(page.locator('.hm-nl .hm-btn').first()).toBeEnabled()
}

// ───────────────────────── (a) alvos ≥ 44×44 no 390 ─────────────────────────
for (const lang of LANGS) {
  test(`(a) 0 alvos < 44x44 no 390 px (${lang})`, async ({ page }) => {
    await open(page, HOME[lang], 390)
    const small = await page.evaluate(() => {
      const out: string[] = []
      for (const el of document.querySelectorAll<HTMLElement>('a, button, input')) {
        if (el instanceof HTMLInputElement && el.type === 'hidden') continue
        const cs = getComputedStyle(el)
        if (cs.visibility === 'hidden' || cs.display === 'none') continue
        const r = el.getBoundingClientRect()
        if (r.width <= 1 || r.height <= 1) continue // skip-link e .hm-sr recortados
        if (r.bottom < 0 || r.right < 0) continue
        if (r.width < 43.5 || r.height < 43.5) {
          out.push(`${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}" ${r.width.toFixed(1)}x${r.height.toFixed(1)}`)
        }
      }
      return out
    })
    expect(small, `alvos pequenos:\n${small.join('\n')}`).toEqual([])
  })
}

// ───────────────────────── (b) contraste ─────────────────────────
type Rgba = [number, number, number, number]
const CONTRAST_JS = `
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0,0,1,1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0,0,1,1); const d = cx.getImageData(0,0,1,1).data; return [d[0],d[1],d[2],d[3]/255]; };
  const over = (top, bot) => { const a = top[3]; return [0,1,2].map(i => top[i]*a + bot[i]*(1-a)).concat([1]); };
  const bgOf = (el) => { const stack = []; for (let e = el; e; e = e.parentElement) { stack.push(rgba(getComputedStyle(e).backgroundColor)); } let acc = [255,255,255,1]; for (let i = stack.length-1; i >= 0; i--) acc = over(stack[i], acc); return acc; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4); }; return 0.2126*f(c[0]) + 0.7152*f(c[1]) + 0.0722*f(c[2]); };
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05); };
`

async function ratioText(page: Page, sel: string, bgSel?: string): Promise<{ ratio: number; fg: string; bg: string } | null> {
  return page.evaluate(
    ({ code, sel, bgSel }) => {
      const run = new Function('sel', 'bgSel', `${code}
        const el = document.querySelector(sel); if (!el) return null;
        const bgEl = bgSel ? document.querySelector(bgSel) : el; if (!bgEl) return null;
        const bg = bgOf(bgEl); const fgRaw = rgba(getComputedStyle(el).color); const fg = over(fgRaw, bg);
        return { ratio: ratio(fg, bg), fg: fg.map(Math.round).join(','), bg: bg.map(Math.round).join(',') };`)
      return run(sel, bgSel) as { ratio: number; fg: string; bg: string } | null
    },
    { code: CONTRAST_JS, sel, bgSel },
  )
}

for (const theme of THEMES) {
  test(`(b) contraste dos pares da §5.3, tema ${theme}`, async ({ page }) => {
    await open(page, HOME.pt, 1440, theme)
    const pairs: Array<{ nome: string; sel: string; min: number }> = [
      { nome: 'h1 sobre o fundo', sel: '.hm-hero-h1', min: 4.5 },
      { nome: 'legenda do polaroid', sel: '.hm-hero-cap strong', min: 4.5 },
      { nome: 'data/tagline do polaroid', sel: '.hm-hero-cap span, .hm-hero-cap small', min: 4.5 },
      { nome: 'título do fecho sobre a faixa', sel: '.hm-band-h', min: 4.5 },
      { nome: 'botão do fecho', sel: '.hm-form--close .hm-btn', min: 4.5 },
      { nome: 'título do YouTube sobre a faixa', sel: '.hm-yt-h2', min: 4.5 },
    ]
    const falhas: string[] = []
    for (const p of pairs) {
      const r = await ratioText(page, p.sel)
      if (!r) {
        // o YouTube some sem vídeo (regra da spec): não é par a medir. Os demais têm de existir.
        // DÍVIDA: seed-helpers não tem helper de vídeo e a home escolhe o canal pela ordem de vitrine
        // (semear canal mexeria no dos outros testes); par medido só na captura da T16 Step 4.
        if (p.sel === '.hm-yt-h2') continue
        falhas.push(`${p.nome}: seletor ${p.sel} não encontrado`)
        continue
      }
      if (r.ratio < p.min) falhas.push(`${p.nome}: ${r.ratio.toFixed(2)} < ${p.min} (fg ${r.fg} / bg ${r.bg})`)
    }
    expect(falhas, falhas.join('\n')).toEqual([])
  })

  test(`(b) foco no fecho tem contorno >= 3:1 sobre a faixa, tema ${theme}`, async ({ page }) => {
    await open(page, HOME.pt, 1440, theme)
    const input = page.locator('.hm-form--close input[type="email"]')
    await input.scrollIntoViewIfNeeded()
    await page.keyboard.press('Tab') // garante modalidade de teclado (focus-visible)
    await input.focus()
    const r = await page.evaluate(
      ({ code }) => {
        const run = new Function(`${code}
          const el = document.querySelector('.hm-form--close input[type="email"]');
          const cs = getComputedStyle(el);
          const bg = bgOf(document.querySelector('.hm-band'));
          const oc = over(rgba(cs.outlineColor), bg);
          return { ratio: ratio(oc, bg), width: parseFloat(cs.outlineWidth), style: cs.outlineStyle, color: oc.map(Math.round).join(',') };`)
        return run() as { ratio: number; width: number; style: string; color: string }
      },
      { code: CONTRAST_JS },
    )
    expect(r.style, 'contorno visível no foco').not.toBe('none')
    expect(r.width).toBeGreaterThanOrEqual(2)
    expect(r.ratio, `contorno ${r.color}`).toBeGreaterThanOrEqual(3)
  })
}

test('(b) par fixo: #A94410 sobre #EADFCB >= 4,5 no tema claro', async ({ page }) => {
  await open(page, HOME.pt, 1440, 'light')
  const r = await page.evaluate(
    ({ code }) => {
      const run = new Function(`${code}
        const probe = document.createElement('span');
        probe.style.cssText = 'color: var(--pb-accent-text); background: var(--pb-surf-yt);';
        document.body.appendChild(probe);
        const cs = getComputedStyle(probe);
        const fg = rgba(cs.color), bg = rgba(cs.backgroundColor);
        probe.remove();
        return { fg: fg.slice(0,3).join(','), bg: bg.slice(0,3).join(','), ratio: ratio(fg, bg) };`)
      return run() as { fg: string; bg: string; ratio: number }
    },
    { code: CONTRAST_JS },
  )
  expect(r.fg, '--pb-accent-text claro = #A94410').toBe('169,68,16')
  expect(r.bg, '--pb-surf-yt claro = #EADFCB').toBe('234,223,203')
  expect(r.ratio).toBeGreaterThanOrEqual(4.5)
})

// ───────────────────────── (c) sem rolagem lateral ─────────────────────────
for (const lang of LANGS) {
  for (const theme of THEMES) {
    for (const width of [320, 360, 390, 1440]) {
      for (const menu of [false, true]) {
        if (menu && width >= 1120) continue // o menu hambúrguer só existe abaixo de 1120
        test(`(c) sem rolagem lateral ${width}px ${lang} ${theme} menu ${menu ? 'aberto' : 'fechado'}`, async ({ page }) => {
          await open(page, HOME[lang], width, theme)
          if (menu) {
            await page.getByRole('button', { name: /open menu|abrir menu/i }).click()
            await expect(page.getByRole('dialog')).toBeVisible()
          }
          const m = await page.evaluate(() => ({
            sw: document.documentElement.scrollWidth,
            cw: document.documentElement.clientWidth,
            bsw: document.body.scrollWidth,
          }))
          expect(m.sw, `scrollWidth ${m.sw} vs clientWidth ${m.cw} (body ${m.bsw})`).toBeLessThanOrEqual(m.cw)
        })
      }
    }
  }
}

test('(c) a lista de posts com título de 80 caracteres sem espaço não estoura a 320', async ({ page }) => {
  for (const lang of LANGS) {
    await open(page, HOME[lang], 320)
    const achou = await page.getByText(LONG_TITLE.slice(0, 30)).count()
    expect(achou, `post semeado (${lang}) aparece na home`).toBeGreaterThan(0)
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
    expect(m.sw, `${lang}: scrollWidth ${m.sw} vs clientWidth ${m.cw}`).toBeLessThanOrEqual(m.cw)
  }
})

// ───────── (g) com o campo em FOCO (widget do Turnstile renderizado): sem estouro a 320, 360 e 375 ─────────
for (const lang of LANGS) {
  for (const form of ['hero', 'close'] as const) {
   for (const width of [320, 360, 375]) {
    test(`(g) campo em foco + widget (${form}), scrollWidth <= clientWidth a ${width}px ${lang}`, async ({ page }) => {
      await open(page, HOME[lang], width)
      const field = page.locator(`.hm-form--${form} input[type="email"]`)
      await field.scrollIntoViewIfNeeded()
      await field.focus()
      // o widget só existe depois do foco: iframe da Cloudflare dentro de .hm-widget (precisa de rede)
      const frame = page.locator(`.hm-form--${form} .hm-widget iframe`)
      await expect(frame, 'widget do Turnstile renderizou').toBeVisible({ timeout: 20_000 })
      await expect.poll(async () => (await frame.boundingBox())?.width ?? 0, { message: 'iframe com largura' }).toBeGreaterThan(0)
      const m = await page.evaluate((f) => {
        const w = document.querySelector<HTMLElement>(`.hm-form--${f} .hm-widget`)
        const ifr = w?.querySelector('iframe')
        return {
          sw: document.documentElement.scrollWidth,
          cw: document.documentElement.clientWidth,
          widgetRight: w ? w.getBoundingClientRect().right : null,
          iframeRight: ifr ? ifr.getBoundingClientRect().right : null,
          size: w?.dataset.size ?? null,
        }
      }, form)
      const msg = `scrollWidth ${m.sw} > clientWidth ${m.cw} (widget ${m.size}, right ${m.widgetRight}, iframe ${m.iframeRight})`
      expect(m.sw, msg).toBeLessThanOrEqual(m.cw)
      expect(m.iframeRight ?? 0, msg).toBeLessThanOrEqual(m.cw)
    })
   }
  }
}

// ───────────────────────── (d) h1 em 2 linhas ─────────────────────────
for (const lang of LANGS) {
  for (const width of [901, 920, 1024, 1100, 1440]) {
    test(`(d) h1 em 2 linhas a ${width}px ${lang}`, async ({ page }) => {
      await open(page, HOME[lang], width)
      const lines = await page.evaluate(() => {
        const h1 = document.querySelector('.hm-hero-h1')!
        const tops = new Set<number>()
        const range = document.createRange()
        range.selectNodeContents(h1)
        for (const r of range.getClientRects()) if (r.width > 1) tops.add(Math.round(r.top / 4))
        return tops.size
      })
      expect(lines).toBe(2)
    })
  }
}

// ───────────────────────── (e) teclado ─────────────────────────
test('(e) Esc fecha o menu, o foco volta ao botão e aria-expanded alterna', async ({ page }) => {
  await open(page, HOME.pt, 390)
  const btn = page.getByRole('button', { name: /open menu|abrir menu/i })
  await expect(btn).toHaveAttribute('aria-expanded', 'false')
  await btn.click()
  await expect(btn).toHaveAttribute('aria-expanded', 'true')
  const panel = await btn.getAttribute('aria-controls')
  expect(panel, 'aria-controls aponta para o painel').toBeTruthy()
  await expect(page.locator(`[id="${panel}"]`)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(btn).toHaveAttribute('aria-expanded', 'false')
  await expect(btn).toBeFocused()
})

for (const lang of LANGS) {
  test(`(e) ordem de Tab do topo: h1, campo, botão, links (${lang})`, async ({ page }) => {
    // a ordem medida é a do DOM do produto: sem o iframe da Cloudflare (que entra no foco do campo e é focável)
    await page.route('https://challenges.cloudflare.com/**', (r) => r.abort())
    await open(page, HOME[lang], 1440)
    await page.locator('h1').first().evaluate((h) => {
      h.setAttribute('tabindex', '-1')
      ;(h as HTMLElement).focus()
    })
    const desc = () =>
      page.evaluate(() => {
        const a = document.activeElement as HTMLElement | null
        return a ? `${a.tagName.toLowerCase()}${a instanceof HTMLInputElement ? `[${a.type}]` : ''}${a instanceof HTMLButtonElement ? `[${a.type}]` : ''}${a.closest('main') ? '@main' : ''}` : 'none'
      })
    expect(await desc()).toMatch(/^h1/)
    await page.keyboard.press('Tab')
    expect(await desc(), '1º Tab depois do h1 = campo de e-mail').toBe('input[email]@main')
    await page.keyboard.press('Tab')
    expect(await desc(), '2º Tab = botão de enviar').toBe('button[submit]@main')
    await page.keyboard.press('Tab')
    const third = await desc()
    expect(third, '3º Tab = link (carta, seção ou rodapé), nunca o retrato').toMatch(/^a/)
  })
}

// ───────────────────────── (f) JS desligado ─────────────────────────
test('(f) sem JS: botão desabilitado, nenhum POST e nenhuma navegação extra', async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const posts: string[] = []
  const docs: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST') posts.push(r.url())
    if (r.resourceType() === 'document') docs.push(`${r.method()} ${r.url()}`)
  })
  try {
    const res = await page.goto(HOME.pt, { waitUntil: 'load' })
    expect(res?.status()).toBe(200)
    const inicial = docs.length
    const btn = page.locator('.hm-form--hero .hm-btn')
    await expect(btn).toBeDisabled()
    await page.locator('.hm-form--hero input[type="email"]').fill('semjs@example.com')
    await btn.click({ force: true, timeout: 2000 }).catch(() => undefined)
    await page.locator('.hm-form--hero input[type="email"]').press('Enter')
    await page.waitForLoadState('load')
    // o envio nativo (sem method/action) seria um GET ?email= para a mesma URL: vazaria o e-mail
    expect(page.url(), 'e-mail não pode ir para a URL').not.toContain('email=')
    expect(docs.slice(inicial), `navegações de documento extras: ${docs.slice(inicial).join(', ')}`).toEqual([])
    expect(posts, `POSTs sem JS: ${posts.join(', ')}`).toEqual([])
  } finally {
    await ctx.close()
  }
})

// ───────────────────────── (h) cabeçalho ≤ 64 px, uma linha ─────────────────────────
for (const lang of LANGS) {
  for (const route of ['home', 'blog'] as const) {
    for (const width of [320, 375, 768, 1023, 1024, 1100, 1119, 1120, 1280]) {
      test(`(h) cabeçalho <= 64 px e uma linha a ${width}px em ${route} ${lang}`, async ({ page }) => {
        await open(page, route === 'home' ? HOME[lang] : BLOG[lang], width)
        const m = await page.evaluate(() => {
          const h = document.querySelector('header')!
          const r = h.getBoundingClientRect()
          const centers: number[] = []
          for (const el of h.querySelectorAll<HTMLElement>('a, button')) {
            const b = el.getBoundingClientRect()
            const cs = getComputedStyle(el)
            if (b.width <= 1 || b.height <= 1 || cs.visibility === 'hidden' || cs.display === 'none') continue
            centers.push(b.top + b.height / 2)
          }
          return { height: r.height, spread: centers.length ? Math.max(...centers) - Math.min(...centers) : 0, n: centers.length }
        })
        expect(m.n, 'cabeçalho tem itens visíveis').toBeGreaterThan(0)
        expect(m.height, `altura ${m.height}`).toBeLessThanOrEqual(64)
        expect(m.spread, `itens em mais de uma linha (dispersão vertical ${m.spread})`).toBeLessThanOrEqual(8)
      })
    }
  }
}

// ───────────────────────── (i) folga h1 × polaroid ─────────────────────────
for (const lang of LANGS) {
  for (const width of [1200, 1280, 1366, 1440]) {
    test(`(i) folga >= 40 px entre h1 e polaroid a ${width}px ${lang}`, async ({ page }) => {
      await open(page, HOME[lang], width)
      const gap = await page.evaluate(() => {
        const h1 = document.querySelector('.hm-hero-h1')!
        const range = document.createRange()
        range.selectNodeContents(h1)
        let L = Infinity, R = -Infinity, T = Infinity, B = -Infinity
        for (const r of range.getClientRects()) {
          if (r.width <= 1) continue
          L = Math.min(L, r.left); R = Math.max(R, r.right); T = Math.min(T, r.top); B = Math.max(B, r.bottom)
        }
        const p = document.querySelector('.hm-hero-side')!.getBoundingClientRect() // caixa do envelope girado (conservadora)
        const dx = Math.max(0, p.left - R, L - p.right)
        const dy = Math.max(0, p.top - B, T - p.bottom)
        return { gap: dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy), dx, dy }
      })
      expect(gap.gap, `dx ${gap.dx.toFixed(1)} dy ${gap.dy.toFixed(1)}`).toBeGreaterThanOrEqual(40)
    })
  }
}
