import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { createServerClient } from '@supabase/ssr'
import type { CookieOptions } from '@supabase/ssr'
import { getSupabaseServiceClient } from '../../../../../lib/supabase/service'
import { getSiteContext } from '../../../../../lib/cms/site-context'
import {
  createInvitationAction,
  revokeInvitation,
  resendInvitation,
} from './actions'
import { SubmitButton } from './_components/SubmitButton'
import { InviteForm, type SiteOption } from './invite-form'
import { CopyInviteLink } from './_components/CopyInviteLink'
import { inviteAcceptUrl } from './invite-url'
import { noticeFor } from './notices'
import { resolveUserIdentities, userLabel } from './user-directory'

export const dynamic = 'force-dynamic'


const NOTICE_CLASSES = {
  success: 'bg-green-50 text-green-700',
  warning: 'bg-amber-50 text-amber-800',
  error: 'bg-red-50 text-red-700',
} as const

interface Props {
  searchParams: Promise<{ notice?: string }>
}

export default async function AdminUsersPage({ searchParams }: Props) {
  const { notice } = await searchParams
  const ctx = await getSiteContext()
  const cookieStore = await cookies()
  const userClient = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(c: Array<{ name: string; value: string; options?: CookieOptions }>) {
          for (const { name, value, options } of c) cookieStore.set(name, value, options)
        },
      },
    },
  )

  // I10: authz check BEFORE constructing service-role client / fetching data
  // `is_org_admin` (SECURITY DEFINER), não `org_role`: `org_role` roda como o
  // usuário e a policy de `organization_members` chama `org_role` de volta —
  // recursão que estoura "stack depth limit exceeded" para TODO usuário, e a
  // tela redirecionava o próprio dono para /cms.
  const { data: isOrgAdmin, error: authzErr } = await userClient.rpc('is_org_admin', {
    p_org_id: ctx.orgId,
  })
  if (authzErr || isOrgAdmin !== true) redirect('/cms')

  // Only reached if caller is org admin
  const supabase = getSupabaseServiceClient()

  const { data: members } = await supabase
    .from('organization_members')
    .select('user_id, role')
    .eq('org_id', ctx.orgId)

  const { data: invites } = await supabase
    .from('invitations')
    .select('id, email, role, role_scope, site_id, token, expires_at, last_sent_at, resend_count')
    .eq('org_id', ctx.orgId)
    .is('accepted_at', null)
    .is('revoked_at', null)

  // Fetch sites belonging to the current org for the scope picker.
  const { data: sitesRaw } = await supabase
    .from('sites')
    .select('id, name, primary_domain')
    .eq('org_id', ctx.orgId)
    .order('name')
  const sites: SiteOption[] = (sitesRaw ?? []).map((s) => ({
    id: s.id as string,
    name: s.name as string,
    primary_domain: (s.primary_domain as string | null) ?? '',
  }))

  const { data: siteMembers } = await supabase
    .from('site_memberships')
    .select('user_id, site_id, role, site:sites(name, primary_domain)')
    .in('site_id', sites.map((s) => s.id))

  // E-mail (e nome, se houver) de todo mundo numa leitura só; UUID só se nada existir.
  const identities = await resolveUserIdentities(supabase, [
    ...(members ?? []).map((m) => m.user_id as string),
    ...(siteMembers ?? []).map((m) => m.user_id as string),
  ])

  type OrgMemberRow = { user_id: string; role: string; label: string }
  const orgMembers: OrgMemberRow[] = (members ?? []).map((m) => ({
    user_id: m.user_id as string,
    role: m.role as string,
    label: userLabel(m.user_id as string, identities.get(m.user_id as string)),
  }))

  type SiteMemberRow = {
    user_id: string
    site_id: string
    role: string
    site_name: string
    label: string
  }
  const siteMemberRows: SiteMemberRow[] = (siteMembers ?? []).map((m) => {
    const site = (m.site as { name?: string } | null) ?? {}
    return {
      user_id: m.user_id as string,
      site_id: m.site_id as string,
      role: m.role as string,
      site_name: site.name ?? '',
      label: userLabel(m.user_id as string, identities.get(m.user_id as string)),
    }
  })

  const noticeView = noticeFor(notice)

  return (
    <main className="p-8">
      <h1 className="text-2xl font-bold mb-6">Usuários e convites</h1>

      {noticeView && (
        <div
          role={noticeView.tone === 'success' ? 'status' : 'alert'}
          aria-live="polite"
          className={`mb-4 rounded-lg px-4 py-3 text-sm ${NOTICE_CLASSES[noticeView.tone]}`}
        >
          {noticeView.message}
        </div>
      )}

      <section className="mb-8">
        <h2 className="text-lg font-semibold mb-3">
          Org admins ({orgMembers.length})
        </h2>
        <ul className="space-y-2">
          {orgMembers.map((m) => (
            <li key={m.user_id} className="text-sm flex items-center gap-3">
              <span>
                {m.label} · {m.role}
              </span>
              <Link
                href={`/admin/users/${m.user_id}/edit`}
                className="text-[var(--accent)] underline-offset-2 hover:underline text-xs"
              >
                editar
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-lg font-semibold mb-3">
          Membros de sites ({siteMemberRows.length})
        </h2>
        <ul className="space-y-2">
          {siteMemberRows.map((m) => (
            <li
              key={`${m.user_id}:${m.site_id}`}
              className="text-sm flex items-center gap-3"
            >
              <span>
                {m.label} · {m.site_name} · {m.role}
              </span>
              <Link
                href={`/admin/users/${m.user_id}/edit`}
                className="text-[var(--accent)] underline-offset-2 hover:underline text-xs"
              >
                editar
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-lg font-semibold mb-3">
          Convites pendentes ({invites?.length ?? 0})
        </h2>
        <ul className="space-y-3">
          {invites?.map((inv) => (
            <li key={inv.id as string} className="flex items-center gap-4 text-sm">
              <span>
                {inv.email as string} · {inv.role as string} (
                {inv.role_scope as string}) · expira em{' '}
                {String(inv.expires_at).slice(0, 10)}
              </span>
              <form
                action={async () => {
                  'use server'
                  await resendInvitation(inv.id as string)
                }}
              >
                <SubmitButton className="text-[var(--accent)] underline-offset-2 hover:underline">
                  Reenviar
                </SubmitButton>
              </form>
              <CopyInviteLink url={inviteAcceptUrl(inv.token as string)} />
              <form
                action={async () => {
                  'use server'
                  await revokeInvitation(inv.id as string)
                }}
              >
                <SubmitButton className="text-red-400 underline-offset-2 hover:underline">
                  Revogar
                </SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="text-lg font-semibold mb-3">Novo convite</h2>
        <InviteForm sites={sites} action={createInvitationAction} />
      </section>
    </main>
  )
}
