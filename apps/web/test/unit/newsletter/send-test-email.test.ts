// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createHash } from 'node:crypto'

type Sub = { email: string; status: string; newsletter_id: string; site_id: string }

let edition: Record<string, unknown>
let subs: Sub[]
let subsError: { message: string } | null
let canEdit: boolean
const serviceCalls: string[] = []

vi.mock('@/lib/supabase/service', () => ({
  getSupabaseServiceClient: () => ({
    from: (table: string) => {
      serviceCalls.push(table)
      const eqs: Record<string, unknown> = {}
      let emails: string[] = []
      const chain = {
        select: () => chain,
        update: () => chain,
        eq: (k: string, v: unknown) => { eqs[k] = v; return chain },
        in: (_k: string, v: string[]) => { emails = v.map((e) => e.toLowerCase()); return chain },
        single: async () => ({
          data: table === 'newsletter_types'
            ? { name: 'Tipo', color: '#112233', sender_name: 'S', sender_email: 's@example.com', locale: 'en' }
            : edition,
          error: null,
        }),
        then: (resolve: (v: unknown) => void) => resolve(
          table === 'newsletter_subscriptions'
            ? subsError
              ? { data: null, error: subsError }
              : {
                  data: subs.filter((s) => s.site_id === eqs.site_id && emails.includes(s.email.toLowerCase())),
                  error: null,
                }
            : { data: null, error: null },
        ),
      }
      return chain
    },
  }),
}))
vi.mock('@/lib/cms/site-context', () => ({ getSiteContext: async () => ({ siteId: 'site-1' }) }))
vi.mock('@/lib/cms/auth-guards', () => ({
  requireSiteAdminForRow: async () => {
    if (!canEdit) throw new Error('forbidden')
    return { siteId: 'site-1' }
  },
  requireSiteAdminScope: async () => ({ ok: true }),
  siteAdminOnlyMessage: (a: string) => a,
}))
vi.mock('@tn-figueiredo/auth-nextjs', () => ({
  createServerClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1', email: 'me@example.com' } } }) },
  }),
}))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({
  createServerClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1', email: 'me@example.com' } } }) },
  }),
  requireSiteScope: async () => ({ ok: true, user: { id: 'user-1' } }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn() }))
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [], set: vi.fn() }) }))
const mockSend = vi.fn()
vi.mock('@/lib/email/service', () => ({ getEmailService: () => ({ send: mockSend }) }))

import { sendTestEmail } from '@/app/cms/(authed)/newsletters/actions'
import { sendTestTemplate } from '@/app/cms/(authed)/newsletters/actions-test-center'
import { resetTestSendLimits } from '@/lib/newsletter/test-send-limit'

const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const sub = (email: string, status: string, newsletter_id = 'type-1'): Sub => ({ email, status, newsletter_id, site_id: 'site-1' })

beforeEach(() => {
  vi.clearAllMocks()
  resetTestSendLimits()
  mockSend.mockResolvedValue({ messageId: 'm' })
  edition = {
    subject: 'Assunto', preheader: 'Resumo', content_html: '<p>corpo</p>', content_mdx: null,
    newsletter_type_id: 'type-1', site_id: 'site-1', status: 'draft', test_sent_at: null,
  }
  subs = []
  subsError = null
  canEdit = true
  serviceCalls.length = 0
})

describe('sendTestEmail: destinatario', () => {
  it('manda para o endereco pedido e devolve para onde foi', async () => {
    const r = await sendTestEmail('ed-1', '  other@example.com ')
    expect(r).toEqual({ ok: true, sentTo: 'other@example.com' })
    expect(mockSend.mock.calls[0]![0].to).toBe('other@example.com')
  })

  it.each([undefined, '', '   '])('vazio (%j) vai para o usuario logado', async (to) => {
    const r = await sendTestEmail('ed-1', to)
    expect(r).toEqual({ ok: true, sentTo: 'me@example.com' })
    expect(mockSend.mock.calls[0]![0].to).toBe('me@example.com')
  })

  it.each(['nope', 'a@example.com,b@example.com', 'a@example.com b@example.com', 'a@example.com;x', `${'a'.repeat(250)}@example.com`])(
    'recusa %s',
    async (to) => {
      expect(await sendTestEmail('ed-1', to)).toEqual({ ok: false, error: 'invalid_email' })
      expect(mockSend).not.toHaveBeenCalled()
    },
  )

  it('sem permissao de editar o site nada e enviado', async () => {
    canEdit = false
    await expect(sendTestEmail('ed-1', 'other@example.com')).rejects.toThrow('forbidden')
    expect(mockSend).not.toHaveBeenCalled()
    expect(serviceCalls).toEqual([])
  })

  it.each(['complained', 'unsubscribed'])('recusa endereco %s', async (status) => {
    subs = [sub('other@example.com', status)]
    expect(await sendTestEmail('ed-1', 'Other@example.com')).toEqual({ ok: false, error: 'recipient_suppressed' })
    expect(mockSend).not.toHaveBeenCalled()
  })

  it('recusa descadastrado guardado como hash', async () => {
    subs = [sub(sha('other@example.com'), 'unsubscribed', 'type-2')]
    expect(await sendTestEmail('ed-1', 'Other@example.com')).toEqual({ ok: false, error: 'recipient_suppressed' })
  })

  it('confirmado neste tipo recebe, como no envio real', async () => {
    subs = [sub('other@example.com', 'confirmed'), sub('other@example.com', 'unsubscribed', 'type-2')]
    expect((await sendTestEmail('ed-1', 'other@example.com')).ok).toBe(true)
  })

  it('falha fechado se a consulta de assinatura falha', async () => {
    subsError = { message: 'boom' }
    expect(await sendTestEmail('ed-1', 'other@example.com')).toEqual({ ok: false, error: 'recipient_check_failed' })
    expect(mockSend).not.toHaveBeenCalled()
  })

  it('limita a segunda tentativa do mesmo usuario em menos de 60 s', async () => {
    expect((await sendTestEmail('ed-1', 'a@example.com')).ok).toBe(true)
    expect(await sendTestEmail('ed-2', 'b@example.com')).toEqual({ ok: false, error: 'rate_limited' })
    expect(mockSend).toHaveBeenCalledTimes(1)
  })

  it('limita a 10 por hora', async () => {
    vi.useFakeTimers()
    try {
      for (let i = 0; i < 10; i++) {
        expect((await sendTestEmail('ed-1', 'a@example.com')).ok).toBe(true)
        vi.advanceTimersByTime(61_000)
      }
      expect(await sendTestEmail('ed-1', 'a@example.com')).toEqual({ ok: false, error: 'hourly_limit_exceeded' })
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('sendTestEmail: montagem', () => {
  it('limpa o content_mdx e leva o preheader, como o envio real', async () => {
    edition.content_html = null
    edition.content_mdx = 'oi<script>alert(1)</script><img src=x onerror=alert(2)>'
    await sendTestEmail('ed-1')
    const html = mockSend.mock.calls[0]![0].html as string
    expect(html).toContain('oi')
    expect(html).not.toContain('alert(')
    expect(html).not.toContain('onerror')
    expect(html).toContain('Resumo')
  })
})

const paths = [
  ['sendTestEmail', (to?: string) => sendTestEmail('ed-1', to)],
  ['sendTestTemplate', (to?: string) => sendTestTemplate('confirm', 'en', { toEmail: to })],
] as const

describe.each(paths)('%s: limite e supressao', (_name, send) => {
  it('20 pedidos em paralelo mandam um so', async () => {
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => send(`p${i}@example.com`)))
    expect(mockSend).toHaveBeenCalledTimes(1)
    expect(results.filter((r) => !r.ok && r.error === 'rate_limited')).toHaveLength(19)
  })

  it.each(['me@example.com', 'ME@example.com', undefined])(
    'o proprio endereco (%j) recebe mesmo descadastrado',
    async (to) => {
      subs = [sub(sha('me@example.com'), 'unsubscribed'), sub('me@example.com', 'unsubscribed', 'type-2')]
      expect((await send(to)).ok).toBe(true)
      expect(mockSend).toHaveBeenCalledTimes(1)
    },
  )

  it('o proprio endereco com bounce permanente e recusado, com o motivo', async () => {
    subs = [sub('me@example.com', 'bounced')]
    expect(await send()).toEqual({ ok: false, error: 'recipient_bounced' })
    expect(mockSend).not.toHaveBeenCalled()
  })

  it('o proprio endereco com reclamacao de spam e recusado', async () => {
    subs = [sub('me@example.com', 'complained')]
    expect(await send()).toEqual({ ok: false, error: 'recipient_suppressed' })
    expect(mockSend).not.toHaveBeenCalled()
  })

  it.each([
    ['bounced', 'recipient_bounced'],
    ['complained', 'recipient_suppressed'],
    ['unsubscribed', 'recipient_suppressed'],
  ])('terceiro %s e recusado', async (status, error) => {
    subs = [sub('other@example.com', status, 'type-2')]
    expect(await send('other@example.com')).toEqual({ ok: false, error })
    expect(mockSend).not.toHaveBeenCalled()
  })

  it('acha o hash do endereco como foi digitado', async () => {
    subs = [sub(sha('Other@Example.com'), 'unsubscribed', 'type-2')]
    expect(await send('Other@Example.com')).toEqual({ ok: false, error: 'recipient_suppressed' })
  })

  it('falha fechado se a consulta de assinatura falha', async () => {
    subsError = { message: 'boom' }
    expect(await send('other@example.com')).toEqual({ ok: false, error: 'recipient_check_failed' })
    expect(mockSend).not.toHaveBeenCalled()
  })

  it('recusa nao gasta a vaga', async () => {
    subs = [sub('other@example.com', 'bounced')]
    await send('other@example.com')
    expect((await send('free@example.com')).ok).toBe(true)
  })
})
