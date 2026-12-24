'use server'

import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { getSiteContext } from '@/lib/cms/site-context'
import { rowInSite } from '@/lib/cms/row-in-site'
import { requireSiteScope } from '@tn-figueiredo/auth-nextjs/server'
import { UUID_REGEX } from '@/lib/pipeline/auth'
import type { WorkingTodayPin } from '@/lib/pipeline/up-next-types'
export type { WorkingTodayPin } from '@/lib/pipeline/up-next-types'

type ActionResult = { ok: true; data?: Record<string, unknown> } | { ok: false; error: string }

async function requireEditAccess() {
  const { siteId, timezone } = await getSiteContext()
  const res = await requireSiteScope({ area: 'cms', siteId, mode: 'edit' })
  if (!res.ok) throw new Error(res.reason === 'unauthenticated' ? 'unauthenticated' : 'forbidden')
  return { siteId, timezone, userId: res.user.id }
}

export async function pinWorkingToday(itemId: string): Promise<ActionResult> {
  if (!UUID_REGEX.test(itemId)) return { ok: false, error: 'Invalid item ID' }

  let userId: string
  let siteId: string
  try {
    ({ userId, siteId } = await requireEditAccess())
  } catch {
    return { ok: false, error: 'unauthorized' }
  }

  const supabase = getSupabaseServiceClient()

  if (!(await rowInSite(supabase, 'content_pipeline', itemId, siteId))) {
    return { ok: false, error: 'Item not found' }
  }

  const { data, error } = await supabase.rpc('pin_working_today', {
    p_user_id: userId,
    p_item_id: itemId,
  })

  if (error) return { ok: false, error: 'Falha ao fixar item' }

  const result = data as { status: string; current?: number; max?: number }
  if (result.status === 'cap_reached') {
    return { ok: false, error: `Pin limit reached (${result.current}/${result.max})` }
  }

  return { ok: true, data: result }
}

export async function unpinWorkingToday(itemId: string): Promise<ActionResult> {
  if (!UUID_REGEX.test(itemId)) return { ok: false, error: 'Invalid item ID' }

  let userId: string
  try {
    ({ userId } = await requireEditAccess())
  } catch {
    return { ok: false, error: 'unauthorized' }
  }

  const supabase = getSupabaseServiceClient()

  const { data, error } = await supabase.rpc('unpin_working_today', {
    p_user_id: userId,
    p_item_id: itemId,
  })

  if (error) return { ok: false, error: 'Falha ao remover item' }

  return { ok: true }
}

export async function getWorkingTodayPins(): Promise<WorkingTodayPin[]> {
  let userId: string
  let siteId: string
  try {
    ({ userId, siteId } = await requireEditAccess())
  } catch {
    return []
  }
  const supabase = getSupabaseServiceClient()

  const { data, error } = await supabase
    .from('working_today')
    .select(`
      pipeline_item_id,
      pinned_at,
      content_pipeline!inner(id, title_pt, title_en, stage, format, priority)
    `)
    .eq('user_id', userId)
    .eq('content_pipeline.site_id', siteId)
    .order('pinned_at', { ascending: true })

  if (error || !data) return []

  return data
    .filter((row: Record<string, unknown>) => row.content_pipeline != null)
    .map((row: Record<string, unknown>) => {
      const item = row.content_pipeline as Record<string, unknown>
      return {
        itemId: item.id as string,
        title: (item.title_pt as string || item.title_en as string) ?? 'Untitled',
        stage: item.stage as string,
        format: item.format as string,
        priority: (item.priority as number) ?? 0,
        pinnedAt: row.pinned_at as string,
      }
    })
}
