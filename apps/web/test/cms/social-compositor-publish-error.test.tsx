// @vitest-environment happy-dom
// Um segundo clique no compositor cria um SEGUNDO post: erro com post criado, ação que
// lança (estouro dos 60 s) e sucesso deixam o botão travado.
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

const UNSURE = 'Não sei se saiu. Confira em Social e na rede antes de publicar de novo'

async function publishOnce() {
  render(<CompositorNew sourceMode="cms" siteId="s1" />)
  fireEvent.click(screen.getByText('escolher'))
  // Só o Facebook: o Instagram exigiria imagem.
  fireEvent.click(screen.getByText('sem story'))
  const publish = screen.getByRole('button', { name: 'Publicar' }) as HTMLButtonElement
  fireEvent.click(publish)
  await waitFor(() => expect(mocks.push).toHaveBeenCalled())
  await new Promise((r) => setTimeout(r, 0))
  expect(publish.disabled).toBe(true)
  fireEvent.click(publish)
  expect(mocks.create).toHaveBeenCalledTimes(1)
}

describe('CompositorNew — um clique, um post', () => {
  const alert = vi.fn()
  beforeEach(() => vi.stubGlobal('alert', alert))

  it('erro com post já criado: avisa e vai ao detalhe dele', async () => {
    mocks.create.mockResolvedValue({ ok: false, error: 'provedor recusou', id: 'post-9' })

    await publishOnce()

    expect(mocks.push).toHaveBeenCalledWith('/cms/social/post-9')
    expect(alert).toHaveBeenCalledWith('provedor recusou')
  })

  it('a ação lança (estouro, resposta perdida): avisa e sai para Social', async () => {
    mocks.create.mockRejectedValue(new Error('An unexpected response was received from the server.'))

    await publishOnce()

    expect(mocks.push).toHaveBeenCalledWith('/cms/social')
    expect(alert).toHaveBeenCalledWith(UNSURE)
  })

  it('sucesso: não volta a habilitar durante a navegação', async () => {
    mocks.create.mockResolvedValue({ ok: true, data: { id: 'post-1' } })

    await publishOnce()

    expect(mocks.push).toHaveBeenCalledWith('/cms/social/post-1')
    expect(alert).not.toHaveBeenCalled()
  })
})
