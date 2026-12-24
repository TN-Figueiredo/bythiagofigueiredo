import { getSiteContext } from '@/lib/cms/site-context'
import { NewPlaylistForm } from './_form'
import { requireCmsPage } from '@/lib/cms/require-cms-page'

export const dynamic = 'force-dynamic'

export default async function NewPlaylistPage() {
  await requireCmsPage()
  const { siteId } = await getSiteContext()

  return <NewPlaylistForm siteId={siteId} />
}
