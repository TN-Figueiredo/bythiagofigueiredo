import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { AdminLogin } from '@tn-figueiredo/admin/login'
import { loadBranding } from '@/lib/auth/auth-branding'
import { buildAuthTheme } from '@/lib/auth/auth-theme'
import { LoginSemGoogle } from '@/lib/auth/login-sem-google'
import { destinoSeguro } from '../../cms/login/destino'
import { signInWithPassword, signInWithGoogle } from './actions'

export default async function Page({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
  const { next, ...resto } = (await searchParams) ?? {}
  const redirectTo = destinoSeguro(next, '/admin')
  // O endereço do login só guarda `next` quando ele é o destino validado; senão recarrega sem ele.
  if (next !== undefined && next !== redirectTo) {
    const query = new URLSearchParams(
      Object.entries(resto).flatMap(([chave, valor]) => [valor ?? []].flat().map((v) => [chave, v])),
    ).toString()
    redirect(query ? `/admin/login?${query}` : '/admin/login')
  }
  const branding = await loadBranding()
  const logo = branding?.logo_url ? (
    <img
      src={branding.logo_url}
      alt={branding.site_name ?? ''}
      style={{ maxHeight: 48, width: 'auto' }}
    />
  ) : undefined
  const theme = buildAuthTheme(branding?.primary_color)

  // AdminLogin calls useSearchParams, so it needs a Suspense boundary (without
  // it the build fails with "missing-suspense-with-csr-bailout"). Before the
  // T10a split this page inherited one from `/admin/layout.tsx`.
  return (
    <Suspense fallback={null}>
      <LoginSemGoogle>
        <AdminLogin
          actions={{ signInWithPassword, signInWithGoogle }}
          redirectTo={redirectTo}
          logo={logo}
          theme={theme}
          turnstile={
            process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
              ? { siteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY }
              : undefined
          }
        />
      </LoginSemGoogle>
    </Suspense>
  )
}
