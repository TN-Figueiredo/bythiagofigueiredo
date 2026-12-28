'use client'

import { useState } from 'react'
import Image from 'next/image'

interface CoverImageProps {
  src: string | null | undefined
  /** Tentada quando `src` é nulo ou falha. */
  fallbackSrc?: string | null
  sizes: string
  priority?: boolean
  loading?: 'lazy' | 'eager'
  blurDataURL?: string
}

/**
 * Capa de post com substituto: se a imagem é nula ou falha (404), não desenha nada
 * e o gradiente do contêiner pai (coverGradient) fica à mostra. alt="" de propósito:
 * o texto alternativo nunca aparece sobreposto quando a imagem quebra.
 * O pai deve sempre definir o `background` do gradiente.
 */
export function CoverImage({ src, fallbackSrc, sizes, priority, loading, blurDataURL }: CoverImageProps) {
  const [state, setState] = useState<{ src: CoverImageProps['src']; failed: string[] }>({ src, failed: [] })
  // `src` novo esquece as falhas anteriores (ajuste durante o render, sem effect).
  if (state.src !== src) setState({ src, failed: [] })
  const failed = state.src === src ? state.failed : []
  const current = [src, fallbackSrc].find((url): url is string => !!url && !failed.includes(url))
  if (!current) return null
  return (
    <Image
      key={current}
      src={current}
      alt=""
      fill
      sizes={sizes}
      style={{ objectFit: 'cover' }}
      priority={priority}
      loading={priority ? undefined : loading}
      placeholder={blurDataURL ? 'blur' : undefined}
      blurDataURL={blurDataURL}
      onError={() => setState({ src, failed: [...failed, current] })}
    />
  )
}
