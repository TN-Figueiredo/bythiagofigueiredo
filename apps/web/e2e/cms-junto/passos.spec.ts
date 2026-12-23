/**
 * Roteiro de 23/12, seção C. Fora deste arquivo, com o motivo:
 *  - passo 4, "cron sem registro mostra —": a base não tem o ramo newsletter-hub-crons;
 *  - passo 12, "blog do mais novo ao mais antigo": a base não tem o ramo blog-ordem;
 *  - passo 12, /waitlists/<slug>: o slug nasce no passo 11, que não está nesta suíte (nem o 8 e o 9).
 * Os links val-* vêm de semente.sql.
 */
import type { Page } from '@playwright/test'
import { subirSesFalso } from '../h4-home/ses-falso'
import { banco, expect, STAFF_EMAIL, test } from './apoio'

const UUID = '[0-9a-f]{8}-[0-9a-f-]{27}'
const GO = 'http://go.localhost:3997'
const CACHE_DO_RESOLVER = 31_000

/** Espera a server action responder: é o "salvou" comum a todas as telas. */
async function salvando(page: Page, acionar: () => Promise<void>) {
  const resposta = page.waitForResponse((r) => r.request().method() === 'POST' && !!r.request().headers()['next-action'])
  await acionar()
  expect((await resposta).status()).toBeLessThan(400)
}

async function link(id: string) {
  const { data, error } = await banco()
    .from('tracked_links')
    .select('code, title, destination_url, source_type, activates_at, click_limit, utm_id, active')
    .eq('id', id)
    .single()
  if (error) throw new Error(error.message)
  return data
}

async function criarLink(page: Page, titulo: string, preencher: () => Promise<void>) {
  await page.goto('/cms/links/new')
  const form = page.getByTestId('link-form')
  await form.locator('#destination_url').fill('http://localhost:3997/pt?de=criado')
  await form.locator('#title').fill(titulo)
  await preencher()
  await form.getByRole('button', { name: 'Create Link' }).click()
  await expect(page).toHaveURL(new RegExp(`/cms/links/${UUID}$`), { timeout: 30_000 })
  return page.url().split('/').pop()!
}

async function salvarLink(page: Page) {
  await salvando(page, () => page.getByTestId('link-form').getByRole('button', { name: 'Save Changes' }).click())
}

test('passo 2: todos os links da sidebar respondem 200', async ({ page }) => {
  await page.goto('/cms')
  const hrefs = await page.locator('nav[aria-label="CMS Navigation"] a').evaluateAll((as) => [
    ...new Set(as.map((a) => a.getAttribute('href') ?? '').filter((h) => h.startsWith('/'))),
  ])
  expect(hrefs.length).toBeGreaterThan(8)
  const ruins: string[] = []
  for (const h of hrefs) {
    const r = await page.request.get(h)
    if (r.status() !== 200 || (await r.text()).includes('Something went wrong')) ruins.push(`${h}: ${r.status()}`)
  }
  expect(ruins).toEqual([])
})

test('passo 3: editar o título do primeiro post persiste, e um rascunho novo aparece', async ({ page }) => {
  const db = banco()
  const { data: tr, error } = await db
    .from('blog_translations')
    .select('post_id')
    .eq('slug', 'primeiro-post')
    .single()
  if (error) throw new Error(error.message)
  const gravado = async () =>
    (await db.from('blog_translations').select('title').eq('post_id', tr.post_id).eq('locale', 'pt-BR').single()).data?.title

  await page.goto('/cms/blog')
  await expect(page.locator('nav[aria-label="CMS Navigation"]')).toBeVisible()
  await page.goto(`/cms/blog/${tr.post_id}/edit`)
  const lapis = page.getByTestId('editmode-toggle')
  if ((await lapis.getAttribute('aria-pressed')) !== 'true') await lapis.click()
  await page.getByTestId('stage-rascunho').click()
  const titulo = `Primeiro post editado ${Date.now()}`
  await page.getByTestId('doc-title').fill(titulo)
  await page.getByTestId('save-btn').click()
  await expect.poll(gravado, { timeout: 30_000 }).toBe(titulo)
  await page.reload()
  await page.getByTestId('stage-rascunho').click()
  await expect(page.getByTestId('doc-title')).toHaveValue(titulo)

  const novo = `Rascunho e2e ${Date.now()}`
  await page.goto('/cms/blog/new')
  await page.getByPlaceholder('Post title...').fill(novo)
  await page.getByPlaceholder('Post title...').blur()
  await expect(page).toHaveURL(new RegExp(`/cms/blog/${UUID}/edit`), { timeout: 30_000 })
  const id = page.url().match(new RegExp(UUID))![0]
  await expect
    .poll(async () => (await db.from('blog_posts').select('status').eq('id', id).single()).data?.status)
    .toBe('draft')
})

test('passo 4: criar edição e enviar teste, só para o SES falso', async ({ page }) => {
  const ses = await subirSesFalso(3098)
  try {
    await page.goto('/cms/newsletters?tab=automations')
    await expect(page.locator('nav[aria-label="CMS Navigation"]')).toBeVisible()
    await expect(page.getByText('Something went wrong')).toHaveCount(0)

    const assunto = `Edição e2e ${Date.now()}`
    await page.goto('/cms/newsletters/new')
    await page.getByLabel('Edition subject').fill(assunto)
    await page.getByLabel('Edition subject').blur()
    await expect(page).toHaveURL(new RegExp(`/cms/newsletters/${UUID}/edit`), { timeout: 30_000 })
    const id = page.url().match(new RegExp(UUID))![0]
    const edicao = async () =>
      (await banco().from('newsletter_editions').select('subject, status').eq('id', id).single()).data
    await expect.poll(async () => (await edicao())?.subject, { timeout: 30_000 }).toBe(assunto)

    await page.getByRole('button', { name: 'Preview', exact: true }).click()
    await page.getByRole('button', { name: 'Send Test' }).click()
    await page.getByPlaceholder('email@example.com').fill('val@test.example')
    await page.getByRole('button', { name: 'Send Test' }).last().click()
    await expect.poll(() => ses.enviados.length, { timeout: 30_000 }).toBe(1)
    expect(ses.enviados[0]!.subject).toContain(assunto)
    // Defeito da base: o campo "Send to" é ignorado; sendTestEmail manda sempre para o usuário logado.
    // Quando isso for consertado, trocar por val@test.example.
    expect(ses.enviados[0]!.to).toEqual([STAFF_EMAIL])
    expect((await edicao())?.status).toMatch(/^(idea|draft|ready)$/)
  } finally {
    await ses.fechar()
  }
})

test('passo 5: link "QR / impresso" e link agendado com limite não mudam ao salvar sem mexer', async ({ page }) => {
  const qr = await criarLink(page, 'E2E impresso', () =>
    page.getByTestId('link-form').getByRole('button', { name: /^(QR \/ impresso|Print)$/ }).click(),
  )
  expect((await link(qr)).source_type).toBe('print')
  await expect(page.getByText('QR / impresso').first()).toBeVisible()

  await page.goto('/cms/links/new')
  // +2 dias, no relógio do navegador (America/Sao_Paulo), no formato do datetime-local
  const quando = await page.evaluate(() => {
    const d = new Date(Date.now() + 2 * 86_400_000)
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
  })
  const agendado = await criarLink(page, 'E2E agendado', async () => {
    await page.locator('#activates_at').fill(quando)
    await page.locator('#click_limit').fill('5')
  })
  const antes = await link(agendado)
  expect(antes.click_limit).toBe(5)
  // São Paulo é UTC-3 o ano todo
  expect(new Date(antes.activates_at!).toISOString()).toBe(new Date(`${quando}:00-03:00`).toISOString())

  for (const [id, data] of [[qr, ''], [agendado, quando]] as const) {
    const linha = await link(id)
    await page.goto(`/cms/links/${id}/edit`)
    await expect(page.locator('#activates_at')).toHaveValue(data)
    await salvarLink(page)
    expect(await link(id)).toEqual(linha)
  }
})

test('passo 6: trocar destino, esvaziar título, desativar e religar', async ({ page, toleraConsole }) => {
  test.setTimeout(180_000)
  toleraConsole.push(/status of 410/)
  const id = await criarLink(page, 'E2E para editar', async () => {})
  const destino = 'http://localhost:3997/pt?de=editado'

  await page.goto(`/cms/links/${id}/edit`)
  await page.locator('#destination_url').fill(destino)
  await page.locator('#title').fill('')
  await salvarLink(page)
  const editado = await link(id)
  expect(editado.destination_url).toBe(destino)
  expect(editado.title || null).toBeNull()

  const alternar = async () => {
    await page.goto(`/cms/links/${id}/edit`)
    await page.locator('label[for="active"]').click()
    await salvarLink(page)
  }
  await alternar()
  expect((await link(id)).active).toBe(false)
  await page.waitForTimeout(CACHE_DO_RESOLVER)
  const morto = await page.goto(`${GO}/${editado.code}`)
  expect(morto!.status()).toBe(410)
  await expect(page.locator('body')).toContainText('this link has expired')

  await alternar()
  expect((await link(id)).active).toBe(true)
  await page.waitForTimeout(CACHE_DO_RESOLVER)
  await page.goto(`${GO}/${editado.code}`)
  await expect(page).toHaveURL(/\?de=editado/)
})

test('passo 7: agendado, expirado, com senha, com limite e inexistente', async ({ page, toleraConsole }) => {
  test.setTimeout(150_000)
  toleraConsole.push(/status of (404|410)/)

  await page.goto(`${GO}/val-agenda`)
  await expect(page.getByText('Este link ainda não está ativo.')).toBeVisible()
  const { data: agenda } = await banco().from('tracked_links').select('activates_at').eq('code', 'val-agenda').single()
  const emSaoPaulo = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(agenda!.activates_at))
  await expect(page.locator('time')).toContainText(emSaoPaulo)

  expect((await page.goto(`${GO}/val-expirado`))!.status()).toBe(410)

  await page.goto(`${GO}/val-senha`)
  await page.getByTestId('unlock-password').fill('errada')
  await page.getByTestId('unlock-submit').click()
  await expect(page.getByText('Incorrect password. Try again.')).toBeVisible()
  await page.getByTestId('unlock-password').fill('senha-local')
  await page.getByTestId('unlock-submit').click()
  await expect(page).toHaveURL(/\/pt\?de=val-senha/)

  await page.goto(`${GO}/val-limite`)
  await expect(page).toHaveURL(/\/pt\?de=val-limite/)
  await page.waitForTimeout(CACHE_DO_RESOLVER)
  expect((await page.goto(`${GO}/val-limite`))!.status()).toBe(410)
  await expect(page.locator('body')).toContainText('click limit')

  expect((await page.goto(`${GO}/nao-existe`))!.status()).toBe(404)
})

test('passo 10: biblioteca, seletor no editor e upload sem Blob falha com mensagem', async ({ page, toleraConsole }) => {
  // sem BLOB_READ_WRITE_TOKEN o envio tem de falhar; a tela registra a falha no console
  toleraConsole.push(/media-library|upload|blob/i)
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
    'base64',
  )
  const contar = async () => (await banco().from('media_assets').select('id', { count: 'exact', head: true })).count
  const antes = await contar()

  await page.goto('/cms/media')
  const entrada = page.getByTestId('media-file-input')
  // a biblioteca vazia abre o envio por um botão; com o envio já aberto o campo existe direto
  if (!(await entrada.count())) await page.getByRole('button', { name: /upload|enviar/i }).first().click()
  await entrada.setInputFiles({ name: 'e2e.png', mimeType: 'image/png', buffer: png })
  await page.getByTestId('alt-input').fill('Imagem de teste')
  await page.getByTestId('upload-submit').click()
  await expect(page.getByTestId('upload-form').locator('p.text-red-400')).not.toBeEmpty({ timeout: 30_000 })
  expect(await contar()).toBe(antes)

  const { data: tr } = await banco().from('blog_translations').select('post_id').eq('slug', 'primeiro-post').single()
  await page.goto(`/cms/blog/${tr!.post_id}/edit`)
  const lapis = page.getByTestId('editmode-toggle')
  if ((await lapis.getAttribute('aria-pressed')) !== 'true') await lapis.click()
  await page.getByTestId('stage-imagens').click()
  await page.getByRole('button', { name: 'Enviar imagem' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('passo 12: páginas públicas respondem 200 no idioma certo', async ({ page }) => {
  for (const [caminho, lang] of [
    ['/pt', /^pt/],
    ['/', /^en/],
    ['/pt/blog', /^pt/],
    ['/blog', /^en/],
    ['/pt/blog/primeiro-post', /^pt/],
  ] as const) {
    const r = await page.goto(caminho)
    expect(r!.status(), caminho).toBe(200)
    await expect(page.locator('html'), caminho).toHaveAttribute('lang', lang)
  }
})
