import { getSiteContext } from '@/lib/cms/site-context'
import { loadVideoHub } from '@/lib/pipeline/load-video-hub'
import { VideoHub } from './_components/video-hub'
import './video.css'
import { requireCmsPage } from '@/lib/cms/require-cms-page'

export const dynamic = 'force-dynamic'

export default async function VideoHubPage() {
  const { siteId } = await getSiteContext()
  await requireCmsPage()

  const data = await loadVideoHub(siteId)

  return (
    <div className="video-hub-page">
      <VideoHub data={data} />
    </div>
  )
}
