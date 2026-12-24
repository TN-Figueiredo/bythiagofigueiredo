'use client'
import { AUTH_THEME } from '@/lib/auth/auth-theme'
import { FORGOT_STRINGS } from './strings'

/**
 * Reset sem sessão de recuperação (link vencido, já usado ou aberto direto). Logan A2.
 * `offline`: não foi possível conferir, então a tela não afirma nada sobre o link.
 */
export function ResetExpired({
  forgotHref,
  loginHref,
  offline = false,
}: {
  forgotHref: string
  loginHref: string
  offline?: boolean
}) {
  const principal = {
    display: 'block',
    textAlign: 'center',
    minHeight: 44,
    lineHeight: '44px',
    borderRadius: 8,
    background: AUTH_THEME.accent,
    color: '#fff',
    fontWeight: 600,
    textDecoration: 'none',
  } as const
  const simples = { display: 'block', textAlign: 'center', marginTop: 16, color: AUTH_THEME.text } as const
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        background: AUTH_THEME.bg,
        color: AUTH_THEME.text,
      }}
    >
      <section
        style={{
          width: '100%',
          maxWidth: 400,
          padding: 24,
          borderRadius: 12,
          background: AUTH_THEME.card,
          border: `1px solid ${AUTH_THEME.border}`,
        }}
      >
        <h1 style={{ fontSize: 22, fontWeight: 600, margin: offline ? '0 0 20px' : 0 }}>
          {offline ? FORGOT_STRINGS.errorGeneric : 'Este link não vale mais'}
        </h1>
        {!offline && (
          <p style={{ color: AUTH_THEME.muted, margin: '12px 0 20px', lineHeight: 1.5 }}>
            Links de redefinição valem por tempo limitado e só funcionam uma vez. Peça um novo; leva menos de um minuto. Abra o link no mesmo navegador em que você fez o pedido.
          </p>
        )}
        {offline && (
          // href vazio recarrega a própria página.
          // eslint-disable-next-line jsx-a11y/no-autofocus
          <a href="" autoFocus style={principal}>
            Tentar de novo
          </a>
        )}
        <a
          href={forgotHref}
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus={!offline}
          style={offline ? simples : principal}
        >
          Pedir novo link
        </a>
        <a href={loginHref} style={simples}>
          Voltar para o login
        </a>
      </section>
    </main>
  )
}
