import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import type { CookieOptions } from '@supabase/ssr'
import { safeRedirect } from '@tn-figueiredo/auth-nextjs/safe-redirect'
import { semResposta } from '@/lib/auth/has-recovery-session'
import { callbackSemConexao } from '@/lib/auth/callback-sem-conexao'
import { captureServerActionError } from '../../../lib/sentry-wrap'

const RESET_PATHS = ['/cms/reset', '/admin/reset']

/** Derive which login page to bounce back to on OAuth error. */
function areaLoginPath(next: string): '/admin/login' | '/cms/login' {
  if (next.startsWith('/cms')) return '/cms/login'
  return '/admin/login' // default — admin is the primary OAuth entry point
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const code = url.searchParams.get('code')
  // sanitise `next` param to block open-redirect attacks
  const next = safeRedirect(url.searchParams.get('next'))
  const loginPath = areaLoginPath(next)

  if (!code) {
    // Link de recuperação recusado pelo Auth volta sem `code`: a tela de reset explica.
    if (RESET_PATHS.includes(new URL(next, url.origin).pathname)) {
      return NextResponse.redirect(`${url.origin}${next}`)
    }
    return NextResponse.redirect(`${url.origin}${loginPath}?error=oauth_no_code`)
  }

  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options?: CookieOptions }>) {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options)
          }
        },
      },
    },
  )

  const { error } = await supabase.auth.exchangeCodeForSession(code)
  if (error) {
    const pathname = new URL(next, url.origin).pathname
    // Sem resposta do Auth não dá para dizer que o link não vale. O verificador do
    // fluxo continua no cookie, então repetir este mesmo pedido ainda funciona.
    if (RESET_PATHS.includes(pathname) && semResposta(error)) {
      captureServerActionError(new Error('auth sem resposta no callback'), { action: 'auth_callback_sem_resposta', erro: error.name, status: error.status })
      return callbackSemConexao(pathname.startsWith('/cms') ? 'cms' : 'admin')
    }
    // Recuperação de senha: link vencido/usado vai à tela de reset (estado "este link não vale mais"),
    // não ao login com erro de Google.
    if (pathname.endsWith('/reset')) {
      return NextResponse.redirect(`${url.origin}${next}`)
    }
    return NextResponse.redirect(`${url.origin}${loginPath}?error=oauth_exchange_failed`)
  }

  return NextResponse.redirect(`${url.origin}${next}`)
}
