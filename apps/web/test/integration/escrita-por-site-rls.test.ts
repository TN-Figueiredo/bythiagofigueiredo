// @vitest-environment node
// Escrita amarrada ao site (20261225000002): dois sites, quatro papéis, escrita própria e alheia, pelo PostgREST
// como `authenticated`. Site A fica numa organização filha; o site B, no anel mestre (alheio para o org_admin filho).
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { randomBytes } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { skipIfNoLocalDb } from '../helpers/db-skip'
import { SUPABASE_URL, ANON_KEY, insertAuthUser, deleteAuthUser, seedSite, signUserJwt } from '../helpers/db-seed'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { apagarSitesDeTeste } from '../helpers/limpa-cena'

type Papel = 'superAdmin' | 'orgAdmin' | 'editor' | 'reporter'

describe.skipIf(skipIfNoLocalDb())('escrita amarrada ao site', () => {
  let service: SupabaseClient
  const stamp = `${Date.now()}-${randomBytes(3).toString('hex')}`
  let masterOrg = ''
  let childOrg = ''
  let siteA = ''
  let siteB = ''
  const users = {} as Record<Papel, string>
  const como = {} as Record<Papel, SupabaseClient>
  const authorIds: string[] = []
  const templateIds: string[] = []
  const postIds: string[] = []
  const campaignIds: string[] = []
  let author: Record<'A' | 'B', string>
  let template: Record<'A' | 'B' | 'global', string>
  let tipo: Record<'A' | 'B', string>
  let post: Record<'A' | 'B' | 'doReporter', string>
  let campaign: Record<'A' | 'B', string>

  async function uma(table: string, row: Record<string, unknown>): Promise<string> {
    const r = await service.from(table).insert(row).select('id').single()
    expect(r.error).toBeNull()
    return r.data!.id as string
  }

  /** Quantas linhas o usuário alterou (0 = a RLS barrou). `coluna` recebe um valor novo. */
  async function altera(p: Papel, table: string, coluna: string, onde: [string, string]): Promise<number> {
    const r = await como[p].from(table).update({ [coluna]: `${p}-${stamp}` }, { count: 'exact' }).eq(...onde)
    expect(r.error).toBeNull()
    return r.count ?? 0
  }

  beforeAll(async () => {
    service = getSupabaseServiceClient()
    const b = await seedSite(service)
    masterOrg = b.orgId
    siteB = b.siteId
    const a = await seedSite(service, { parentOrgId: masterOrg })
    childOrg = a.orgId
    siteA = a.siteId

    for (const p of ['superAdmin', 'orgAdmin', 'editor', 'reporter'] as const) {
      users[p] = await insertAuthUser(`escrita-${p}-${stamp}@example.test`)
      // Papel 'user' no JWT: a autorização vem do vínculo no banco.
      como[p] = createClient(SUPABASE_URL, ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${signUserJwt(users[p], 'user').jwt}` } },
      })
    }
    for (const [org, user] of [[masterOrg, users.superAdmin], [childOrg, users.orgAdmin]] as const) {
      const r = await service.from('organization_members').insert({ org_id: org, user_id: user, role: 'org_admin' })
      expect(r.error).toBeNull()
    }
    for (const p of ['editor', 'reporter'] as const) {
      const r = await service.from('site_memberships').insert({ site_id: siteA, user_id: users[p], role: p })
      expect(r.error).toBeNull()
    }

    const novoAutor = async (site: string, k: string) => {
      const id = await uma('authors', { site_id: site, name: k, slug: `autor-${k}-${stamp}` })
      authorIds.push(id)
      return id
    }
    author = { A: await novoAutor(siteA, 'a'), B: await novoAutor(siteB, 'b') }

    const novoModelo = async (site: string | null, k: string) => {
      const id = await uma('social_templates', { site_id: site, name: `${k}-${stamp}`, aspect_ratio: '1:1', composition: {} })
      templateIds.push(id)
      return id
    }
    template = { A: await novoModelo(siteA, 'a'), B: await novoModelo(siteB, 'b'), global: await novoModelo(null, 'g') }

    const novoTipo = async (site: string, k: string) =>
      uma('newsletter_types', { id: `tipo-${k}-${stamp}`, slug: `tipo-${k}-${stamp}`, site_id: site, locale: 'pt-BR', name: k })
    tipo = { A: await novoTipo(siteA, 'a'), B: await novoTipo(siteB, 'b') }

    const novoPost = async (site: string, authorId: string, dono: string | null, k: string) => {
      const id = await uma('blog_posts', { site_id: site, author_id: authorId, status: 'draft', owner_user_id: dono })
      postIds.push(id)
      await uma('blog_translations', { post_id: id, locale: 'pt-BR', slug: `post-${k}-${stamp}`, title: k, content_mdx: 'x' })
      return id
    }
    post = {
      A: await novoPost(siteA, author.A, users.superAdmin, 'a'),
      B: await novoPost(siteB, author.B, users.superAdmin, 'b'),
      doReporter: await novoPost(siteA, author.A, users.reporter, 'r'),
    }

    const novaCampanha = async (site: string, k: string) => {
      const id = await uma('campaigns', { site_id: site, interest: 'creator', status: 'draft' })
      campaignIds.push(id)
      await uma('campaign_translations', traducaoDeCampanha(id, `camp-${k}-${stamp}`, 'pt-BR'))
      return id
    }
    campaign = { A: await novaCampanha(siteA, 'a'), B: await novaCampanha(siteB, 'b') }
  })

  function traducaoDeCampanha(campaignId: string, slug: string, locale: string) {
    return {
      campaign_id: campaignId,
      locale,
      slug,
      main_hook_md: 'x',
      context_tag: 'x',
      success_headline: 'x',
      success_headline_duplicate: 'x',
      success_subheadline: 'x',
      success_subheadline_duplicate: 'x',
      check_mail_text: 'x',
      download_button_label: 'x',
    }
  }

  afterAll(async () => {
    const sites = [siteA, siteB].filter(Boolean)
    await service.from('social_posts').delete().in('site_id', sites)
    await service.from('social_templates').delete().in('id', templateIds)
    await service.from('newsletter_types').delete().in('site_id', sites)
    await service.from('blog_posts').delete().in('id', postIds)
    await service.from('campaigns').delete().in('id', campaignIds)
    await service.from('authors').delete().in('id', authorIds)
    await service.from('site_memberships').delete().in('site_id', sites)
    await service.from('organization_members').delete().in('user_id', Object.values(users))
    await service.from('audit_log').delete().in('site_id', sites)
    if (childOrg) await service.from('audit_log').delete().eq('org_id', childOrg)
    for (const id of Object.values(users)) await deleteAuthUser(id)
    if (sites.length) await apagarSitesDeTeste('id = any($1)', [sites])
    if (childOrg) await service.from('organizations').delete().eq('id', childOrg)
  })

  // [papel, escreve no site A, escreve no site B]
  const porSite = [
    ['superAdmin', 1, 1],
    ['orgAdmin', 1, 0],
    ['editor', 1, 0],
    ['reporter', 0, 0],
  ] as const

  it.each(porSite)('%s em newsletter_types, authors e social_templates: A=%i B=%i', async (p, a, b) => {
    expect(await altera(p, 'newsletter_types', 'name', ['id', tipo.A])).toBe(a)
    expect(await altera(p, 'newsletter_types', 'name', ['id', tipo.B])).toBe(b)
    expect(await altera(p, 'authors', 'name', ['id', author.A])).toBe(a)
    expect(await altera(p, 'authors', 'name', ['id', author.B])).toBe(b)
    expect(await altera(p, 'social_templates', 'name', ['id', template.A])).toBe(a)
    expect(await altera(p, 'social_templates', 'name', ['id', template.B])).toBe(b)
  })

  it.each([
    ['superAdmin', 1],
    ['orgAdmin', 1],
    ['editor', 0],
    ['reporter', 0],
  ] as const)('%s no modelo global: %i', async (p, n) => {
    expect(await altera(p, 'social_templates', 'name', ['id', template.global])).toBe(n)
  })

  // Sem `.select()`: a leitura de rascunho não mudou, então só o erro do insert é conferido.
  it.each(porSite)('%s insere tradução de blog e de campanha: A=%i B=%i', async (p, a, b) => {
    for (const [k, pode] of [['A', a], ['B', b]] as const) {
      const locale = `x-${p}`
      const blog = await como[p].from('blog_translations').insert({
        post_id: post[k],
        locale,
        slug: `novo-${p}-${k}-${stamp}`.toLowerCase(),
        title: 'x',
        content_mdx: 'x',
      })
      const camp = await como[p]
        .from('campaign_translations')
        .insert(traducaoDeCampanha(campaign[k], `novo-${p}-${k}-${stamp}`.toLowerCase(), locale))
      expect(blog.error?.code ?? null).toBe(pode ? null : '42501')
      expect(camp.error?.code ?? null).toBe(pode ? null : '42501')
    }
  })

  it('repórter insere tradução só no próprio rascunho', async () => {
    const r = await como.reporter.from('blog_translations').insert({
      post_id: post.doReporter,
      locale: 'en',
      slug: `proprio-${stamp}`,
      title: 'x',
      content_mdx: 'x',
    })
    expect(r.error).toBeNull()
  })

  it('idempotency_key é única por site', async () => {
    const linha = (site: string) => ({ site_id: site, idempotency_key: `k-${stamp}`, type: 'text', content: {} })
    expect((await service.from('social_posts').insert(linha(siteA))).error).toBeNull()
    expect((await service.from('social_posts').insert(linha(siteB))).error).toBeNull()
    expect((await service.from('social_posts').insert(linha(siteA))).error?.code).toBe('23505')
  })
})
