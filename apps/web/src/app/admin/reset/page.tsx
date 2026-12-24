import { redirect } from 'next/navigation'
import { hasRecoverySession } from '@/lib/auth/has-recovery-session'
import { destinoSeguro } from '../../cms/login/destino'
import { ResetForm } from './reset-form'

export const dynamic = 'force-dynamic'

export default async function Page(props?: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = Object.entries((await props?.searchParams) ?? {})
  // Como no login: o endereço só guarda `next`/`redirect` quando são destinos válidos.
  const aceitos = params.filter(
    ([chave, valor]) => (chave !== 'next' && chave !== 'redirect') || valor === destinoSeguro(valor, '/admin'),
  )
  if (aceitos.length !== params.length) {
    const query = new URLSearchParams(
      aceitos.flatMap(([chave, valor]) => [valor ?? []].flat().map((v) => [chave, v])),
    ).toString()
    redirect(query ? `/admin/reset?${query}` : '/admin/reset')
  }
  const canReset = await hasRecoverySession()
  return <ResetForm canReset={canReset} />
}
