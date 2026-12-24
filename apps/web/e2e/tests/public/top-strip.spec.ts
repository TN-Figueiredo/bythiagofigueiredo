/**
 * Cabeçalho e faixa do idioma no celular (L34): uma linha só e alvos de toque de 44x44 sem sobreposição.
 * O toque é medido ponto a ponto por `elementFromPoint`: raio no link ou outro elemento por cima derrubam o teste.
 *
 * Roda no projeto `no-db` (sem sessão): `npx playwright test --project=no-db top-strip`.
 */
import { test, expect, type Locator } from '@playwright/test'

test.use({ storageState: { cookies: [], origins: [] } })

/**
 * Pontos do quadrado 44x44 (canto superior esquerdo do alvo) que NÃO acertam o próprio alvo.
 * `skipCorners` desconta só o que fica fora do canto arredondado (botão com borda visível).
 */
function misses(target: Locator, skipCorners: boolean): Promise<number> {
  return target.evaluate((el, skip) => {
    const r = el.getBoundingClientRect()
    const radius = skip ? parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0 : 0
    let n = 0
    for (let x = 0; x < 44; x++)
      for (let y = 0; y < 44; y++) {
        const dx = Math.max(radius - (x + 0.5), x + 0.5 - (44 - radius), 0)
        const dy = Math.max(radius - (y + 0.5), y + 0.5 - (44 - radius), 0)
        if (dx > 0 && dy > 0 && Math.hypot(dx, dy) > radius - 1) continue
        // Coordenada inteira: o Chromium testa o toque numa área de 1x1 a partir do ponto; em +0.5 a última
        // coluna invadiria o alvo vizinho encostado (gap 0) e acusaria perda que não existe.
        const hit = document.elementFromPoint(r.left + x, r.top + y)
        if (!hit || !el.contains(hit)) n++
      }
    return n
  }, skipCorners)
}

for (const width of [320, 360, 390, 768]) {
  for (const url of ['/', '/pt']) {
    test(`cabeçalho numa linha e alvos 44x44 sem sobreposição a ${width} px (${url})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(url)
      await page.evaluate(() => document.fonts.ready)

      const header = page.locator('header').first()
      const height = await header.evaluate((e) => e.getBoundingClientRect().height)
      expect(height, 'altura do cabeçalho (uma linha)').toBeLessThanOrEqual(62)

      const targets = {
        idioma: page.locator('.top-strip-bar a'),
        marca: header.getByRole('link', { name: 'by Thiago Figueiredo' }),
        tema: header.getByRole('button', { name: /^Switch to (light|dark) mode$/ }),
        menu: header.getByRole('button', { name: 'Open menu' }),
      }

      const boxes: { name: string; x: number; y: number; width: number; height: number }[] = []
      for (const [name, target] of Object.entries(targets)) {
        const box = (await target.boundingBox())!
        expect(box.width, `largura de ${name}`).toBeGreaterThanOrEqual(43.9)
        expect(box.height, `altura de ${name}`).toBeGreaterThanOrEqual(43.9)
        expect(box.x + box.width, `${name} dentro da tela`).toBeLessThanOrEqual(width + 0.5)
        expect(await misses(target, name !== 'idioma'), `pontos perdidos em ${name}`).toBe(0)
        boxes.push({ name, ...box })
      }

      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
          const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
          expect(w > 0.5 && h > 0.5, `${a.name} sobre ${b.name}`).toBe(false)
        }
      }
    })
  }
}
