// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import React from 'react'
import { StoryInsightsPanel } from '@/app/cms/(authed)/social/stories/_components/story-insights'
import type { StoryInsights } from '@/lib/social/story-types'

afterEach(cleanup)

const card = (label: string) => within(screen.getByText(label).parentElement!)

describe('StoryInsightsPanel — medida ausente', () => {
  it('escreve "não medido" no lugar do número e mantém o zero medido', async () => {
    const insights: StoryInsights = {
      post_id: 'p',
      aggregate: { impressions: null, reach: 0, replies: 3, link_clicks: null },
      per_slide: [
        { slide_index: 0, impressions: 1, reach: 100, replies: 0 },
        { slide_index: 1, impressions: null, reach: null, replies: null },
        { slide_index: 2, impressions: 1, reach: 50, replies: 0 },
        { slide_index: 3, impressions: 1, reach: 40, replies: 0 },
      ],
      drop_off: [{ from_slide: 2, to_slide: 3, reach_drop: 10, drop_percentage: 20 }],
    }
    render(<StoryInsightsPanel siteId="s" postId="p" getInsights={async () => insights} />)
    await screen.findByText('Alcance')
    expect(card('Alcance').getByText('0')).toBeDefined()
    expect(card('Impressões').getByText('não medido')).toBeDefined()
    expect(card('Link Clicks').getByText('não medido')).toBeDefined()
    expect(within(screen.getByText('S2').parentElement!).getByText('não medido')).toBeDefined()
    expect(within(screen.getByText('S3').parentElement!).queryByText(/%$/)).toBeNull()
    expect(within(screen.getByText('S4').parentElement!).getByText('-20.0%')).toBeDefined()
  })
})
