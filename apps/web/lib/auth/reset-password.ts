import { resetPassword as resetPasswordBase } from '@tn-figueiredo/auth-nextjs/actions'
import type { ResetPasswordInput, ActionResult } from '@tn-figueiredo/auth-nextjs/actions'
import { captureServerActionError } from '../../src/lib/sentry-wrap'
import { getSupabaseServiceClient } from '../supabase/service'
import { createRequestAuthClient, getRecoverySession } from './has-recovery-session'

/**
 * Troca de senha das telas de reset (CMS e admin): exige a sessão do link de
 * recuperação. Depois da troca, gasta essa recuperação e encerra as outras
 * sessões da conta. A senha já trocou, então falha aqui só é registrada.
 */
export async function resetPasswordWithRecovery(input: ResetPasswordInput): Promise<ActionResult> {
  const recovery = await getRecoverySession()
  if (!recovery) {
    return { ok: false, error: 'Este link não vale mais. Peça um novo para trocar a senha.' }
  }

  const result = await resetPasswordBase(input)
  if (!result.ok) return result

  // app_metadata só é gravável pelo servidor: a marca não depende do navegador.
  await registrarFalha('reset_password_mark_used', async () =>
    getSupabaseServiceClient().auth.admin.updateUserById(recovery.userId, {
      app_metadata: { recovery_used_at: recovery.recoveredAt },
    }),
  )
  await registrarFalha('reset_password_sign_out_others', async () =>
    (await createRequestAuthClient()).auth.signOut({ scope: 'others' }),
  )
  return result
}

async function registrarFalha(action: string, run: () => Promise<{ error: unknown }>): Promise<void> {
  try {
    const { error } = await run()
    if (error) captureServerActionError(error, { action })
  } catch (error) {
    captureServerActionError(error, { action })
  }
}
