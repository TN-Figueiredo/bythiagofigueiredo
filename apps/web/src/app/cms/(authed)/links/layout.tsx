import type { Metadata } from 'next'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { requireCmsPage } from '@/lib/cms/require-cms-page'

export async function generateMetadata(): Promise<Metadata> {
  const { siteId } = await requireCmsPage()
  const supabase = getSupabaseServiceClient()
  const { data } = await supabase
    .from('sites')
    .select('site_name')
    .eq('id', siteId)
    .single()

  const siteName = data?.site_name ?? 'CMS'

  return {
    title: {
      template: `%s · Links — ${siteName}`,
      default: `Links — ${siteName}`,
    },
  }
}

export default function LinksLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
