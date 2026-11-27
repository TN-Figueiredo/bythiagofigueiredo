'use client'

import { useState } from 'react'
import Image from 'next/image'

/**
 * Foto da capa do post com substituto: se a imagem falha (404), some e o fundo
 * do quadro fica à mostra; o título do post continua legível na página.
 */
export function CoverPhoto({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return (
    <Image
      src={src}
      alt={alt}
      width={760}
      height={507}
      className="w-full rounded-sm object-cover"
      style={{ filter: 'brightness(0.92)' }}
      priority
      onError={() => setFailed(true)}
    />
  )
}
