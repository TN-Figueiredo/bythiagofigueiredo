import Image from 'next/image'
import type { ReactNode } from 'react'
import { localePath } from '../../../../../lib/i18n/locale-path'
import { formatHomeDate } from '../../../../../lib/home/format-date'
import type { HomeLetter } from '../../../../../lib/home/last-letter'
import type { HomeNewsletter } from '../../../../../lib/home/types'

export interface HomeHeroProps {
  locale: 'en' | 'pt-BR'
  t: Record<string, string>
  newsletter: HomeNewsletter | null
  letter: HomeLetter | null
  /** Slot do formulário (HomeSubscribeForm, T9): campo e botão, na ordem de Tab. */
  form: ReactNode
}

/**
 * Topo da home: h1 de 2 frases, parágrafo, formulário (slot), linha miúda e,
 * a partir de 901 px, o retrato com legenda (nome, ou a última carta enviada).
 * Até 900 px o retrato some e o avatar de 56 px fica ao lado do parágrafo.
 */
export function HomeHero({ locale, t, newsletter, letter, form }: HomeHeroProps) {
  const tagline = (t['home.v2.portrait.tagline'] ?? '').trim()
  const fine = newsletter ? (t['home.v2.hero.fine'] ?? '').replace('{name}', newsletter.name) : ''
  const date = letter ? formatHomeDate(letter.sentAt, locale) : ''
  const latest = (t['home.v2.portrait.latest'] ?? '')
    .replace(/,?\s*\{date\}/, date ? `, ${date}` : '')
    .trim()

  return (
    <section className="hm-hero">
      <div className="hm-wrap hm-hero-grid">
        <div className="hm-hero-l">
          <h1 className="hm-hero-h1">
            <span className="hm-nw">{t['home.v2.hero.title1']}</span>
            <br />
            <span className="hm-nw">{t['home.v2.hero.title2']}</span>
          </h1>
          <div className="hm-hero-who">
            <Image
              className="hm-hero-av"
              src="/profile.png"
              width={56}
              height={56}
              sizes="56px"
              alt=""
            />
            <p className="hm-hero-lead">{t['home.v2.hero.lead']}</p>
          </div>
          {form}
          {fine ? <p className="hm-hero-fine">{fine}</p> : null}
        </div>
        <aside className="hm-hero-side">
          <div className="hm-hero-ret" data-fallback="gradient">
            <Image
              src="/profile.png"
              width={680}
              height={680}
              sizes="(min-width: 901px) 340px, 1px"
              priority
              alt={t['home.v2.portrait.name'] ?? ''}
            />
          </div>
          <div className="hm-hero-cap">
            {letter ? (
              <>
                <small className="hm-hero-latest">{latest}</small>
                <strong className="hm-hero-letter-title">{letter.subject}</strong>
                <a
                  className="hm-hero-link"
                  href={localePath(`/newsletter/archive/${letter.id}`, locale)}
                >
                  {t['home.v2.portrait.read']}
                </a>
              </>
            ) : (
              <>
                <strong>{t['home.v2.portrait.name']}</strong>
                {tagline ? <span className="hm-hero-tagline">{tagline}</span> : null}
              </>
            )}
          </div>
        </aside>
      </div>
    </section>
  )
}
