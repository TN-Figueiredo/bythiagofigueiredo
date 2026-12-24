// @vitest-environment jsdom
/** One Toaster for the whole CMS, with the look each screen had. */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, act, cleanup, waitFor } from '@testing-library/react'
import { readdirSync, readFileSync } from 'fs'
import path from 'path'
import { toast } from 'sonner'
import { CmsToaster } from '@/app/cms/(authed)/_shared/cms-toaster'

const nav = vi.hoisted(() => ({ pathname: '/cms/blog/new' }))
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }))

const root = path.resolve(__dirname, '../../src/app/cms')

async function show(pathname: string) {
  nav.pathname = pathname
  render(<CmsToaster />)
  act(() => { toast.success('Saved here') })
  await screen.findByText('Saved here')
  return document.querySelector<HTMLElement>('[data-sonner-toaster]')!
}

describe('CMS toaster', () => {
  afterEach(() => {
    act(() => { toast.dismiss() })
    cleanup()
    delete document.documentElement.dataset.theme
  })

  it('is the only <Toaster in src/app/cms', () => {
    const found = (readdirSync(root, { recursive: true }) as string[])
      .filter((f) => f.endsWith('.tsx'))
      .flatMap((f) => (readFileSync(path.join(root, f), 'utf8').match(/<Toaster\b/g) ?? []).map(() => f))
    expect(found).toEqual([path.join('(authed)', '_shared', 'cms-toaster.tsx')])
  })

  it.each([
    ['/cms/blog/new', 'center'],
    ['/cms/playlists/new', 'center'],
    ['/cms/playlists/abc', 'right'],
    ['/cms/newsletters', 'right'],
    ['/cms/newsletters/abc/edit', 'center'],
  ])('shows a toast on %s at bottom-%s', async (pathname, x) => {
    const toaster = await show(pathname)
    expect(toaster.getAttribute('data-y-position')).toBe('bottom')
    expect(toaster.getAttribute('data-x-position')).toBe(x)
  })

  it('keeps the look of each screen', async () => {
    const shown = async (pathname: string) => {
      await show(pathname)
      return document.querySelector<HTMLElement>('[data-sonner-toast]')!
    }
    const reset = () => { act(() => { toast.dismiss() }); cleanup() }
    expect((await shown('/cms/blog/new')).style.borderRadius).toBe('999px')
    reset()
    expect((await shown('/cms/playlists/abc')).style.borderRadius).toBe('')
    reset()
    expect((await shown('/cms/newsletters')).className).toContain('bg-green-50')
  })

  it.each(['/cms/blog/new', '/cms/playlists/abc', '/cms/newsletters'])('lasts 4 s on %s', async (pathname) => {
    vi.useFakeTimers()
    try {
      nav.pathname = pathname
      render(<CmsToaster />)
      act(() => { toast.success('Saved here') })
      await act(() => vi.advanceTimersByTimeAsync(3500))
      expect(screen.queryByText('Saved here')).toBeTruthy()
      await act(() => vi.advanceTimersByTimeAsync(1500))
      expect(screen.queryByText('Saved here')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('follows the CMS theme, also when it changes', async () => {
    document.documentElement.dataset.theme = 'light'
    const toaster = await show('/cms/blog')
    const theme = () => document.querySelector('[data-sonner-toaster]')!.getAttribute('data-sonner-theme')
    expect(toaster).toBeTruthy()
    expect(theme()).toBe('light')
    act(() => { document.documentElement.dataset.theme = 'dark' })
    await waitFor(() => expect(theme()).toBe('dark'))
  })
})
