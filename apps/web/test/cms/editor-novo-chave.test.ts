import { describe, it, expect, vi } from 'vitest'

// "Novo" estando em /new: o ?n= do endereço vira a chave do editor, que remonta em branco.

const db = vi.hoisted(() => {
  const chain: unknown = new Proxy(() => chain, {
    get: (_t, prop) => prop === 'then'
      ? (resolve: (r: unknown) => void) => resolve({ data: null, count: 0 })
      : () => chain,
  })
  return { client: { from: () => chain } }
})

vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: () => db.client }))
vi.mock('@/lib/cms/site-context', () => ({ getSiteContext: async () => ({ siteId: 's1', defaultLocale: 'pt-BR' }) }))
vi.mock('@/lib/cms/require-cms-page', () => ({ requireCmsPage: async () => {} }))
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [] }) }))
vi.mock('@tn-figueiredo/auth-nextjs', () => ({ createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) }))
// O alias do vitest resolve os dois caminhos para o mesmo módulo: este mock precisa dos dois nomes.
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  requireSiteScope: async () => ({ ok: true }),
  createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }),
}))
vi.mock('@/app/cms/(authed)/blog/new/new-post-with-pipeline-source', () => ({ NewPostWithPipelineSource: () => null }))
vi.mock('@/app/cms/(authed)/newsletters/[id]/edit/edition-editor', () => ({ EditionEditor: () => null }))

import NewPostPage from '@/app/cms/(authed)/blog/new/page'
import NewEditionPage from '@/app/cms/(authed)/newsletters/new/page'

describe('/new: a chave do editor segue o ?n=', () => {
  it.each([['blog', NewPostPage], ['newsletter', NewEditionPage]] as const)('%s', async (_kind, page) => {
    const key = async (sp: Record<string, string>) => (await page({ searchParams: Promise.resolve(sp) })).key
    expect(await key({ n: '2' })).toBe('2')
    expect(await key({})).toBe('new')
  })
})
