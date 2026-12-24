import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { getSiteContext } from '@/lib/cms/site-context'
import { CmsTopbar } from '@tn-figueiredo/cms-ui/client'
import { PipelineListTable } from '../_components/pipeline-list-table'
import { GEM_CSS_VARS } from '@/lib/pipeline/gem-design'
import { SCORE_SECTIONS_SELECT, isRow, scoreSelectedRow, textOrNull } from '@/lib/pipeline/validation'
import { requireCmsPage } from '@/lib/cms/require-cms-page'

export const dynamic = 'force-dynamic'

export default async function PipelineListPage() {
  const { siteId } = await getSiteContext()
  await requireCmsPage()
  const supabase = getSupabaseServiceClient()

  const { data: items } = await supabase
    .from('content_pipeline')
    .select('id, code, title_pt, title_en, format, stage, priority, language, updated_at, production_checklist, hook, synopsis, body_content, tags, format_metadata, ' + SCORE_SECTIONS_SELECT)
    .eq('site_id', siteId)
    .eq('is_archived', false)
    .order('updated_at', { ascending: false })
    .limit(200)

  // só o que a tabela usa: o corpo e as sections ficam no servidor
  const raw: unknown[] = items ?? []
  const rows = raw.filter(isRow).map((item) => ({
    id: String(item.id),
    code: String(item.code),
    title_pt: textOrNull(item.title_pt),
    title_en: textOrNull(item.title_en),
    format: String(item.format),
    stage: String(item.stage),
    priority: Number(item.priority),
    language: String(item.language),
    updated_at: String(item.updated_at),
    production_checklist: Array.isArray(item.production_checklist) ? item.production_checklist : [],
    validation_score: scoreSelectedRow(item),
  }))

  return (
    <>
      <CmsTopbar title="Pipeline — All Items" />
      <div className="p-6 gem-pipeline-theme" style={GEM_CSS_VARS as React.CSSProperties}>
        <PipelineListTable items={rows} />
      </div>
    </>
  )
}
