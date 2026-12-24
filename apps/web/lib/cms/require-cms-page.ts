import { cache } from 'react'
import { redirect } from 'next/navigation'
import { requireSiteScope } from '@tn-figueiredo/auth-nextjs/server'
import { getSiteContext } from './site-context'

/** Guarda padrão de página do CMS. Chame no topo, antes de qualquer leitura. */
export const requireCmsPage = cache(async (mode: 'view' | 'edit' = 'view'): Promise<{ siteId: string; userId: string }> => {
  const { siteId } = await getSiteContext()
  const res = await requireSiteScope({ area: 'cms', siteId, mode })
  if (!res.ok) {
    if (res.reason === 'unauthenticated') redirect('/cms/login')
    redirect(mode === 'edit' ? '/cms' : '/?error=insufficient_access')
  }
  return { siteId, userId: res.user.id }
})
