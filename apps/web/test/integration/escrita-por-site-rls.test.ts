// @vitest-environment node
// Escrita amarrada ao site (20261225000002): dois sites, cinco contas, escrita própria e alheia, pelo PostgREST
// como `authenticated`. Site A fica numa organização filha; o site B, no anel mestre (alheio para o org_admin filho).
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { randomBytes } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { skipIfNoLocalDb } from '../helpers/db-skip'
import { SUPABASE_URL, ANON_KEY, insertAuthUser, deleteAuthUser, seedSite, signUserJwt } from '../helpers/db-seed'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { apagarSitesDeTeste } from '../helpers/limpa-cena'

type Papel = 'superAdmin' | 'orgAdmin' | 'editor' | 'reporter' | 'semPapel'

// `semPapel` é editor do site A no banco, sem papel staff no JWT.
const PAPEIS = ['superAdmin', 'orgAdmin', 'editor', 'reporter', 'semPapel'] as const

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

    for (const p of PAPEIS) {
      users[p] = await insertAuthUser(`escrita-${p}-${stamp}@example.test`)
      // Papel 'editor' no JWT para os quatro: quem separa as contas é o vínculo no banco.
      como[p] = createClient(SUPABASE_URL, ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${signUserJwt(users[p], p === 'semPapel' ? 'user' : 'editor').jwt}` } },
      })
    }
    for (const [org, user] of [[masterOrg, users.superAdmin], [childOrg, users.orgAdmin]] as const) {
      const r = await service.from('organization_members').insert({ org_id: org, user_id: user, role: 'org_admin' })
      expect(r.error).toBeNull()
    }
    for (const [p, role] of [['editor', 'editor'], ['reporter', 'reporter'], ['semPapel', 'editor']] as const) {
      const r = await service.from('site_memberships').insert({ site_id: siteA, user_id: users[p], role })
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
    await service.from('social_templates').delete().like('name', `%${stamp}%`)
    await service.from('newsletter_types').delete().in('site_id', sites)
    await service.from('blog_posts').delete().in('id', postIds)
    await service.from('campaigns').delete().in('id', campaignIds)
    await service.from('authors').delete().in('id', authorIds)
    await service.from('authors').delete().like('slug', `%${stamp}%`)
    await service.from('site_memberships').delete().in('site_id', sites)
    await service.from('organization_members').delete().in('user_id', Object.values(users))
    await service.from('audit_log').delete().in('site_id', sites)
    if (childOrg) await service.from('audit_log').delete().eq('org_id', childOrg)
    for (const id of Object.values(users)) await deleteAuthUser(id)
    if (sites.length) await apagarSitesDeTeste('id = any($1)', [sites])
    if (childOrg) await service.from('organizations').delete().eq('id', childOrg)
  })

  // [conta, escreve no site A, escreve no site B]. Antes da migration, as quatro primeiras escreviam nos dois
  // sites (a última, só em newsletter_types): nenhuma linha abaixo pode ganhar um 1 que não tinha.
  const porSite = [
    ['superAdmin', 1, 1],
    ['orgAdmin', 1, 0],
    ['editor', 1, 0],
    ['reporter', 0, 0],
    ['semPapel', 0, 0],
  ] as const

  // newsletter_types não olha o JWT: o editor sem papel no JWT já escrevia e segue no próprio site.
  const tipoPorSite = (p: Papel, a: number) => (p === 'semPapel' ? 1 : a)

  const semSelect = async (q: PromiseLike<{ error: { code: string } | null }>) => (await q).error?.code ?? null

  async function apaga(p: Papel, table: string, id: string): Promise<number> {
    const r = await como[p].from(table).delete({ count: 'exact' }).eq('id', id)
    expect(r.error).toBeNull()
    return r.count ?? 0
  }

  it.each(porSite)('%s altera newsletter_types, authors e social_templates: A=%i B=%i', async (p, a, b) => {
    expect(await altera(p, 'newsletter_types', 'name', ['id', tipo.A])).toBe(tipoPorSite(p, a))
    expect(await altera(p, 'newsletter_types', 'name', ['id', tipo.B])).toBe(b)
    expect(await altera(p, 'authors', 'name', ['id', author.A])).toBe(a)
    expect(await altera(p, 'authors', 'name', ['id', author.B])).toBe(b)
    expect(await altera(p, 'social_templates', 'name', ['id', template.A])).toBe(a)
    expect(await altera(p, 'social_templates', 'name', ['id', template.B])).toBe(b)
  })

  // Linha sem site: só super_admin (o org_admin da organização filha perde).
  it.each([
    ['superAdmin', 1],
    ['orgAdmin', 0],
    ['editor', 0],
    ['reporter', 0],
    ['semPapel', 0],
  ] as const)('%s no modelo global: %i', async (p, n) => {
    expect(await altera(p, 'social_templates', 'name', ['id', template.global])).toBe(n)
  })

  it.each(porSite)('%s insere e apaga em newsletter_types, authors e social_templates: A=%i B=%i', async (p, a, b) => {
    for (const [k, site, base] of [['a', siteA, a], ['b', siteB, b]] as const) {
      const chave = `ins-${p}-${k}-${stamp}`.toLowerCase()
      const linhas = [
        ['newsletter_types', { id: chave, slug: chave, site_id: site, locale: 'pt-BR', name: k }],
        ['authors', { site_id: site, name: k, slug: chave }],
        ['social_templates', { site_id: site, name: chave, aspect_ratio: '1:1', composition: {} }],
      ] as const
      for (const [table, row] of linhas) {
        const pode = table === 'newsletter_types' && k === 'a' ? tipoPorSite(p, base) : base
        expect(await semSelect(como[p].from(table).insert(row))).toBe(pode ? null : '42501')
        // DELETE numa linha criada pelo serviço, para valer também quando o insert é barrado.
        const alvo = await uma(table, {
          ...row,
          ...(table === 'newsletter_types' ? { id: `del-${chave}` } : {}),
          ...(table === 'social_templates' ? { name: `del-${chave}` } : { slug: `del-${chave}` }),
        })
        expect(await apaga(p, table, alvo)).toBe(pode)
      }
    }
  })

  // Sem `.select()`: a leitura de rascunho não mudou, então só o erro do insert é conferido.
  it.each(porSite)('%s insere, altera e apaga tradução de blog e de campanha: A=%i B=%i', async (p, a, b) => {
    for (const [k, pode] of [['A', a], ['B', b]] as const) {
      const locale = `x-${p}`
      const slug = `novo-${p}-${k}-${stamp}`.toLowerCase()
      const linhas = [
        ['blog_translations', { post_id: post[k], locale, slug, title: 'x', content_mdx: 'x' }, 'title'],
        ['campaign_translations', traducaoDeCampanha(campaign[k], slug, locale), 'context_tag'],
      ] as const
      for (const [table, row, coluna] of linhas) {
        expect(await semSelect(como[p].from(table).insert(row))).toBe(pode ? null : '42501')
        const alvo = await uma(table, { ...row, locale: `y-${p}`, slug: `alvo-${slug}` })
        expect(await altera(p, table, coluna, ['id', alvo])).toBe(pode)
        expect(await apaga(p, table, alvo)).toBe(pode)
      }
    }
  })

  it('repórter não escreve tradução nem no próprio rascunho', async () => {
    const r = await como.reporter.from('blog_translations').insert({
      post_id: post.doReporter,
      locale: 'en',
      slug: `proprio-${stamp}`,
      title: 'x',
      content_mdx: 'x',
    })
    expect(r.error?.code).toBe('42501')
    expect(await altera('reporter', 'blog_translations', 'title', ['post_id', post.doReporter])).toBe(0)
  })

  it('editor não move linha do site A para o site B nem a torna global', async () => {
    const move = (table: string, id: string, patch: Record<string, unknown>) =>
      semSelect(como.editor.from(table).update(patch).eq('id', id))
    for (const [table, id] of [
      ['newsletter_types', tipo.A],
      ['authors', author.A],
      ['social_templates', template.A],
    ] as const) {
      expect(await move(table, id, { site_id: siteB })).toBe('42501')
    }
    expect(await move('social_templates', template.A, { site_id: null })).toBe('42501')

    const slug = `move-${stamp}`
    const blog = await uma('blog_translations', { post_id: post.A, locale: 'mv', slug, title: 'x', content_mdx: 'x' })
    expect(await move('blog_translations', blog, { post_id: post.B })).toBe('42501')
    const camp = await uma('campaign_translations', traducaoDeCampanha(campaign.A, slug, 'mv'))
    expect(await move('campaign_translations', camp, { campaign_id: campaign.B })).toBe('42501')
  })

  it.each(['editor', 'reporter', 'semPapel'] as const)('%s ainda lê tipo inativo', async (p) => {
    const id = `inativo-${p}-${stamp}`.toLowerCase()
    await uma('newsletter_types', { id, slug: id, site_id: siteA, locale: 'pt-BR', name: 'i', active: false })
    const r = await como[p].from('newsletter_types').select('id').eq('id', id)
    expect(r.error).toBeNull()
    expect(r.data).toHaveLength(1)
  })

  it('slug repetido entre dois rascunhos do mesmo site segue barrado para o editor', async () => {
    const slug = `repetido-${stamp}`
    await uma('blog_translations', { post_id: post.doReporter, locale: 'es', slug, title: 'x', content_mdx: 'x' })
    expect(
      await semSelect(
        como.editor.from('blog_translations').insert({ post_id: post.A, locale: 'es', slug, title: 'x', content_mdx: 'x' }),
      ),
    ).toBe('23505')

    const outra = await uma('campaigns', { site_id: siteA, interest: 'creator', status: 'draft' })
    campaignIds.push(outra)
    await uma('campaign_translations', traducaoDeCampanha(outra, slug, 'es'))
    expect(
      await semSelect(como.editor.from('campaign_translations').insert(traducaoDeCampanha(campaign.A, slug, 'es'))),
    ).toBe('23505')
  })

  it('idempotency_key é única por site', async () => {
    const linha = (site: string) => ({ site_id: site, idempotency_key: `k-${stamp}`, type: 'text', content: {} })
    expect((await service.from('social_posts').insert(linha(siteA))).error).toBeNull()
    expect((await service.from('social_posts').insert(linha(siteB))).error).toBeNull()
    expect((await service.from('social_posts').insert(linha(siteA))).error?.code).toBe('23505')
  })
})
