import './home.css'
import { DICTIONARIES } from '../../../../locales/dictionary'
import { getFeaturedPost, getLatestPosts, getHomeChannels, getWeeklyPick, getHomeVideos } from '../../../../../lib/home/queries'
import { getHomeInstagram } from '../../../../../lib/home/instagram'
import { getHomeNewsletters, getLatestPublicEdition, pickPrimaryNewsletter } from '../../../../../lib/home/last-letter'
import { selectHomePosts, selectHomeVideos, selectInstagramPosts } from '../../../../../lib/home/select-sections'
import { guardReader } from '../../../../../lib/home/reader-guard'
import type { HomeChannel } from '../../../../../lib/home/types'
import type { InlineState } from '../../actions/newsletter-inline'
import { HomeTop } from './home-top'
import { HomeVideos } from './home-videos'
import { HomeInstagram } from './home-instagram'
import { HomeBlog } from './home-blog'
import { HomeMail } from './home-mail'
import { HomeSubscribeForm, type FormKey } from './home-subscribe-form'

type Props = {
  locale: 'en' | 'pt-BR'
  siteId: string
  action: (prev: InlineState | undefined, fd: FormData) => Promise<InlineState>
}

const FORM_PREFIX = 'home.v2.form.'

function formTexts(t: Record<string, string>): Record<FormKey, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(t)) if (k.startsWith(FORM_PREFIX)) out[k.slice(FORM_PREFIX.length)] = v
  return out as Record<FormKey, string>
}

/** Canal do idioma da página; sem ele, null (regra da vitrine: não volta ao mais antigo). */
function channelFor(channels: HomeChannel[], locale: 'en' | 'pt-BR'): HomeChannel | null {
  return channels.find((c) => c.locale === locale) ?? null
}

/**
 * Home pública. Cada leitor já devolve null/[] em erro (guardReader) e a seção some;
 * o guardReader do Instagram cobre só o mapeamento (a leitura já tem guarda própria, tag `home-instagram-feed`).
 */
export async function HomePage({ locale, siteId, action }: Props) {
  const t = DICTIONARIES[locale] as Record<string, string>

  const [featured, latest, newsletters, channels, pick, videos, instagram] = await Promise.all([
    getFeaturedPost(siteId, locale),
    getLatestPosts(siteId, locale, 7),
    getHomeNewsletters(siteId, locale),
    getHomeChannels(siteId),
    getWeeklyPick(siteId, locale),
    getHomeVideos(siteId, locale, 4),
    guardReader('home: getHomeInstagram', () => getHomeInstagram(siteId, locale), {
      posts: [],
      profileUrl: null as string | null,
    }),
  ])

  const primary = newsletters ? pickPrimaryNewsletter(newsletters) : null
  const letter = primary ? await getLatestPublicEdition(siteId, primary.id) : null
  const status = newsletters === null ? 'load_failed' : newsletters.length === 0 ? 'paused' : 'ready'
  const channel = channelFor(channels, locale)
  const formT = formTexts(t)

  const blogPosts = selectHomePosts(latest, featured)
  const { main, side } = selectHomeVideos(videos, pick)
  const igPosts = selectInstagramPosts(instagram.posts)

  return (
    <main id="main-content" className="hm-page">
      <HomeTop t={t} />
      <HomeVideos main={main} side={side} channel={channel} locale={locale} t={t} />
      <HomeInstagram posts={igPosts} profileUrl={instagram.profileUrl} locale={locale} t={t} />
      <HomeBlog posts={blogPosts} locale={locale} t={t} />
      {status !== 'paused' ? (
        <HomeMail
          newsletterName={primary?.name ?? null}
          t={t}
          form={
            <HomeSubscribeForm
              locale={locale}
              newsletterId={primary?.id ?? null}
              status={status}
              hasSentLetter={letter !== null}
              action={action}
              t={formT}
            />
          }
        />
      ) : null}
    </main>
  )
}
