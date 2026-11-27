'use client'

import { useState } from 'react'
import Image from 'next/image'

interface CoverImageProps {
  src: string | null | undefined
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
export function CoverImage({ src, sizes, priority, loading, blurDataURL }: CoverImageProps) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) return null
  return (
    <Image
      src={src}
      alt=""
      fill
      sizes={sizes}
      style={{ objectFit: 'cover' }}
      priority={priority}
      loading={priority ? undefined : loading}
      placeholder={blurDataURL ? 'blur' : undefined}
      blurDataURL={blurDataURL}
      onError={() => setFailed(true)}
    />
  )
}
