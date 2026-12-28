import { CoverImage } from '../CoverImage'
import { formatHomeDate } from '@/lib/home/format-date'
import type { HomeInstagramPost } from '@/lib/home/types'

type Props = {
  posts: HomeInstagramPost[]
  profileUrl: string | null
  locale: 'en' | 'pt-BR'
  t: Record<string, string>
}

const ROTATIONS = ['-3deg', '1.5deg', '-1deg', '2deg', '-2deg']

/** Recebe os posts já escolhidos (`selectInstagramPosts`); renderiza até 5, o 5º some < 761 px. */
export function HomeInstagram({ posts, profileUrl, locale, t }: Props) {
  if (posts.length === 0) return null
  const shown = posts.slice(0, 5)

  return (
    <section id="instagram" className="hm-ig" aria-labelledby="hm-ig-title">
      <div className="hm-wrap">
        <div className="hm-head">
          <h2 id="hm-ig-title">{t['home.v2.ig.title']}</h2>
          {profileUrl && (
            <a className="hm-ghost" href={profileUrl} target="_blank" rel="noopener noreferrer">
              {t['home.v2.ig.cta']}
            </a>
          )}
        </div>
        <div className="hm-ig-polas">
          {shown.map((p, i) => {
            const date = formatHomeDate(p.igTimestamp, locale)
            // As legendas são em português: no site em inglês ficam só a foto e a data.
            const caption = locale === 'pt-BR' ? p.caption : null
            return (
              <a
                key={p.id}
                className={i === 4 ? 'hm-ig-pola hm-ig-pola--extra' : 'hm-ig-pola'}
                href={p.permalink}
                target="_blank"
                rel="noopener noreferrer"
                style={{ '--r': ROTATIONS[i] } as React.CSSProperties}
              >
                <span className="hm-ig-ph">
                  <CoverImage src={p.cachedImageUrl} sizes="(min-width: 761px) 186px, 45vw" loading="lazy" />
                </span>
                {caption ? <p className="hm-ig-cap">{caption}</p> : <span className="hm-sr">{t['home.v2.ig.title']} </span>}
                {date && <time className="hm-ig-date" dateTime={p.igTimestamp}>{date}</time>}
              </a>
            )
          })}
        </div>
      </div>
    </section>
  )
}
