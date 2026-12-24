import type { getSupabaseServiceClient } from '@/lib/supabase/service'

type Client = ReturnType<typeof getSupabaseServiceClient>

/** True only when the row exists and its site_id is the given site. */
export async function rowInSite(
  supabase: Client,
  table: 'authors' | 'blog_posts' | 'content_pipeline' | 'media_assets' | 'tracked_links',
  id: string,
  siteId: string,
): Promise<boolean> {
  const { data, error } = await supabase.from(table).select('id').eq('id', id).eq('site_id', siteId).maybeSingle()
  if (error) throw new Error(error.message)
  return Boolean(data)
}
