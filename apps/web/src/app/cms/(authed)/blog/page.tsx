import { Suspense } from 'react'
import { getSiteContext } from '@/lib/cms/site-context'
import type { BlogTabId } from './_hub/hub-types'
import { fetchBlogSharedData, fetchEditorialData, fetchScheduleData, fetchPipelineData } from './_hub/hub-queries'
import { HubClient } from './_hub/hub-client'
import { TabSkeleton } from './_hub/tab-skeleton'
import { en } from './_i18n/en'
import { ptBR } from './_i18n/pt-BR'
import type { BlogHubStrings } from './_i18n/types'

import { EditorialTab } from './_tabs/editorial/editorial-tab'
import { ScheduleTab } from './_tabs/schedule/schedule-tab'
import { AnalyticsTab } from './_tabs/analytics/analytics-tab'
import { requireCmsPage } from '@/lib/cms/require-cms-page'

export const dynamic = 'force-dynamic'

interface Props {
  searchParams: Promise<Record<string, string | undefined>>
}

async function TabContent({
  tab, siteId, tagId, locale, strings, uiLocale, supportedLocales, siteTimezone, tags, defaultLocale,
}: {
  tab: BlogTabId
  siteId: string
  tagId: string | null
  locale: string | null
  strings: BlogHubStrings
  uiLocale: 'en' | 'pt-BR'
  supportedLocales: string[]
  siteTimezone: string
  tags: Awaited<ReturnType<typeof fetchBlogSharedData>>['tags']
  defaultLocale: string
}) {
  switch (tab) {
    case 'editorial': {
      const [data, pipelineData] = await Promise.all([
        fetchEditorialData(siteId, tagId, locale),
        fetchPipelineData(siteId),
      ])
      return (
        <EditorialTab
          data={data}
          pipelineData={pipelineData}
          strings={strings}
          siteId={siteId}
          locale={locale}
          supportedLocales={supportedLocales}
          siteTimezone={siteTimezone}
          defaultLocale={defaultLocale}
        />
      )
    }
    case 'schedule': {
      const data = await fetchScheduleData(siteId, tagId, locale)
      return <ScheduleTab data={data} strings={strings} locale={uiLocale} siteTimezone={siteTimezone} />
    }
    case 'analytics':
      return <AnalyticsTab strings={strings} />
    default:
      return null
  }
}

export default async function BlogHubPage({ searchParams }: Props) {
  await requireCmsPage()
  const params = await searchParams
  const ctx = await getSiteContext()
  const { siteId } = ctx

  const uiLocale: 'en' | 'pt-BR' = ctx.defaultLocale === 'pt-BR' ? 'pt-BR' : 'en'
  const VALID_TABS = new Set<string>(['editorial', 'schedule', 'analytics'])
  const tab: BlogTabId = VALID_TABS.has(params.tab ?? '') ? (params.tab as BlogTabId) : 'editorial'
  const tagId = params.tag ?? null
  const filterLocale = params.locale ?? null

  const [sharedData, strings] = await Promise.all([
    fetchBlogSharedData(siteId),
    Promise.resolve<BlogHubStrings>(uiLocale === 'pt-BR' ? ptBR : en),
  ])

  return (
    <HubClient
      sharedData={sharedData}
      defaultTab={tab}
      tabLabels={strings.tabs}
      allTagsLabel={strings.common.allTags}
      allLocalesLabel={strings.common.allLocales}
      editLabel={strings.common.edit}
      locale={uiLocale}
      drawerStrings={strings.tagDrawer}
      commonStrings={strings.common}
      actionStrings={strings.actions}
    >
      <Suspense fallback={<TabSkeleton tab={tab} />}>
        <TabContent
          tab={tab}
          siteId={siteId}
          tagId={tagId}
          locale={filterLocale}
          strings={strings}
          uiLocale={uiLocale}
          supportedLocales={sharedData.supportedLocales}
          siteTimezone={sharedData.siteTimezone}
          tags={sharedData.tags}
          defaultLocale={sharedData.defaultLocale}
        />
      </Suspense>
    </HubClient>
  )
}
