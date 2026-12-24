'use server'

import { z } from 'zod'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { requireEditAccess } from './_shared'
import type { StoryInsights, SlideMetrics } from '../story-types'

export async function getStoryInsights(siteId: string, postId: string): Promise<StoryInsights | null> {
  z.string().uuid().parse(siteId)
  const { siteId: authorizedSiteId } = await requireEditAccess()
  if (siteId !== authorizedSiteId) throw new Error('forbidden')

  const validPostId = z.string().uuid().parse(postId)

  const supabase = getSupabaseServiceClient()

  // post_metrics não tem site_id: provar antes que o post é do site do contexto.
  const { data: post } = await supabase
    .from('social_posts')
    .select('id')
    .eq('id', validPostId)
    .eq('site_id', authorizedSiteId)
    .maybeSingle()
  if (!post) return null

  // One row per collection: the newest of each slide is the measure.
  const { data: rows, error } = await supabase
    .from('post_metrics')
    .select('slide_index, impressions, reach, likes, comments, shares, link_clicks')
    .eq('post_id', validPostId)
    .order('slide_index', { ascending: true, nullsFirst: true })
    .order('polled_at', { ascending: false, nullsFirst: false })

  if (error || !rows || rows.length === 0) return null

  const seen = new Set<number | null>()
  const metrics = rows.filter((m) => !seen.has(m.slide_index) && seen.add(m.slide_index))

  const aggregate = metrics.find((m) => m.slide_index === null)
  const perSlide: SlideMetrics[] = metrics
    .filter((m) => m.slide_index !== null)
    .map((m) => ({
      slide_index: m.slide_index as number,
      impressions: m.impressions ?? null,
      reach: m.reach ?? null,
      replies: m.comments ?? null,
    }))

  // No rate over an absent reach: the pair is left out, not treated as zero.
  const dropOff = perSlide.slice(1).flatMap((slide, i) => {
    // perSlide[i] is always defined here: slice(1) shifts index by 1,
    // so i < perSlide.length is guaranteed.
    const prev = perSlide[i]!
    if (prev.reach === null || slide.reach === null) return []
    const reachDrop = prev.reach - slide.reach
    return [{
      from_slide: prev.slide_index,
      to_slide: slide.slide_index,
      reach_drop: reachDrop,
      drop_percentage: prev.reach > 0 ? (reachDrop / prev.reach) * 100 : 0,
    }]
  })

  return {
    post_id: postId,
    aggregate: {
      impressions: aggregate?.impressions ?? null,
      reach: aggregate?.reach ?? null,
      replies: aggregate?.comments ?? null,
      link_clicks: aggregate?.link_clicks ?? null,
    },
    per_slide: perSlide,
    drop_off: dropOff,
  }
}
