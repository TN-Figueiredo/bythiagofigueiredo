import { CoverImage } from '../CoverImage'
import { formatHomeDate } from '@/lib/home/format-date'
import { channelDisplayName } from '@/lib/home/channel-name'
import type { HomeChannel, HomeVideo } from '@/lib/home/types'

type Props = {
  videos: HomeVideo[]
  channel: HomeChannel | null
  locale: 'en' | 'pt-BR'
  t: Record<string, string>
}

export function HomeYouTube({ videos, channel, locale, t }: Props) {
  if (videos.length === 0) return null
  const channelLabel = channel ? (t['home.v2.youtube.channel'] ?? '').replace('{name}', () => channelDisplayName(channel)) : ''

  return (
    <section id="youtube" className="hm-yt" aria-labelledby="hm-yt-title">
      <div className="hm-wrap">
        <div className="hm-head">
          <h2 id="hm-yt-title" className="hm-yt-h2">{t['home.v2.youtube.title']}</h2>
          {channel && (
            <a className="hm-ghost" href={channel.url} target="_blank" rel="noopener noreferrer">
              {t['home.v2.youtube.cta']}
            </a>
          )}
        </div>
        <div className="hm-yt-grid">
          {videos.map((v) => {
            const date = formatHomeDate(v.publishedAt, locale)
            return (
              <article key={v.id} className="hm-yt-card">
                <a className="hm-yt-link" href={v.youtubeUrl} target="_blank" rel="noopener noreferrer">
                  <div className="hm-yt-cover">
                    <CoverImage src={v.thumbnailUrl} sizes="(min-width: 761px) 40vw, 100vw" loading="lazy" />
                    <span className="hm-yt-play" aria-hidden="true" />
                    {v.duration && <span className="hm-yt-dur">{v.duration}</span>}
                  </div>
                  <div className="hm-yt-body">
                    {date && <time className="hm-yt-meta" dateTime={v.publishedAt}>{date}</time>}
                    <h3 className="hm-yt-title">{v.title}</h3>
                  </div>
                </a>
                {channel && (
                  <a className="hm-yt-channel" href={channel.url} target="_blank" rel="noopener noreferrer">
                    {channelLabel}
                  </a>
                )}
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
