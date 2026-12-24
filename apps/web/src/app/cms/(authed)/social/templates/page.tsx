import { getSiteContext } from '@/lib/cms/site-context'
import { CmsTopbar } from '@tn-figueiredo/cms-ui/client'
import { listTemplates, deleteTemplate, duplicateTemplate, setDefaultTemplate } from '@/lib/social/actions/templates'
import { TemplateGrid } from './_components/template-grid'
import { requireCmsPage } from '@/lib/cms/require-cms-page'

export const dynamic = 'force-dynamic'

export default async function TemplatesPage() {
  const ctx = await getSiteContext()
  await requireCmsPage()

  const result = await listTemplates(ctx.siteId)
  const templates = result.ok ? result.data : []

  return (
    <>
      <CmsTopbar title="Templates" />
      <div className="p-6">
        <TemplateGrid
            templates={templates}
            siteId={ctx.siteId}
            onDeleteTemplate={deleteTemplate}
            onDuplicateTemplate={duplicateTemplate}
            onSetDefaultTemplate={setDefaultTemplate}
          />
      </div>
    </>
  )
}
