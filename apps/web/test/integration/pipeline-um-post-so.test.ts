/**
 * Integração (banco local): um item do pipeline vira um post só, mesmo com duas aberturas ao mesmo tempo.
 *
 * Run: HAS_LOCAL_DB=1 npx vitest run test/integration/pipeline-um-post-so.test.ts
 * CI:  pulado (HAS_LOCAL_DB ausente)
 */
import { randomUUID } from 'node:crypto'
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { skipIfNoLocalDb } from '../helpers/db-skip'
import { SUPABASE_URL, SERVICE_KEY, seedSite, insertAuthUser, deleteAuthUser } from '../helpers/db-seed'
import { apagarSitesDeTeste } from '../helpers/limpa-cena'

const ctx = vi.hoisted(() => ({
  siteId: 'unset',
  userId: 'unset',
  // Roda depois da leitura do item e antes da criação do post.
  antesDeCriar: async () => {},
  // Roda depois de o post existir e antes do vínculo real.
  antesDeVincular: async (_itemId: string, _postId: string) => {},
}))
vi.mock('@/lib/cms/site-context', () => ({ getSiteContext: async () => ({ siteId: ctx.siteId, defaultLocale: 'pt-BR' }) }))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({ requireSiteScope: async () => ({ ok: true }) }))
vi.mock('@tn-figueiredo/auth-nextjs', () => ({
  requireSiteScope: async () => ({ ok: true }),
  createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: ctx.userId } } }) } }),
}))
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [], set: vi.fn() }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/lib/pipeline/draft-to-blog', () => ({
  prepareBlogTranslationPatch: async () => { await ctx.antesDeCriar(); return null },
}))
vi.mock('@/lib/pipeline/blog-link', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/pipeline/blog-link')>()
  return {
    ...real,
    linkPostToItem: async (...args: Parameters<typeof real.linkPostToItem>) => {
      await ctx.antesDeVincular(args[0], args[1])
      return real.linkPostToItem(...args)
    },
  }
})

import * as Sentry from '@sentry/nextjs'
import { createPostFromPipeline } from '../../src/app/cms/(authed)/blog/actions'

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

describe.skipIf(skipIfNoLocalDb())('um item, um post', () => {
  const suffix = Math.random().toString(36).slice(2, 8)

  const itemNovo = async (nome: string) => {
    const { data, error } = await db
      .from('content_pipeline')
      .insert({ site_id: ctx.siteId, code: `um-${nome}-${suffix}`, format: 'blog_post', stage: 'idea', language: 'pt-br', title_pt: `Item ${nome}` })
      .select('id')
      .single()
    if (error) throw error
    return data.id as string
  }

  const postsDoSite = async () => {
    const { data, error } = await db.from('blog_posts').select('id').eq('site_id', ctx.siteId)
    if (error) throw error
    return data.map((p) => p.id as string)
  }

  beforeEach(() => {
    ctx.antesDeCriar = async () => {}
    ctx.antesDeVincular = async () => {}
    vi.mocked(Sentry.captureException).mockClear()
  })

  const amanha = () => new Date(Date.now() + 86_400_000).toISOString()

  const postExiste = async (id: string) => {
    const { data, error } = await db.from('blog_posts').select('id').eq('id', id)
    if (error) throw error
    return data.length === 1
  }

  const gravaPost = async (id: string, patch: Record<string, unknown>) => {
    const { error } = await db.from('blog_posts').update(patch).eq('id', id).select('id').single()
    if (error) throw error
  }

  const apagaItem = async (id: string) => {
    const { error } = await db.from('content_pipeline').delete().eq('id', id)
    if (error) throw error
  }

  beforeAll(async () => {
    ctx.siteId = (await seedSite(db, { domains: [`um-post-${suffix}.test`] })).siteId
    ctx.userId = await insertAuthUser(`um-post-${suffix}@x.test`, randomUUID())
    const { error } = await db
      .from('authors')
      .insert({ site_id: ctx.siteId, name: 'Autora', display_name: 'Autora', slug: `autora-um-${suffix}`, sort_order: 0, is_default: true })
    if (error) throw error
  })

  afterAll(async () => {
    if (ctx.siteId === 'unset') return
    await db.from('content_pipeline').delete().eq('site_id', ctx.siteId)
    await db.from('blog_posts').delete().eq('site_id', ctx.siteId)
    await db.from('authors').delete().eq('site_id', ctx.siteId)
    await apagarSitesDeTeste('id = $1', [ctx.siteId])
    await deleteAuthUser(ctx.userId)
  })

  it('duas chamadas ao mesmo tempo deixam um post só e devolvem o mesmo id', async () => {
    const itemId = await itemNovo('corrida')
    const antes = await postsDoSite()
    // As duas só seguem depois de ambas lerem o item livre; a segunda sai um pouco depois (o slug usa o relógio).
    let chegaram = 0
    let liberar!: () => void
    const ambas = new Promise<void>((r) => { liberar = r })
    ctx.antesDeCriar = async () => {
      const ordem = ++chegaram
      if (ordem === 2) liberar()
      await ambas
      if (ordem === 2) await new Promise((r) => setTimeout(r, 20))
    }

    const [a, b] = await Promise.all([
      createPostFromPipeline(ctx.siteId, itemId, 'pt-BR'),
      createPostFromPipeline(ctx.siteId, itemId, 'pt-BR'),
    ])

    const novos = (await postsDoSite()).filter((id) => !antes.includes(id))
    expect(novos).toHaveLength(1)
    expect(a).toEqual({ ok: true, postId: novos[0] })
    expect(b).toEqual({ ok: true, postId: novos[0] })
    const { data } = await db.from('content_pipeline').select('blog_post_id').eq('id', itemId).single()
    expect(data!.blog_post_id).toBe(novos[0])
  })

  it('erro no vínculo não deixa post solto', async () => {
    const itemId = await itemNovo('sumido')
    const antes = await postsDoSite()
    // O item some entre a leitura e o vínculo.
    ctx.antesDeCriar = async () => {
      const { error } = await db.from('content_pipeline').delete().eq('id', itemId)
      if (error) throw error
    }

    expect(await createPostFromPipeline(ctx.siteId, itemId, 'pt-BR')).toEqual({ ok: false, error: 'Pipeline item not found' })
    expect(await postsDoSite()).toEqual(antes)
  })

  it('data pedida e não agendada vem marcada', async () => {
    const itemId = await itemNovo('data')
    const r = await createPostFromPipeline(ctx.siteId, itemId, 'pt-BR', amanha())
    expect(r).toEqual({ ok: true, postId: expect.any(String), notScheduled: true })
  })

  it('quem perde a corrida com data também recebe a marca', async () => {
    const itemId = await itemNovo('perde')
    let vencedor = ''
    ctx.antesDeVincular = async () => {
      ctx.antesDeVincular = async () => {}
      const outra = await createPostFromPipeline(ctx.siteId, itemId, 'en')
      if (!outra.ok) throw new Error(outra.error)
      vencedor = outra.postId
    }
    const r = await createPostFromPipeline(ctx.siteId, itemId, 'pt-BR', amanha())
    expect(r).toEqual({ ok: true, postId: vencedor, notScheduled: true })
  })

  it('item já vinculado devolve o mesmo post sem criar outro', async () => {
    const itemId = await itemNovo('repetido')
    const primeiro = await createPostFromPipeline(ctx.siteId, itemId, 'pt-BR')
    if (!primeiro.ok) throw new Error(primeiro.error)
    const antes = await postsDoSite()

    expect(await createPostFromPipeline(ctx.siteId, itemId, 'pt-BR')).toEqual({ ok: true, postId: primeiro.postId })
    expect(await createPostFromPipeline(ctx.siteId, itemId, 'pt-BR', amanha())).toEqual({ ok: true, postId: primeiro.postId, notScheduled: true })
    expect(await postsDoSite()).toEqual(antes)
  })

  it('post que outro item já usa não é apagado', async () => {
    const itemId = await itemNovo('dup-a')
    const outroId = await itemNovo('dup-b')
    let novo = ''
    ctx.antesDeVincular = async (_item, postId) => {
      novo = postId
      const { error } = await db.from('content_pipeline').update({ blog_post_id: postId }).eq('id', outroId).select('id').single()
      if (error) throw error
    }

    expect((await createPostFromPipeline(ctx.siteId, itemId, 'pt-BR')).ok).toBe(false)
    expect(await postExiste(novo)).toBe(true)
  })

  it.each([
    ['saiu de idea', { status: 'draft' }],
    ['tem data de publicação', { published_at: new Date().toISOString() }],
  ])('post que %s não é apagado pela compensação', async (nome, patch) => {
    const itemId = await itemNovo(`mexido-${Object.keys(patch)[0]}`)
    let novo = ''
    ctx.antesDeVincular = async (_item, postId) => {
      novo = postId
      await gravaPost(postId, patch)
      await apagaItem(itemId)
    }

    expect((await createPostFromPipeline(ctx.siteId, itemId, 'pt-BR')).ok).toBe(false)
    expect(await postExiste(novo)).toBe(true)
    expect(Sentry.captureException).toHaveBeenCalled()
  })
})
