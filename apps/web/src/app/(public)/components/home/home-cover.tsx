import { CoverImage } from '../CoverImage'

type Props = {
  src: string | null | undefined
  /** O alt da imagem é "" de propósito (CoverImage): o título do cartão já nomeia o link. */
  alt?: string
  letter: string
  variant: 1 | 2
  /** `sizes` do next/image conforme o layout do cartão. */
  sizes?: string
  priority?: boolean
}

/** Capa 16:9 com gradiente e letra; a imagem some (404/nula) e o gradiente fica à mostra. */
export function HomeCover({ src, letter, variant, sizes = '(min-width: 761px) 50vw, 100vw', priority }: Props) {
  return (
    <div className={`hm-cover hm-cover-${variant}`}>
      <em className="hm-cover-letter" aria-hidden="true">{letter}</em>
      <CoverImage src={src} sizes={sizes} priority={priority} loading="lazy" />
    </div>
  )
}
