import Link from 'next/link'
import { localePath } from '../../../../../lib/i18n/locale-path'
import { formatHomeDate } from '../../../../../lib/home/format-date'
import { postTagLabel } from '../../../../../lib/blog/categories'
import type { HomePost } from '../../../../../lib/home/types'
import { HomeCover } from './home-cover'

type Props = {
  posts: HomePost[]
  locale: 'en' | 'pt-BR'
  t: Record<string, string>
}

export function HomeBlog({ posts, locale, t }: Props) {
  if (posts.length < 1) return null
  const one = posts.length === 1
  const sizes = one ? '(min-width: 761px) 40vw, 100vw' : '(min-width: 761px) 50vw, 100vw'

  return (
    <section id="posts" className="hm-blog" aria-labelledby="hm-blog-h">
      <div className="hm-wrap">
        <div className="hm-head">
          <h2 id="hm-blog-h">{t['home.v2.blog.title']}</h2>
          <Link className="hm-ghost" href={localePath('/blog', locale)}>{t['home.v2.blog.all']}</Link>
        </div>
        <div className={one ? 'hm-grid2 hm-one' : 'hm-grid2'}>
          {posts.map((p, i) => {
            const date = formatHomeDate(p.publishedAt, locale)
            const tag = postTagLabel(p, locale)
            return (
              <Link key={p.id} className="hm-card" href={localePath(`/blog/${p.slug}`, locale)}>
                <div className="hm-card-media">
                  <HomeCover
                    src={p.coverImageUrl}
                    letter={(p.title.trim().charAt(0) || '·').toUpperCase()}
                    variant={i % 2 === 0 ? 2 : 1}
                    sizes={sizes}
                  />
                  {tag && <span className="hm-tag">{tag}</span>}
                </div>
                <div className="hm-card-body">
                  <span className="hm-meta">
                    {date}
                    {date && ' · '}
                    {p.readingTimeMin} min
                  </span>
                  <h3 className="hm-card-title">{p.title}</h3>
                  {p.excerpt && <p className="hm-card-excerpt">{p.excerpt}</p>}
                </div>
              </Link>
            )
          })}
        </div>
      </div>
    </section>
  )
}
