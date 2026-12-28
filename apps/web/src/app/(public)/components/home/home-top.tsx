import Image from 'next/image'

/** Topo do mural: foto pequena com fita, h1 de 2 frases e parágrafo. Sem formulário. */
export function HomeTop({ t }: { t: Record<string, string> }) {
  return (
    <section className="hm-top">
      <span className="hm-me">
        <Image
          src="/profile.png"
          width={96}
          height={96}
          sizes="(max-width: 760px) 74px, 96px"
          priority
          alt={t['home.v2.portrait.name'] ?? ''}
        />
      </span>
      <div>
        <h1>
          <span>{t['home.v2.hero.title1']}</span> <span>{t['home.v2.hero.title2']}</span>
        </h1>
        <p>{t['home.v2.top.lead']}</p>
      </div>
    </section>
  )
}
