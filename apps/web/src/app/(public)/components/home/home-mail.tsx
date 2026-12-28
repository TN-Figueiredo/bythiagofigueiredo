import type { ReactNode } from 'react'

type Props = {
  newsletterName: string | null
  form: ReactNode
  t: Record<string, string>
}

/** Faixa de e-mail do mural; é o destino do botão Newsletter do cabeçalho (`#carta`). */
export function HomeMail({ newsletterName, form, t }: Props) {
  const title = newsletterName
    ? (t['home.v2.mail.title'] ?? '').replace('{name}', () => newsletterName)
    : t['home.v2.mail.titleNoName']

  return (
    <section id="carta" className="hm-sec" aria-labelledby="hm-mail-title">
      <div className="hm-mail">
        <div className="hm-mail-text">
          <h2 id="hm-mail-title">{title}</h2>
          <p>{t['home.v2.mail.fine']}</p>
        </div>
        {form}
      </div>
    </section>
  )
}
