import { expect, STAFF_EMAIL, test } from './apoio'

test('passo 1: login pela tela leva ao dashboard com a sidebar de administrador', async ({ page }) => {
  await page.goto('/cms/login?next=%2Fcms')
  await page.locator('input[type="email"]').fill(STAFF_EMAIL)
  await page.locator('input[type="password"]').fill(process.env.E2E_CMS_SENHA!)
  await page.locator('button[type="submit"]').click()
  await expect(page).toHaveURL(/\/cms\/?(\?|$)/, { timeout: 30_000 })
  const nav = page.locator('nav[aria-label="CMS Navigation"]')
  await expect(nav.locator('a[href="/cms/blog"]')).toBeVisible()
  await expect(nav.locator('a[href^="/cms/settings"]').first()).toBeVisible()
  await page.context().storageState({ path: 'e2e/.auth/cms-junto.json' })
})
