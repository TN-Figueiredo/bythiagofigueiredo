import { cache } from 'react'
import { redirect } from 'next/navigation'
import { requireSiteScope } from '@tn-figueiredo/auth-nextjs/server'
import { getSiteContext } from './site-context'

/**
 * Guarda de página do CMS: exige sessão e papel no site atual (quem vê o site: reporter, editor, org_admin, super_admin) e, sem isso,
 * sai pelas mesmas duas portas do layout. Chame no TOPO da página, antes de qualquer leitura: o layout não protege a página, que é
 * renderizada por conta própria. Actions continuam com a guarda delas.
 */
export const requireCmsPage = cache(async (): Promise<{ siteId: string; userId: string }> => {
  const { siteId } = await getSiteContext()
  const res = await requireSiteScope({ area: 'cms', siteId, mode: 'view' })
  if (!res.ok) redirect(res.reason === 'unauthenticated' ? '/cms/login' : '/?error=insufficient_access')
  return { siteId, userId: res.user.id }
})
