import { describe, it, expect, vi, beforeEach } from 'vitest'

/* Banco em memória: o bastante para savePost, addLocale e a publicação. */
type Linha = Record<string, unknown>
const h = vi.hoisted(() => ({
  posts: [] as Array<Record<string, unknown>>,
  txs: [] as Array<Record<string, unknown>>,
  depoisDoInsert: null as null | (() => void),
  carimbo: undefined as string | undefined,
}))

function from(nome: string) {
  const tabela = () => (nome === 'blog_posts' ? h.posts : nome === 'blog_translations' ? h.txs : [])
  const filtros: Array<(r: Linha) => boolean> = []
  let op: 'select' | 'insert' | 'update' | 'delete' = 'select'
  let valor: Linha = {}
  let devolve = false
  const exec = async () => {
    await Promise.resolve()
    if (op === 'insert') {
      if (tabela().some((r) => r.locale === valor.locale && (r.post_id === valor.post_id || r.slug === valor.slug))) {
        return { data: null, error: { code: '23505', message: 'duplicate' } }
      }
      const nova: Linha = { id: `tx-${tabela().length + 1}`, updated_at: h.carimbo, ...valor }
      tabela().push(nova)
      const devolvida = { ...nova }
      h.depoisDoInsert?.()
      return { data: [devolvida], error: null }
    }
    const alvo = tabela().filter((r) => filtros.every((f) => f(r)))
    if (op === 'update') alvo.forEach((r) => Object.assign(r, valor))
    if (op === 'delete') alvo.forEach((r) => tabela().splice(tabela().indexOf(r), 1))
    return { data: op === 'select' || devolve ? alvo.map((r) => ({ ...r })) : null, error: null }
  }
  const q: Record<string, unknown> = {}
  q.select = () => { devolve = true; return q }
  q.insert = (v: Linha) => { op = 'insert'; valor = v; return q }
  q.update = (v: Linha) => { op = 'update'; valor = v; return q }
  q.delete = () => { op = 'delete'; return q }
  q.eq = (c: string, v: unknown) => { if (!c.includes('.')) filtros.push((r) => r[c] === v); return q }
  q.in = (c: string, vs: unknown[]) => { filtros.push((r) => vs.includes(r[c])); return q }
  q.limit = () => q
  const um = async () => { const r = await exec(); return { data: r.data?.[0] ?? null, error: r.error } }
  q.single = um
  q.maybeSingle = um
  q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => exec().then(ok, ko)
  return q
}

vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: () => ({ from }) }))
vi.mock('@/lib/cms/auth-guards', () => ({ requireSiteAdminForRow: async () => ({ siteId: 's1' }) }))
vi.mock('@/lib/cms/site-context', () => ({ getSiteContext: async () => ({ siteId: 's1', defaultLocale: 'pt-BR' }) }))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({ requireSiteScope: async () => ({ ok: true }) }))
// Como o pacote: atualiza a tradução que existir, nunca insere.
vi.mock('@/lib/cms/repositories', () => ({
  postRepo: () => ({
    update: async (id: string, input: { translation: Linha }) => {
      h.txs.filter((r) => r.post_id === id && r.locale === input.translation.locale)
        .forEach((r) => Object.assign(r, input.translation))
    },
    publish: async (id: string) => {
      h.posts.filter((r) => r.id === id).forEach((r) => { r.status = 'published' })
      return { id, translations: [] }
    },
  }),
}))
vi.mock('@/lib/seo/cache-invalidation', () => ({ revalidateBlogPostSeo: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/lib/pipeline/blog-sync', () => ({ syncPipelineOnPostStatusChange: async () => {} }))

import { savePost, publishPost, saveCoverImage, saveDistributionPlan, savePostField } from '@/app/cms/(authed)/blog/[id]/edit/actions'
import { revalidateBlogPostSeo } from '@/lib/seo/cache-invalidation'
import * as Sentry from '@sentry/nextjs'
import { addLocale, bulkPublish, bulkArchive, changeTranslationLocale, movePost, removeTranslationLocale } from '@/app/cms/(authed)/blog/actions'

const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'body' }] }] }
const EN = { title: 'Hello', slug: 'hello', content_mdx: '', content_json: doc }
const en = () => h.txs.filter((r) => r.locale === 'en')

beforeEach(() => {
  h.posts.length = 0
  h.txs.length = 0
  h.depoisDoInsert = null
  h.carimbo = undefined
  h.posts.push({ id: 'p1', site_id: 's1', status: 'draft', locale: 'pt-BR' })
  h.txs.push({ id: 'tx-pt', post_id: 'p1', locale: 'pt-BR', title: 'Olá', slug: 'ola', content_mdx: 'corpo' })
})

describe('savePost cria o idioma que não existe', () => {
  it('grava a linha EN, sem trocar o idioma principal nem o PT', async () => {
    expect(await savePost('p1', 'en', EN)).toMatchObject({ ok: true })
    expect(en()).toHaveLength(1)
    expect(en()[0]).toMatchObject({ title: 'Hello', slug: 'hello' })
    expect(en()[0]!.content_html).toContain('body')
    expect(h.posts[0]!.locale).toBe('pt-BR')
    expect(h.txs[0]).toMatchObject({ title: 'Olá' })
  })

  it('aceita o código da tela e não duplica em dois salvamentos simultâneos', async () => {
    const r = await Promise.all([savePost('p1', 'en', EN), savePost('p1', 'en', EN)])
    expect(r.map((x) => x.ok)).toEqual([true, true])
    expect(en()).toHaveLength(1)
    await savePost('p1', 'pt', { title: 'Novo', slug: 'ola', content_mdx: '', content_json: doc })
    expect(h.txs).toHaveLength(2)
    expect(h.txs[0]).toMatchObject({ title: 'Novo' })
  })

  it.each(['published', 'scheduled', 'queued'])('post %s: erro próprio e nada gravado', async (status) => {
    h.posts[0]!.status = status
    expect(await savePost('p1', 'en', EN)).toMatchObject({ ok: false, error: 'post_live' })
    expect(en()).toHaveLength(0)
  })

  it('post que vai ao ar durante a criação: desfaz só a linha nova', async () => {
    h.depoisDoInsert = () => { h.posts[0]!.status = 'published' }
    expect(await savePost('p1', 'en', EN)).toMatchObject({ ok: false, error: 'post_live' })
    expect(h.txs.map((r) => r.locale)).toEqual(['pt-BR'])
  })

  it('slug já usado no idioma: mensagem própria', async () => {
    h.txs.push({ id: 'x', post_id: 'p2', locale: 'en', slug: 'hello' })
    expect(await savePost('p1', 'en', EN)).toMatchObject({ ok: false, error: 'slug_taken' })
  })

  it('addLocale segue a mesma regra', async () => {
    h.posts[0]!.status = 'scheduled'
    expect(await addLocale('p1', 'en')).toEqual({ ok: false, error: 'post_live' })
    expect(en()).toHaveLength(0)
    h.posts[0]!.status = 'draft'
    expect(await addLocale('p1', 'en')).toEqual({ ok: true })
    expect(await addLocale('p1', 'en')).toEqual({ ok: false, error: 'locale_exists' })
  })
})

describe('escrita com 0 linhas não é sucesso', () => {
  it('capa, plano e campo', async () => {
    h.posts.length = 0
    h.txs.length = 0
    expect((await saveCoverImage('p1', null)).ok).toBe(false)
    expect((await saveDistributionPlan('p1', {})).ok).toBe(false)
    expect((await savePostField('p1', 'en', 'category', 'tech')).ok).toBe(false)
    expect((await savePostField('p1', 'en', 'excerpt', 'x')).ok).toBe(false)
  })

  it('gravação do texto num post que já não existe', async () => {
    h.posts.length = 0
    expect(await savePost('p1', 'pt', { title: 'Novo', slug: 'ola', content_mdx: '', content_json: doc, category: 'tech' }))
      .toMatchObject({ ok: false, error: 'db_error' })
  })

  it('ações em lote e troca de idioma', async () => {
    expect((await bulkPublish(['sumiu'])).ok).toBe(false)
    expect((await bulkArchive(['sumiu'])).ok).toBe(false)
    expect(await changeTranslationLocale('p1', 'en', 'es')).toEqual({ ok: false, error: 'not_found' })
  })
})

describe('publicar com dois idiomas', () => {
  it.each([
    ['título', { title: '', content_mdx: 'x' }],
    ['corpo', { title: 'Hello', content_mdx: '', content_html: '<p></p>' }],
  ])('sem %s no EN não publica e diz qual falta', async (falta, campos) => {
    h.txs.push({ id: 'tx-en', post_id: 'p1', locale: 'en', slug: 'hello', ...campos })
    const r = await publishPost('p1')
    expect(r).toMatchObject({ ok: false, error: 'incomplete_language' })
    expect((r as { message: string }).message).toContain(`EN está sem ${falta}`)
    expect(h.posts[0]!.status).toBe('draft')
  })

  it('um idioma só segue igual, mesmo sem corpo', async () => {
    h.txs[0]!.content_mdx = ''
    expect(await publishPost('p1')).toBeUndefined()
    expect(h.posts[0]!.status).toBe('published')
  })

  it('movePost barra publicar e agendar, e deixa arquivar', async () => {
    h.txs.push({ id: 'tx-en', post_id: 'p1', locale: 'en', slug: 'hello', title: '', content_mdx: 'x' })
    for (const alvo of ['published', 'scheduled']) {
      h.posts[0]!.status = 'ready'
      expect(await movePost('p1', alvo, '2999-01-01T12:00:00.000Z')).toMatchObject({ ok: false, error: 'incomplete_language' })
      expect(h.posts[0]!.status).toBe('ready')
    }
    h.posts[0]!.status = 'draft'
    expect((await movePost('p1', 'archived')).ok).toBe(true)
  })

  it('bulkPublish barra o lote inteiro', async () => {
    h.posts.push({ id: 'p2', site_id: 's1', status: 'draft', locale: 'pt-BR' })
    h.txs.push({ id: 'tx-en', post_id: 'p1', locale: 'en', slug: 'hello', title: 'Hello', content_mdx: '' })
    const r = await bulkPublish(['p1', 'p2'])
    expect(r).toMatchObject({ ok: false, error: 'incomplete_language' })
    expect((r as { message: string }).message).toContain('EN está sem corpo')
    expect(h.posts.map((p) => p.status)).toEqual(['draft', 'draft'])
  })

  it('post que já está publicado segue atualizando', async () => {
    h.posts[0]!.status = 'published'
    h.txs.push({ id: 'tx-en', post_id: 'p1', locale: 'en', slug: 'hello', title: '', content_mdx: '' })
    expect(await publishPost('p1')).toBeUndefined()
  })
})

describe('remover idioma no servidor', () => {
  it('idioma nunca salvo: locale_not_found, mesmo sendo a única linha', async () => {
    expect(await removeTranslationLocale('p1', 'en')).toEqual({ ok: false, error: 'locale_not_found' })
    expect(h.txs).toHaveLength(1)
  })

  it('a única linha que existe não é apagada', async () => {
    expect(await removeTranslationLocale('p1', 'pt')).toEqual({ ok: false, error: 'last_locale' })
    expect(h.txs).toHaveLength(1)
  })

  it('aceita o código da tela', async () => {
    h.txs.push({ id: 'tx-2', post_id: 'p1', locale: 'en', title: 'Hi', slug: 'hi', content_mdx: 'b' })
    expect(await removeTranslationLocale('p1', 'pt')).toEqual({ ok: true })
    expect(h.txs.map((r) => r.locale)).toEqual(['en'])
    expect(h.posts[0]!.locale).toBe('en')
  })
})

describe('remover idioma limpa o cache público', () => {
  beforeEach(() => {
    vi.mocked(revalidateBlogPostSeo).mockReset()
    vi.mocked(Sentry.captureException).mockReset()
    h.posts[0]!.status = 'published'
    h.txs.push({ id: 'tx-2', post_id: 'p1', locale: 'en', title: 'Hi', slug: 'hi', content_mdx: 'b' })
  })

  it('o idioma removido e o que ficou', async () => {
    expect(await removeTranslationLocale('p1', 'en')).toEqual({ ok: true })
    expect(vi.mocked(revalidateBlogPostSeo).mock.calls).toEqual(expect.arrayContaining([
      ['s1', 'p1', 'en', 'hi'],
      ['s1', 'p1', 'pt-BR', 'ola'],
    ]))
  })

  it('falha na limpeza não vira erro, não pula o outro idioma e é registrada', async () => {
    const erro = new Error('cache')
    vi.mocked(revalidateBlogPostSeo).mockImplementationOnce(() => { throw erro })
    expect(await removeTranslationLocale('p1', 'en')).toEqual({ ok: true })
    expect(h.txs.map((r) => r.locale)).toEqual(['pt-BR'])
    expect(revalidateBlogPostSeo).toHaveBeenCalledTimes(2)
    expect(Sentry.captureException).toHaveBeenCalledWith(erro, expect.anything())
  })
})

describe('lote barrado diz qual post', () => {
  it('a mensagem começa pelo título', async () => {
    h.txs.push({ id: 'tx-2', post_id: 'p1', locale: 'en', title: '', slug: 'x', content_mdx: 'b' })
    const r = await bulkPublish(['p1'])
    expect(r).toMatchObject({ ok: false, error: 'incomplete_language' })
    expect((r as { message: string }).message).toMatch(/^"Olá": Não dá para publicar: EN está sem título/)
  })
})

describe('compensação só apaga a linha intocada', () => {
  it('linha regravada por outro salvamento antes de desfazer fica', async () => {
    h.depoisDoInsert = () => {
      h.posts[0]!.status = 'published'
      const nova = h.txs.find((r) => r.locale === 'en')!
      nova.updated_at = 'depois'
      nova.title = 'do outro salvamento'
    }
    h.carimbo = 'antes'
    expect(await savePost('p1', 'en', EN)).toEqual({ ok: false, error: 'post_live' })
    expect(en()).toHaveLength(1)
    expect(en()[0]!.title).toBe('do outro salvamento')
  })
})
