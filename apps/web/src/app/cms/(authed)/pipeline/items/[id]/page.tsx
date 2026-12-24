import { redirect } from 'next/navigation'
import { getSiteContext } from '@/lib/cms/site-context'
import { CmsTopbar } from '@tn-figueiredo/cms-ui/client'
import { PipelineItemDetail } from '../../_components/pipeline-item-detail'
import { loadPipelineItemDetail } from '@/lib/pipeline/load-pipeline-detail'
import { resolvePipelineEditorTarget } from '@/lib/pipeline/editor-routing'
import { GEM_CSS_VARS } from '@/lib/pipeline/gem-design'
import { requireCmsPage } from '@/lib/cms/require-cms-page'

export const dynamic = 'force-dynamic'

export default async function PipelineItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ detalhe?: string }>
}) {
  const { id } = await params
  const { siteId, defaultLocale } = await getSiteContext()
  await requireCmsPage()
  const { detalhe } = await searchParams

  const { item, history, dependencies } = await loadPipelineItemDetail(id, siteId)

  // Blog items live in the staged editor now; only non-blog formats keep this view.
  // Linked items go straight to /edit (a page); unlinked blog items go through the
  // bridge route handler, which creates the post before redirecting.
  const editorTarget = resolvePipelineEditorTarget({ blog_post_id: item.blog_post_id ?? null, format: item.format })
  if (editorTarget.kind === 'edit') redirect(`/cms/blog/${editorTarget.postId}/edit`)
  // `detalhe=1`: the bridge could not create the post; redirecting again would loop.
  const creationFailed = editorTarget.kind === 'create' && detalhe === '1'
  if (editorTarget.kind === 'create' && !creationFailed && !item.is_archived) redirect(`/cms/blog/from-pipeline/${id}`)
  const pt = defaultLocale === 'pt-BR'

  return (
    <>
      <CmsTopbar title={`Pipeline: ${item.title_pt || item.title_en || item.code}`} />
      <div className="gem-pipeline-theme" style={GEM_CSS_VARS as React.CSSProperties}>
        {creationFailed && (
          <div role="alert" className="px-4 py-2 flex items-center justify-between flex-wrap gap-1.5 text-xs" style={{ background: 'rgba(245,158,11,0.08)', borderBottom: '1px solid rgba(245,158,11,0.2)' }}>
            <span style={{ color: 'var(--gem-warn)' }}>
              {pt ? 'Não foi possível abrir o editor deste item.' : 'Could not open the editor for this item.'}
            </span>
            {/* plain <a>, never next/link: see the bridge route */}
            {!item.is_archived && (
              <a href={`/cms/blog/from-pipeline/${id}`} className="px-2 py-0.5 text-[10px] rounded" style={{ border: '1px solid var(--gem-border)', color: 'var(--gem-muted)' }}>
                {pt ? 'Tentar de novo' : 'Try again'}
              </a>
            )}
          </div>
        )}
        <PipelineItemDetail nowMs={Date.now()} item={item} history={history} dependencies={dependencies} />
      </div>
    </>
  )
}
