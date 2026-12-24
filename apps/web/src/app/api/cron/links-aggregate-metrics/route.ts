import * as Sentry from '@sentry/nextjs'
import { getSupabaseServiceClient } from '../../../../../lib/supabase/service'
import { withCronLock, newRunId } from '../../../../../lib/logger'
import { isCronAuthorized } from '@/lib/cron/auth'

export const runtime = 'nodejs'
export const maxDuration = 60

const JOB = 'links-aggregate-metrics'
const LOCK_KEY = 'cron:links-aggregate-metrics'
const PAGE_SIZE = 1000
// Folga para clique que chega atrasado (o clicked_at do webhook é a hora do evento).
const LOOKBACK_DAYS = 3

// 00:00Z do dia da marca, menos a folga. Sem marca (primeira execução): desde 1970.
function windowStart(watermark: string | undefined): string {
  if (!watermark) return new Date(0).toISOString()
  const d = new Date(watermark)
  d.setUTCHours(0, 0, 0, 0)
  d.setUTCDate(d.getUTCDate() - LOOKBACK_DAYS)
  return d.toISOString()
}

export async function GET(req: Request): Promise<Response> {
  if (!isCronAuthorized(req)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }

  const supabase = getSupabaseServiceClient()
  const runId = newRunId()

  return withCronLock(supabase, LOCK_KEY, runId, JOB, async () => {
    // Read watermark. A tabela tem uma linha por cron: sem o filtro, a leitura falha.
    const { data: watermark, error: wmReadErr } = await supabase
      .from('link_aggregation_watermark')
      .select('last_processed_at')
      .eq('id', 'singleton')
      .maybeSingle()

    if (wmReadErr) {
      Sentry.captureException(wmReadErr, { tags: { links: 'true', component: 'cron-aggregate' } })
      return { status: 'error' as const, error: `watermark read failed: ${wmReadErr.message}` }
    }

    // O upsert abaixo SUBSTITUI a linha do dia, então cada dia é relido por inteiro.
    // Não trocar por `> marca`: a linha passaria a ter só os cliques do último lote.
    const start = windowStart(watermark?.last_processed_at)
    const until = new Date().toISOString()

    type Bucket = {
      link_id: string
      site_id: string
      date: string
      clicks: number
      unique_visitors: number
      bot_clicks: number
      countries: Record<string, number>
      mobile_clicks: number
      desktop_clicks: number
      tablet_clicks: number
      ref_direct: number
      ref_search: number
      ref_social: number
      ref_email: number
      ref_referral: number
      ref_other: number
      hourly_clicks: Record<string, number>
    }

    const buckets = new Map<string, Bucket>()
    let totalFetched = 0
    // Último clique lido. Paginação por (clicked_at, id) para não pular empates;
    // clicked_at vai no texto original, que tem microssegundos.
    let cursor: { clicked_at: string; id: string } | null = null

    while (true) {
      let query = supabase
        .from('link_clicks')
        .select('id, link_id, site_id, clicked_at, is_unique, is_bot, country, referrer_domain, device_type, referrer_source')
        .gte('clicked_at', start)
        .lte('clicked_at', until)

      if (cursor) {
        query = query.or(
          `clicked_at.gt."${cursor.clicked_at}",and(clicked_at.eq."${cursor.clicked_at}",id.gt.${cursor.id})`,
        )
      }

      const { data: clicks, error: clicksErr } = await query
        .order('clicked_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(PAGE_SIZE)

      if (clicksErr) {
        Sentry.captureException(clicksErr, { tags: { links: 'true', component: 'cron-aggregate' } })
        return {
          status: 'error' as const,
          error: clicksErr.message,
        }
      }

      if (!clicks || clicks.length === 0) break

      for (const click of clicks) {
        const date = click.clicked_at.slice(0, 10)
        const key = `${click.link_id}:${date}`
        if (!buckets.has(key)) {
          buckets.set(key, {
            link_id: click.link_id,
            site_id: click.site_id,
            date,
            clicks: 0,
            unique_visitors: 0,
            bot_clicks: 0,
            countries: {},
            mobile_clicks: 0,
            desktop_clicks: 0,
            tablet_clicks: 0,
            ref_direct: 0,
            ref_search: 0,
            ref_social: 0,
            ref_email: 0,
            ref_referral: 0,
            ref_other: 0,
            hourly_clicks: {},
          })
        }
        const b = buckets.get(key)!
        b.clicks++
        if (click.is_unique) b.unique_visitors++
        if (click.is_bot) b.bot_clicks++
        if (click.country) {
          b.countries[click.country] = (b.countries[click.country] ?? 0) + 1
        }
        if (click.device_type === 'mobile') b.mobile_clicks++
        else if (click.device_type === 'desktop') b.desktop_clicks++
        else if (click.device_type === 'tablet') b.tablet_clicks++
        const src = click.referrer_source ?? 'direct'
        if (src === 'direct') b.ref_direct++
        else if (src === 'search') b.ref_search++
        else if (src === 'social') b.ref_social++
        else if (src === 'email') b.ref_email++
        else if (src === 'referral') b.ref_referral++
        else b.ref_other++
        const hour = String(new Date(click.clicked_at).getUTCHours())
        b.hourly_clicks[hour] = (b.hourly_clicks[hour] ?? 0) + 1
      }

      totalFetched += clicks.length
      const last: { clicked_at: string; id: string } = clicks[clicks.length - 1]!
      cursor = { clicked_at: last.clicked_at, id: last.id }
    }

    const rows = [...buckets.values()].map((b) => ({
      link_id: b.link_id,
      site_id: b.site_id,
      date: b.date,
      weekday: new Date(b.date).getUTCDay() as number,
      clicks: b.clicks,
      unique_visitors: b.unique_visitors,
      bot_clicks: b.bot_clicks,
      countries: b.countries,
      mobile_clicks: b.mobile_clicks,
      desktop_clicks: b.desktop_clicks,
      tablet_clicks: b.tablet_clicks,
      ref_direct: b.ref_direct,
      ref_search: b.ref_search,
      ref_social: b.ref_social,
      ref_email: b.ref_email,
      ref_referral: b.ref_referral,
      ref_other: b.ref_other,
      hourly_clicks: b.hourly_clicks,
    }))

    if (rows.length > 0) {
      const { error: upsertErr } = await supabase
        .from('link_daily_metrics')
        .upsert(rows, { onConflict: 'link_id,date' })

      if (upsertErr) {
        Sentry.captureException(upsertErr, { tags: { links: 'true', component: 'cron-aggregate' } })
        return { status: 'error' as const, error: upsertErr.message }
      }
    }

    // A marca avança mesmo sem clique, senão a janela cresce a cada hora parada.
    const { error: wmErr } = await supabase
      .from('link_aggregation_watermark')
      .upsert({ id: 'singleton', last_processed_at: until })

    if (wmErr) {
      Sentry.captureException(wmErr, { tags: { links: 'true', component: 'cron-aggregate' } })
      return { status: 'error' as const, error: `watermark update failed: ${wmErr.message}` }
    }

    return { status: 'ok' as const, aggregated: rows.length, clicksProcessed: totalFetched }
  })
}
