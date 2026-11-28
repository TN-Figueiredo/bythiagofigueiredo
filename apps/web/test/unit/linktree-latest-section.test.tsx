// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import React from 'react'
import { render } from '@testing-library/react'
import { LatestSection } from '../../src/app/go/linktree/_components/latest-section'
import type { LatestVideo } from '../../src/app/go/linktree/_lib/types'

const v = (id: string, title: string): LatestVideo => ({
  title, duration: '1:00', publishedAt: '2026-01-01T00:00:00Z', viewCount: 10, channelHandle: 'h', youtubeVideoId: id,
})

describe('LatestSection por idioma', () => {
  const videos = { pt: v('pt1', 'Vídeo PT'), en: v('en1', 'Video EN') }
  it('pt mostra o vídeo pt e não o en', () => {
    const { queryByText } = render(<LatestSection post={null} videos={videos} locale="pt-BR" siteUrl="https://x" />)
    expect(queryByText('Vídeo PT')).toBeTruthy()
    expect(queryByText('Video EN')).toBeNull()
  })
  it('en mostra o vídeo en e não o pt', () => {
    const { queryByText } = render(<LatestSection post={null} videos={videos} locale="en" siteUrl="https://x" />)
    expect(queryByText('Video EN')).toBeTruthy()
    expect(queryByText('Vídeo PT')).toBeNull()
  })
  it('idioma sem vídeo e sem post → não renderiza nada', () => {
    const { container } = render(<LatestSection post={null} videos={{ pt: v('p', 'A'), en: null }} locale="en" siteUrl="https://x" />)
    expect(container.innerHTML).toBe('')
  })
  it('idioma sem vídeo mas com post → só o post', () => {
    const post = { title: 'Post', slug: 's', readingTimeMin: 1, publishedAt: '2026-01-01T00:00:00Z', tagName: null, tagColor: null, locale: 'en' }
    const { queryByText } = render(<LatestSection post={post} videos={{ pt: v('p', 'A'), en: null }} locale="en" siteUrl="https://x" />)
    expect(queryByText('Post')).toBeTruthy()
    expect(queryByText('A')).toBeNull()
  })
})
