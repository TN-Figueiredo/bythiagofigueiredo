// @vitest-environment happy-dom
// A legenda "melhor horário das suas contas" só existe com destaque vindo das contas escolhidas.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import React from 'react'

const mocks = vi.hoisted(() => ({ best: vi.fn(), connections: vi.fn() }))

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/lib/social/actions', () => ({
  createSocialPost: vi.fn(),
  getBestTimes: mocks.best,
  getConnections: mocks.connections,
}))
vi.mock('@/app/cms/(authed)/_shared/media/use-media-gallery', () => ({
  useMediaGallery: () => ({ openGallery: vi.fn(), closeGallery: vi.fn(), galleryProps: {} }),
}))
vi.mock('@/app/cms/(authed)/_shared/media/media-gallery-modal', () => ({ MediaGalleryModal: () => null }))
vi.mock('@/app/cms/(authed)/social/new/_components/dest-compositor', () => ({ DestCompositor: () => null }))
vi.mock('@/app/cms/(authed)/social/new/_components/destination-picker', () => ({
  DestinationPicker: ({ onToggle }: { onToggle: (id: string) => void }) => (
    <button type="button" onClick={() => onToggle('fb_page')}>sem facebook</button>
  ),
}))
vi.mock('@/app/cms/(authed)/social/new/_components/cms-content-picker', () => ({ CMSContentPicker: () => null }))

import { CompositorNew } from '@/app/cms/(authed)/social/new/_components/compositor-new'

const caption = () => screen.queryByText('destaque = melhor horário das suas contas')
const PROVIDERS: Record<string, string> = { ig: 'instagram', fb: 'facebook', yt: 'youtube' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.connections.mockResolvedValue({ ok: true, data: Object.entries(PROVIDERS).map(([id, provider]) => ({ id, provider })) })
})
afterEach(cleanup)

const schedule = () => {
  render(<CompositorNew siteId="s1" />)
  fireEvent.click(screen.getByRole('button', { name: 'Agendar' }))
}

describe('CompositorNew — melhor horário', () => {
  it('pede os horários das contas escolhidas e refaz quando mudam', async () => {
    mocks.best.mockImplementation(async (ids: string[]) => ({
      ok: true,
      data: ids.includes('fb') ? { facebook: ['13:00'] } : {},
    }))
    schedule()
    await waitFor(() => expect(caption()).not.toBeNull())
    expect(mocks.best).toHaveBeenLastCalledWith(['ig', 'fb'])
    fireEvent.click(screen.getByText('sem facebook'))
    expect(caption()).toBeNull()
    await waitFor(() => expect(mocks.best).toHaveBeenLastCalledWith(['ig']))
    expect(caption()).toBeNull()
  })

  it.each([
    ['nenhum horário', {}],
    ['horário fora dos botões', { instagram: ['03:00'] }],
  ])('não mostra a legenda com %s', async (_name, data) => {
    mocks.best.mockResolvedValue({ ok: true, data })
    schedule()
    await waitFor(() => expect(mocks.best).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 0))
    expect(caption()).toBeNull()
  })
})
