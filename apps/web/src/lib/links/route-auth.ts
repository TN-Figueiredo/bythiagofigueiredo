import { cookies } from 'next/headers'
import {
  createServerClient,
  requireSiteScope,
  requireUser,
  UnauthenticatedError,
} from '@tn-figueiredo/auth-nextjs/server'
import { getSupabaseServiceClient } from '../../../lib/supabase/service'

const unauthorized = () => new Response('Unauthorized', { status: 401 })
const notFound = () => new Response('Not Found', { status: 404 })
const unavailable = () => new Response('Service Unavailable', { status: 503 })

/**
 * Porta das rotas sob `api/links`: sessão primeiro (antes de qualquer leitura
 * do banco), depois permissão de ver o site DONO do link. Sem permissão a
 * resposta é a mesma de link inexistente. `null` = pode seguir.
 */
export async function denyUnlessLinkViewer(linkId: string): Promise<Response | null> {
  const cookieStore = await cookies()
  const userClient = createServerClient({
    env: {
      apiBaseUrl: process.env.NEXT_PUBLIC_API_URL ?? '',
      supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
      supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        for (const { name, value, options } of list) cookieStore.set(name, value, options)
      },
    },
  })

  try {
    await requireUser(userClient)
  } catch (err) {
    if (err instanceof UnauthenticatedError) return unauthorized()
    throw err
  }

  const { data: link, error } = await getSupabaseServiceClient()
    .from('tracked_links')
    .select('site_id')
    .eq('id', linkId)
    .maybeSingle()
  // 22P02 = o id não é um uuid: é link inexistente, não pane.
  if (error && error.code !== '22P02') return unavailable()
  if (!link) return notFound()

  const res = await requireSiteScope({ area: 'cms', siteId: link.site_id as string, mode: 'view' })
  if (!res.ok) return res.reason === 'unauthenticated' ? unauthorized() : notFound()
  return null
}
