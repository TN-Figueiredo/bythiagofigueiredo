// @vitest-environment jsdom
/** The section footer and the playlist bar say in words what did not save. */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { SaveFooter } from '@/app/cms/(authed)/pipeline/_components/detail/save-footer'
import { PlaylistToolbar } from '@/app/cms/(authed)/playlists/[id]/_components/playlist-toolbar'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
afterEach(cleanup)

describe('section footer', () => {
  it.each([
    [false, false, 'Seção salva'],
    [false, true, 'Seção salva. Título não salvou.'],
    [true, true, 'Seção não salva: toque em Salvar'],
  ])('dirty %s, title failed %s', (isDirty, titleFailed, text) => {
    render(<SaveFooter nowMs={0} isDirty={isDirty} titleFailed={titleFailed} />)
    expect(screen.getByText(text)).toBeTruthy()
  })
})

describe('playlist bar', () => {
  const bar = (over: object) => render(<PlaylistToolbar {...({ playlistName: 'n', status: 'draft', zoomPercent: 100, saveState: 'error', ...over } as unknown as React.ComponentProps<typeof PlaylistToolbar>)} />)

  it('offers to try again only when there is something to send', () => {
    const onRetry = vi.fn()
    bar({ onRetry })
    expect(screen.getByRole('alert').textContent).toBe('Não salvou')
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
    cleanup()
    bar({})
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull()
  })
})
