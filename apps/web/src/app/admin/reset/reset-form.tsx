'use client'
import { useState } from 'react'
import { CmsResetPassword } from '@tn-figueiredo/cms/login'
import { resetPassword } from './actions'
import { AUTH_THEME } from '@/lib/auth/auth-theme'
import { ResetExpired } from '../../_auth/reset-expired'
import { RESET_STRINGS } from '../../_auth/strings'

export function ResetForm({ canReset }: { canReset: boolean | null }) {
  // Vale a resposta da abertura: a action gasta a recuperação e a página é relida
  // antes do redirecionamento. Quem decide a troca é a action.
  const [allowed] = useState(canReset)
  if (!allowed) {
    return <ResetExpired forgotHref="/admin/forgot" loginHref="/admin/login" offline={allowed === null} />
  }
  return (
    <CmsResetPassword
      actions={{ resetPassword }}
      redirectTo="/admin?senha=alterada"
      canReset={allowed}
      theme={AUTH_THEME}
      strings={RESET_STRINGS}
      footer={
        <a
          href="/admin/forgot"
          style={{ display: 'block', textAlign: 'center', minHeight: 44, lineHeight: '44px', color: AUTH_THEME.text }}
        >
          Pedir novo link
        </a>
      }
    />
  )
}
