'use server'

import type {
  ResetPasswordInput,
  ActionResult,
} from '@tn-figueiredo/auth-nextjs/actions'
import { resetPasswordWithRecovery } from '@/lib/auth/reset-password'

/**
 * Exported as an async function declaration (not a re-export) because Next.js
 * 'use server' files only allow async function exports.
 */
export async function resetPassword(
  input: ResetPasswordInput,
): Promise<ActionResult> {
  return resetPasswordWithRecovery(input)
}
