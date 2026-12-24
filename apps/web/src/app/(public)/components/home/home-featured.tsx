import Link from 'next/link'
import { localePath } from '../../../../../lib/i18n/locale-path'
import { formatHomeDate } from '../../../../../lib/home/format-date'
import { postTagLabel } from '../../../../../lib/blog/categories'
import { channelDisplayName } from '../../../../../lib/home/channel-name'
import type { HomeChannel, HomePost, HomeVideo } from '../../../../../lib/home/types'
import { HomeCover } from './home-cover'

type Props = {
  post: HomePost | null
  video: HomeVideo | null
  channel?: HomeChannel | null
  locale: 'en' | 'pt-BR'
  t: Record<string, string>
}

const FIRST_LETTER = (s: string) => (s.trim().charAt(0) || '·').toUpperCase()

export function HomeFeatured({ post, video, channel = null, locale, t }: Props) {
  if (!post && !video) return null
  const single = !post || !video
  const postTag = post ? postTagLabel(post, locale) : null
  const postDate = post ? formatHomeDate(post.publishedAt, locale) : ''
  const videoDate = video ? formatHomeDate(video.publishedAt, locale) : ''
  const channelLabel = video ? (t['home.v2.youtube.channel'] ?? '').replace('{name}', () => channelDisplayName(channel, video.channelHandle)) : ''
  const sizes = single ? '(min-width: 761px) 40vw, 100vw' : '(min-width: 761px) 50vw, 100vw'

  return (
    <section id="destaque" className="hm-featured" aria-labelledby="hm-featured-h">
      <div className="hm-wrap">
        <div className="hm-head">
          <h2 id="hm-featured-h">{t['home.v2.featured.title']}</h2>
        </div>
        <div className={single ? 'hm-grid2 hm-one' : 'hm-grid2'}>
          {post && (
            <Link className="hm-card" href={localePath(`/blog/${post.slug}`, locale)}>
              <div className="hm-card-media">
                <HomeCover src={post.coverImageUrl} letter={FIRST_LETTER(post.title)} variant={1} sizes={sizes} />
                {postTag && <span className="hm-tag">{postTag}</span>}
              </div>
              <div className="hm-card-body">
                <span className="hm-meta">
                  {postDate}
                  {postDate && ' · '}
                  {post.readingTimeMin} min
                </span>
                <h3 className="hm-card-title">{post.title}</h3>
                {post.excerpt && <p className="hm-card-excerpt">{post.excerpt}</p>}
              </div>
            </Link>
          )}
          {video && (
            <a className="hm-card" href={video.youtubeUrl} target="_blank" rel="noopener noreferrer">
              <div className="hm-card-media">
                <HomeCover src={video.thumbnailUrl} letter={FIRST_LETTER(video.title)} variant={2} sizes={sizes} />
                <span className="hm-tag hm-tag-yt">{t['home.v2.youtube.tag']}</span>
                {video.duration && <span className="hm-dur">{video.duration}</span>}
              </div>
              <div className="hm-card-body">
                {videoDate && <span className="hm-meta">{videoDate}</span>}
                <h3 className="hm-card-title">{video.title}</h3>
                <span className="hm-meta hm-card-foot">{channelLabel}</span>
              </div>
            </a>
          )}
        </div>
      </div>
    </section>
  )
}
