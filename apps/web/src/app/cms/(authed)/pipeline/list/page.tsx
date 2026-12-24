import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { getSiteContext } from '@/lib/cms/site-context'
import { CmsTopbar } from '@tn-figueiredo/cms-ui/client'
import { PipelineListTable } from '../_components/pipeline-list-table'
import { GEM_CSS_VARS } from '@/lib/pipeline/gem-design'
import { SCORE_SECTIONS_SELECT, scoreFromRow, scoreSections, type ScorableRow } from '@/lib/pipeline/validation'
import { requireCmsPage } from '@/lib/cms/require-cms-page'

export const dynamic = 'force-dynamic'

type ListRow = Record<string, unknown> & Omit<ScorableRow, 'sections'> & {
  id: string
  code: string
  stage: string
  language: string
  priority: number
  updated_at: string
}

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

  return (
    <>
      <CmsTopbar title="Pipeline — All Items" />
      <div className="p-6 gem-pipeline-theme" style={GEM_CSS_VARS as React.CSSProperties}>
        {/* só o que a tabela usa: o corpo e as sections ficam no servidor */}
        <PipelineListTable items={((items ?? []) as unknown as ListRow[]).map((item) => ({
          id: item.id, code: item.code, title_pt: item.title_pt, title_en: item.title_en,
          format: item.format, stage: item.stage, priority: item.priority, language: item.language,
          updated_at: item.updated_at, production_checklist: Array.isArray(item.production_checklist) ? item.production_checklist : [],
          validation_score: scoreFromRow({ ...item, sections: scoreSections(item) }),
        }))} />
      </div>
    </>
  )
}
