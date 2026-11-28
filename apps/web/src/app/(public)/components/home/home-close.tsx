import type { ReactNode } from 'react'

type Props = {
  t: Record<string, string>
  /** Slot do formulário (HomeSubscribeForm variante `close`). */
  form: ReactNode
}

/** Fecho: faixa `--pb-band` com o título e o formulário. A página decide quando ele some (inscrições pausadas). */
export function HomeClose({ t, form }: Props) {
  return (
    <section className="hm-close" aria-labelledby="hm-close-h">
      <div className="hm-wrap">
        <div className="hm-band">
          <h2 id="hm-close-h" className="hm-band-h">{t['home.v2.close.title']}</h2>
          <div className="hm-band-form">{form}</div>
        </div>
      </div>
    </section>
  )
}
