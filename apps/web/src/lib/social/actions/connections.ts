'use server'

import { z } from 'zod'
import { boundedArray, boundedRecord } from '../../../../lib/validation/bounded-array'
import * as Sentry from '@sentry/nextjs'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { type Provider } from '@tn-figueiredo/social'
import { encrypt, getMasterKey } from '@tn-figueiredo/social/vault'
import {
  type ActionResult,
  type SafeConnection,
  SENTRY_TAG,
  zodError,
  requireEditAccess,
  revalidateSocialPaths,
} from './_shared'
import { toSafeConnections } from '../row-parsers'
import { getSiteContext } from '@/lib/cms/site-context'
import { denyUnlessSiteAdmin } from '@/lib/cms/auth-guards'

// ---------------------------------------------------------------------------
// Connection management
// ---------------------------------------------------------------------------

const connectSchema = z.object({
  provider: z.enum(['youtube', 'facebook', 'instagram', 'bluesky']),
  accessToken: z.string().min(1),
  refreshToken: z.string().optional(),
  pageToken: z.string().optional(),
  expiresAt: z.string().datetime().optional(),
  accountId: z.string().min(1),
  accountName: z.string().min(1),
  // GHSA-mrhx-c7xc-m3w5: o maior hoje (callback OAuth e produção) é 7 escopos e 7 chaves.
  scopes: boundedArray(z.string(), 50),
  metadata: boundedRecord(z.string(), z.unknown(), 50).optional(),
})

export async function connectSocial(
  provider: Provider,
  tokens: {
    accessToken: string
    refreshToken?: string
    pageToken?: string
    expiresAt?: string
    accountId: string
    accountName: string
    scopes: string[]
    metadata?: Record<string, unknown>
  },
): Promise<ActionResult<{ id: string }>> {
  // Degrau "administrar o site": grava credencial de rede social. No topo, antes de qualquer
  // service client; falha fechado.
  const denied = await denyUnlessSiteAdmin((await getSiteContext()).siteId, 'conectar uma conta de rede social')
  if (denied) return denied
  const parsed = connectSchema.safeParse({ provider, ...tokens })
  if (!parsed.success) return { ok: false, error: zodError(parsed.error) }

  try {
    const { siteId } = await requireEditAccess()
    const key = getMasterKey()
    const supabase = getSupabaseServiceClient()

    const row = {
      site_id: siteId,
      provider: parsed.data.provider,
      account_id: parsed.data.accountId,
      account_name: parsed.data.accountName,
      access_token_enc: encrypt(parsed.data.accessToken, key),
      refresh_token_enc: parsed.data.refreshToken
        ? encrypt(parsed.data.refreshToken, key)
        : null,
      page_token_enc: parsed.data.pageToken
        ? encrypt(parsed.data.pageToken, key)
        : null,
      token_expires_at: parsed.data.expiresAt ?? null,
      scopes: parsed.data.scopes,
      metadata: parsed.data.metadata ?? {},
    }

    const { data, error } = await supabase
      .from('social_connections')
      .insert(row)
      .select('id')
      .single()

    if (error) {
      Sentry.captureException(error, { tags: { ...SENTRY_TAG, action: 'connectSocial' } })
      return { ok: false, error: error.message }
    }

    revalidateSocialPaths()
    return { ok: true, data: { id: data.id as string } }
  } catch (err) {
    Sentry.captureException(err, { tags: { ...SENTRY_TAG, action: 'connectSocial' } })
    throw err
  }
}

export async function disconnectSocial(
  connectionId: string,
): Promise<ActionResult> {
  // Degrau "administrar o site": desliga a conexão (publicação e métricas param). No topo.
  const denied = await denyUnlessSiteAdmin((await getSiteContext()).siteId, 'desconectar uma conta de rede social')
  if (denied) return denied
  const parsed = z.string().uuid().safeParse(connectionId)
  if (!parsed.success) return { ok: false, error: 'Invalid connection ID' }

  try {
    const { siteId } = await requireEditAccess()
    const supabase = getSupabaseServiceClient()

    const { error } = await supabase
      .from('social_connections')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', parsed.data)
      .eq('site_id', siteId)
      .is('revoked_at', null)

    if (error) {
      Sentry.captureException(error, { tags: { ...SENTRY_TAG, action: 'disconnectSocial' } })
      return { ok: false, error: error.message }
    }

    revalidateSocialPaths()
    return { ok: true, data: undefined }
  } catch (err) {
    Sentry.captureException(err, { tags: { ...SENTRY_TAG, action: 'disconnectSocial' } })
    throw err
  }
}

export async function getConnections(
  siteId: string,
): Promise<ActionResult<SafeConnection[]>> {
  const parsed = z.string().uuid().safeParse(siteId)
  if (!parsed.success) return { ok: false, error: 'Invalid site ID' }

  try {
    const { siteId: authorizedSiteId } = await requireEditAccess()
    if (parsed.data !== authorizedSiteId) {
      return { ok: false, error: 'forbidden' }
    }
    const supabase = getSupabaseServiceClient()

    const { data, error } = await supabase
      .from('social_connections')
      .select('*')
      .eq('site_id', authorizedSiteId)
      .is('revoked_at', null)
      .order('connected_at', { ascending: false })

    if (error) {
      Sentry.captureException(error, { tags: { ...SENTRY_TAG, action: 'getConnections' } })
      return { ok: false, error: error.message }
    }

    const safe = toSafeConnections(data ?? [])
    return { ok: true, data: safe }
  } catch (err) {
    Sentry.captureException(err, { tags: { ...SENTRY_TAG, action: 'getConnections' } })
    throw err
  }
}

// ---------------------------------------------------------------------------
// Connection health check
// ---------------------------------------------------------------------------

export interface ConnectionHealth {
  connectionId: string
  provider: Provider
  accountName: string
  status: 'ok' | 'warn' | 'error'
  followersCount: number | null
  /** Dias inteiros restantes (truncados). `0` = vence em menos de um dia. */
  tokenExpiresIn: number | null
  /** Horas inteiras restantes — o que mostrar quando `tokenExpiresIn` é 0. */
  tokenExpiresInHours: number | null
  /**
   * A conexão guarda refresh token, logo o access token vencido é o
   * funcionamento NORMAL: `ensureFreshToken` o renova sob demanda.
   */
  renewsAutomatically: boolean
}

export async function checkConnectionHealth(
  siteId: string,
): Promise<ActionResult<ConnectionHealth[]>> {
  try {
    const { siteId: authedSiteId } = await requireEditAccess()
    if (authedSiteId !== siteId) return { ok: false, error: 'forbidden' }

    const supabase = getSupabaseServiceClient()
    const { data: connections, error } = await supabase
      .from('social_connections')
      .select('id, provider, account_name, token_expires_at, metadata, revoked_at, refresh_token_enc, bluesky_refresh_jwt_enc')
      .eq('site_id', siteId)
      .is('revoked_at', null)
      .order('connected_at')

    if (error) {
      Sentry.captureException(error, { tags: { ...SENTRY_TAG, action: 'checkConnectionHealth' } })
      return { ok: false, error: error.message }
    }

    const now = Date.now()
    const results: ConnectionHealth[] = (connections ?? []).map((c) => {
      const meta = (c.metadata ?? {}) as Record<string, unknown>
      const followers = typeof meta.followers_count === 'number'
        ? meta.followers_count
        : typeof meta.subscriber_count === 'number'
          ? meta.subscriber_count
          : null

      // Uma conexão com refresh token NÃO precisa de reconexão quando o
      // access token vence — é o ciclo normal (o do Google dura ~1 h). Tratar
      // isso como erro fazia a faixa pedir "reconectar" para as duas contas do
      // YouTube em todo fim de ciclo, e alarme que grita sem motivo é ignorado
      // quando grita com motivo. Se o REFRESH token morrer, quem denuncia é a
      // falha do job que o usa (via cron_health), não esta tela.
      const renewsAutomatically =
        c.refresh_token_enc != null || c.bluesky_refresh_jwt_enc != null

      let tokenExpiresIn: number | null = null
      let tokenExpiresInHours: number | null = null
      let status: ConnectionHealth['status'] = 'ok'

      if (c.token_expires_at) {
        const msLeft = new Date(c.token_expires_at).getTime() - now
        // `Math.floor`, não `ceil`: com ceil, 56 minutos restantes viravam
        // "expira em 1 dias" na faixa.
        tokenExpiresIn = Math.floor(msLeft / (1000 * 60 * 60 * 24))
        tokenExpiresInHours = Math.floor(msLeft / (1000 * 60 * 60))
        if (!renewsAutomatically) {
          if (msLeft <= 0) status = 'error'
          else if (tokenExpiresIn < 7) status = 'warn'
        }
      }

      return {
        connectionId: c.id,
        provider: c.provider as Provider,
        accountName: c.account_name ?? '',
        status,
        followersCount: followers as number | null,
        tokenExpiresIn,
        tokenExpiresInHours,
        renewsAutomatically,
      }
    })

    return { ok: true, data: results }
  } catch (err) {
    Sentry.captureException(err, { tags: { ...SENTRY_TAG, action: 'checkConnectionHealth' } })
    return { ok: false, error: 'Failed to check connection health' }
  }
}
