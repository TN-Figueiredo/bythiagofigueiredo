// @vitest-environment happy-dom
// createSocialPost devolve erro com id quando o post já existe: o compositor vai
// ao detalhe dele e não deixa publicar de novo (criaria um segundo post).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import React from 'react'

const mocks = vi.hoisted(() => ({ push: vi.fn(), create: vi.fn() }))

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/lib/social/actions', () => ({ createSocialPost: mocks.create }))
vi.mock('@/app/cms/(authed)/_shared/media/use-media-gallery', () => ({
  useMediaGallery: () => ({ openGallery: vi.fn(), closeGallery: vi.fn(), galleryProps: {} }),
}))
vi.mock('@/app/cms/(authed)/_shared/media/media-gallery-modal', () => ({ MediaGalleryModal: () => null }))
vi.mock('@/app/cms/(authed)/social/new/_components/dest-compositor', () => ({ DestCompositor: () => null }))
vi.mock('@/app/cms/(authed)/social/new/_components/destination-picker', () => ({
  DestinationPicker: ({ onToggle }: { onToggle: (id: string) => void }) => (
    <button type="button" onClick={() => onToggle('ig_story')}>sem story</button>
  ),
}))
vi.mock('@/app/cms/(authed)/social/new/_components/cms-content-picker', () => ({
  CMSContentPicker: ({ onSelect }: { onSelect: (item: unknown) => void }) => (
    <button type="button" onClick={() => onSelect({ id: 'c1', type: 'blog', title: 'T' })}>escolher</button>
  ),
}))

import { CompositorNew } from '@/app/cms/(authed)/social/new/_components/compositor-new'

beforeEach(() => vi.clearAllMocks())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('CompositorNew — erro com post já criado', () => {
  it('vai ao detalhe do post e não oferece publicar de novo', async () => {
    const alert = vi.fn()
    vi.stubGlobal('alert', alert)
    mocks.create.mockResolvedValue({ ok: false, error: 'provedor recusou', id: 'post-9' })
    render(<CompositorNew sourceMode="cms" siteId="s1" />)
    fireEvent.click(screen.getByText('escolher'))
    // Só o Facebook: o Instagram exigiria imagem.
    fireEvent.click(screen.getByText('sem story'))

    const publish = screen.getByRole('button', { name: 'Publicar' }) as HTMLButtonElement
    fireEvent.click(publish)

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/cms/social/post-9'))
    await new Promise((r) => setTimeout(r, 0))
    expect(publish.disabled).toBe(true)
    fireEvent.click(publish)
    expect(mocks.create).toHaveBeenCalledTimes(1)
    expect(alert).not.toHaveBeenCalled()
  })
})
