import Link from 'next/link'
import { localePath } from '../../../../../lib/i18n/locale-path'
import { formatHomeDate } from '../../../../../lib/home/format-date'
import type { HomePost } from '../../../../../lib/home/types'

type Props = {
  posts: HomePost[]
  locale: 'en' | 'pt-BR'
  t: Record<string, string>
}

/** Blog do mural: folhas de caderno, sem capa. */
export function HomeBlog({ posts, locale, t }: Props) {
  if (posts.length === 0) return null

  return (
    <section id="posts" className="hm-sec hm-blog" aria-labelledby="hm-blog-h">
      <div className="hm-mhead">
        <h2 id="hm-blog-h">{t['home.v2.blog.title']}</h2>
        <Link className="hm-more" href={localePath('/blog', locale)}>{t['home.v2.blog.all']}</Link>
      </div>
      <div className={posts.length === 1 ? 'hm-posts hm-posts--one' : 'hm-posts'}>
        {posts.map((p) => {
          const date = formatHomeDate(p.publishedAt, locale)
          return (
            <Link key={p.id} className="hm-post" href={localePath(`/blog/${p.slug}`, locale)}>
              <h3>{p.title}</h3>
              {p.excerpt && <p>{p.excerpt}</p>}
              <span className="hm-meta">
                {date && <time dateTime={p.publishedAt}>{date}</time>}
                <span>{(t['home.v2.blog.minutes'] ?? '').replace('{n}', String(p.readingTimeMin))}</span>
              </span>
            </Link>
          )
        })}
      </div>
    </section>
  )
}
