import { createServerClient } from '@tn-figueiredo/auth-nextjs'
import { cookies } from 'next/headers'

/**
 * Prazo para definir a senha depois de abrir o link do e-mail. Menor que o do
 * próprio link (1 h): quem já abriu o link só precisa preencher o formulário.
 */
export const RECOVERY_MAX_AGE_SECONDS = 15 * 60

/** Cliente da sessão do pedido. Em Server Component os cookies são só leitura. */
export async function createRequestAuthClient() {
  const cookieStore = await cookies()
  return createServerClient({
    env: {
      apiBaseUrl: process.env.NEXT_PUBLIC_API_URL ?? '',
      supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
      supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) cookieStore.set(name, value, options)
        } catch {
          // Server Component: cookies are read-only here.
        }
      },
    },
  })
}

/** Lê o momento da entrada por link de recuperação. Só usar em token já validado. */
function recoveredAt(accessToken: string): number | null {
  try {
    const payload = JSON.parse(Buffer.from(accessToken.split('.')[1] ?? '', 'base64url').toString('utf8')) as {
      amr?: Array<{ method?: string; timestamp?: number }>
    }
    return payload.amr?.find((entry) => entry.method === 'recovery')?.timestamp ?? null
  } catch {
    return null
  }
}

/**
 * A sessão do pedido, se ela autoriza definir uma senha nova: validada no
 * servidor de Auth, aberta por link de recuperação, dentro do prazo e ainda
 * não usada para trocar a senha.
 */
export async function getRecoverySession(): Promise<{ userId: string; recoveredAt: number } | null> {
  const supabase = await createRequestAuthClient()
  const { data: stored } = await supabase.auth.getSession()
  const token = stored.session?.access_token
  if (!token) return null

  // getUser(token) valida exatamente o token que é lido abaixo.
  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data.user) return null

  const at = recoveredAt(token)
  if (at === null || Date.now() / 1000 - at > RECOVERY_MAX_AGE_SECONDS) return null
  const usedAt: unknown = data.user.app_metadata?.recovery_used_at
  if (typeof usedAt === 'number' && at <= usedAt) return null

  return { userId: data.user.id, recoveredAt: at }
}

export async function hasRecoverySession(): Promise<boolean> {
  return (await getRecoverySession()) !== null
}
