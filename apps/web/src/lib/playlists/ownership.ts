import type { getSupabaseServiceClient } from '@/lib/supabase/service'

type Client = ReturnType<typeof getSupabaseServiceClient>

export async function playlistBelongsToSite(supabase: Client, playlistId: string, siteId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('playlists')
    .select('id')
    .eq('id', playlistId)
    .eq('site_id', siteId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return Boolean(data)
}

export async function itemsBelongToPlaylist(supabase: Client, playlistId: string, itemIds: string[]): Promise<boolean> {
  const unique = [...new Set(itemIds)]
  if (unique.length === 0) return true
  const { data, error } = await supabase
    .from('playlist_items')
    .select('id')
    .eq('playlist_id', playlistId)
    .in('id', unique)
  if (error) throw new Error(error.message)
  return (data ?? []).length === unique.length
}

export async function contentBelongsToSite(
  supabase: Client,
  siteId: string,
  refs: { blogPostId?: string | null; newsletterEditionId?: string | null; pipelineId?: string | null },
): Promise<boolean> {
  const checks = [
    ['blog_posts', refs.blogPostId],
    ['newsletter_editions', refs.newsletterEditionId],
    ['content_pipeline', refs.pipelineId],
  ] as const
  for (const [table, id] of checks) {
    if (!id) continue
    const { data, error } = await supabase.from(table).select('id').eq('id', id).eq('site_id', siteId).maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) return false
  }
  return true
}
