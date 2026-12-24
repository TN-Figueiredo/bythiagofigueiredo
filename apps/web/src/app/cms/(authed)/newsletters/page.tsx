import { Suspense } from 'react'
import { cookies } from 'next/headers'
import { createServerClient } from '@tn-figueiredo/auth-nextjs'
import { getSiteContext } from '@/lib/cms/site-context'
import { HubClient } from './_hub/hub-client'
import { TabSkeleton } from './_hub/tab-skeleton'
import {
  fetchSharedData,
  fetchOverviewData,
  fetchEditorialData,
  fetchScheduleData,
  fetchAutomationsData,
  fetchAudienceData,
} from './_hub/hub-queries'
import { NewsletterToastProvider } from './_components/toast-provider'
import { ptBR } from './_i18n/pt-BR'
import { en } from './_i18n/en'
import type { TabId, NewsletterType } from './_hub/hub-types'
import { OverviewTab } from './_tabs/overview/overview-tab'
import { EditorialTab } from './_tabs/editorial/editorial-tab'
import { ScheduleTab } from './_tabs/schedule/schedule-tab'
import { AutomationsTab } from './_tabs/automations/automations-tab'
import { AudienceTab } from './_tabs/audience/audience-tab'
import { TestCenterTab } from './_tabs/test-center/test-center-tab'
import { requireCmsPage } from '@/lib/cms/require-cms-page'

export const dynamic = 'force-dynamic'

export default async function NewsletterHubPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; type?: string }>
}) {
  await requireCmsPage()
  const params = await searchParams
  const tab = (params.tab as TabId) || 'overview'
  const typeFilter = params.type ?? null
  const ctx = await getSiteContext()
  const locale = ctx.defaultLocale === 'pt-BR' ? 'pt-BR' : 'en'
  const strings = locale === 'pt-BR' ? ptBR : en

  const sharedData = await fetchSharedData(ctx.siteId, locale)

  return (
    <>
      <NewsletterToastProvider />
      <HubClient
        sharedData={sharedData}
        defaultTab={tab}
        tabLabels={strings.tabs}
        allTypesLabel={strings.common.allTypes}
        editLabel={strings.common.edit}
        locale={locale as 'en' | 'pt-BR'}
        drawerStrings={strings.typeDrawer}
        commonStrings={strings.common}
        actionStrings={strings.actions}
        siteId={ctx.siteId}
      >
        <Suspense key={`${tab}-${typeFilter}`} fallback={<TabSkeleton tab={tab} />}>
          <TabContent tab={tab} siteId={ctx.siteId} typeFilter={typeFilter} locale={locale} types={sharedData.types} siteTimezone={sharedData.siteTimezone} />
        </Suspense>
      </HubClient>
    </>
  )
}

async function TabContent({ tab, siteId, typeFilter, locale, types, siteTimezone }: { tab: TabId; siteId: string; typeFilter: string | null; locale: 'pt-BR' | 'en'; types: NewsletterType[]; siteTimezone: string }) {
  const strings = locale === 'pt-BR' ? ptBR : en
  switch (tab) {
    case 'overview': {
      const data = await fetchOverviewData(siteId)
      return <OverviewTab data={data} typeFilter={typeFilter} strings={strings} />
    }
    case 'editorial': {
      const data = await fetchEditorialData(siteId)
      return <EditorialTab data={data} typeFilter={typeFilter} strings={strings} types={types} siteTimezone={siteTimezone} />
    }
    case 'schedule': {
      const data = await fetchScheduleData(siteId, locale)
      return <ScheduleTab data={data} typeFilter={typeFilter} strings={strings} locale={locale as 'en' | 'pt-BR'} siteTimezone={siteTimezone} />
    }
    case 'automations': {
      const data = await fetchAutomationsData(siteId)
      return <AutomationsTab data={data} strings={strings} />
    }
    case 'audience': {
      const data = await fetchAudienceData(siteId)
      return <AudienceTab data={data} typeFilter={typeFilter} strings={strings} />
    }
    case 'test-center': {
      const supabase = (await import('@/lib/supabase/service')).getSupabaseServiceClient()
      const { data: editionRows } = await supabase
        .from('newsletter_editions')
        .select('id, subject, status, newsletter_type_id')
        .eq('site_id', siteId)
        .in('status', ['idea', 'draft', 'ready'])
        .order('created_at', { ascending: false })
        .limit(50)
      const editions = (editionRows ?? []).map(e => ({
        id: e.id as string,
        subject: e.subject as string,
        status: e.status as string,
        typeId: e.newsletter_type_id as string | null,
      }))

      const cookieStore = await cookies()
      const userClient = createServerClient({
        env: {
          apiBaseUrl: process.env.NEXT_PUBLIC_API_URL ?? '',
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
          supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        },
        cookies: {
          getAll: () => cookieStore.getAll(),
          setAll: (list) => {
            for (const { name, value, options } of list) cookieStore.set(name, value, options)
          },
        },
      })
      const { data: { user } } = await userClient.auth.getUser()
      return (
        <TestCenterTab
          strings={strings}
          locale={locale}
          userEmail={user?.email ?? ''}
          types={types.map(t => ({ id: t.id, name: t.name, color: t.color }))}
          editions={editions}
        />
      )
    }
    default:
      return null
  }
}
