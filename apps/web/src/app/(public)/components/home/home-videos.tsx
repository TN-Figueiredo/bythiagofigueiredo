import { CoverImage } from '../CoverImage'
import { formatHomeDate } from '../../../../../lib/home/format-date'
import { channelDisplayName } from '../../../../../lib/home/channel-name'
import type { HomeChannel, HomeVideo } from '../../../../../lib/home/types'

type Props = {
  main: HomeVideo | null
  side: HomeVideo[]
  channel: HomeChannel | null
  locale: 'en' | 'pt-BR'
  t: Record<string, string>
}

const YOUTUBE_THUMB = /^https?:\/\/(i\.ytimg\.com|img\.youtube\.com)\//i

/** A capa gravada é pequena (320x180); o quadro grande pede a maxres, salvo capa própria de outro host. */
function bigCover({ thumbnailUrl, youtubeVideoId }: HomeVideo): string | null {
  if (!youtubeVideoId || (thumbnailUrl && !YOUTUBE_THUMB.test(thumbnailUrl))) return thumbnailUrl
  return `https://i.ytimg.com/vi/${youtubeVideoId}/maxresdefault.jpg`
}

function VideoFrame({ video, big, locale, t }: { video: HomeVideo; big?: boolean } & Pick<Props, 'locale' | 't'>) {
  const date = formatHomeDate(video.publishedAt, locale)
  return (
    <a
      className={big ? 'hm-frame hm-big' : 'hm-frame hm-small'}
      href={video.youtubeUrl}
      target="_blank"
      rel="noopener noreferrer"
    >
      <span className="hm-thumb">
        <CoverImage
          src={big ? bigCover(video) : video.thumbnailUrl}
          fallbackSrc={big ? video.thumbnailUrl : undefined}
          sizes={big ? '(min-width: 901px) 690px, 100vw' : '(min-width: 761px) 190px, 140px'}
          priority={big}
          loading={big ? undefined : 'lazy'}
        />
        {big && <span className="hm-play" aria-hidden="true" />}
        {video.duration && <span className="hm-dur" aria-hidden="true">{video.duration}</span>}
      </span>
      <div className="hm-body">
        <h3>{video.title}</h3>
        {date && <time dateTime={video.publishedAt}>{date}</time>}
        {video.duration && (
          <span className="hm-sr">
            {(t['home.v2.videos.duration'] ?? '').replace('{d}', () => video.duration)}
          </span>
        )}
      </div>
    </a>
  )
}

/** Vídeos do mural: um quadro grande e até 3 menores ao lado. */
export function HomeVideos({ main, side, channel, locale, t }: Props) {
  if (!main) return null
  const note = channel
    ? (t['home.v2.videos.note'] ?? '').replace('{name}', () => channelDisplayName(channel))
    : ''

  return (
    <section className="hm-sec hm-videos" aria-labelledby="hm-videos-title">
      <div className="hm-head">
        <h2 id="hm-videos-title">{t['home.v2.videos.title']}</h2>
        {note && <span className="hm-note">{note}</span>}
        {channel && (
          <a className="hm-more" href={channel.url} target="_blank" rel="noopener noreferrer">
            {t['home.v2.youtube.cta']}
          </a>
        )}
      </div>
      <div className={side.length ? 'hm-vgrid' : 'hm-vgrid hm-vgrid--one'}>
        <VideoFrame video={main} big locale={locale} t={t} />
        {side.length > 0 && (
          <div className="hm-side">
            {side.map((v) => (
              <VideoFrame key={v.id} video={v} locale={locale} t={t} />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
