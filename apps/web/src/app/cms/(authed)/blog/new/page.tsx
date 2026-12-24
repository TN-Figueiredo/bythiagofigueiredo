import { getSiteContext } from '@/lib/cms/site-context'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { NewPostWithPipelineSource } from './new-post-with-pipeline-source'
import { requireCmsPage } from '@/lib/cms/require-cms-page'

export const dynamic = 'force-dynamic'

export default async function NewPostPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireCmsPage()
  const ctx = await getSiteContext()
  const sp = await searchParams
  const locale = typeof sp?.locale === 'string' ? sp.locale : ctx.defaultLocale
  const tagId = typeof sp?.tag === 'string' ? sp.tag : undefined
  // "Novo" clicado estando em /new: chave nova, editor em branco.
  const editorKey = typeof sp?.n === 'string' ? sp.n : 'new'

  const supabase = getSupabaseServiceClient()

  // Fetch tags and site config in parallel
  const [tagsResult, siteResult] = await Promise.all([
    supabase
      .from('blog_tags')
      .select('id, name, color, name_translations')
      .eq('site_id', ctx.siteId)
      .order('sort_order', { ascending: true }),
    supabase
      .from('sites')
      .select('supported_locales')
      .eq('id', ctx.siteId)
      .single(),
  ])

  const tags = (tagsResult.data ?? []).map((t: { id: string; name: string; color: string; name_translations?: Record<string, string> | null }) => ({
    id: t.id,
    name: t.name,
    color: t.color,
    nameTranslations: t.name_translations ?? null,
  }))
  const supportedLocales = (siteResult.data?.supported_locales as string[] | null) ?? [ctx.defaultLocale]

  return (
    <NewPostWithPipelineSource
      key={editorKey}
      locale={locale}
      tagId={tagId}
      defaultLocale={ctx.defaultLocale}
      tags={tags}
      supportedLocales={supportedLocales}
      siteId={ctx.siteId}
    />
  )
}
