/**
 * Server runs in UTC, browser in the owner's timezone, clock just after UTC
 * midnight: the two are on different calendar days. The site is on a third one
 * (Tokyo), so a component that hardcodes either of those timezones fails.
 */
import { expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from '@testing-library/react'
import type { ReactElement } from 'react'
import { hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { SiteTimezoneProvider } from '@/lib/cms/site-timezone-context'

export const NOW_MS = new Date('2026-12-24T00:33:00Z').getTime()

/** Registers the clock/container setup and returns the server-then-browser renderer. */
export function setupHydration() {
  const originalTz = process.env.TZ
  let root: Root | undefined
  let container: HTMLDivElement

  function setRuntimeTimezone(tz: string) {
    process.env.TZ = tz
    // Guards the test itself: if the switch is ignored it would pass for nothing.
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(tz)
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW_MS)
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }) as unknown as typeof window.matchMedia
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    act(() => root?.unmount())
    root = undefined
    container.remove()
    vi.useRealTimers()
    if (originalTz === undefined) delete process.env.TZ
    else process.env.TZ = originalTz
  })

  /** Renders as the UTC server, then hydrates as a browser in `browserTz`. */
  return async function serverThenBrowser(node: ReactElement, browserTz = 'America/Sao_Paulo', siteTz = 'Asia/Tokyo') {
    const tree = <SiteTimezoneProvider value={siteTz}>{node}</SiteTimezoneProvider>
    setRuntimeTimezone('UTC')
    container.innerHTML = renderToString(tree)
    const serverHtml = container.innerHTML
    const serverText = container.textContent ?? ''

    // The browser opens a few minutes later: only the server's "now" may count.
    vi.setSystemTime(NOW_MS + 3 * 60_000)
    setRuntimeTimezone(browserTz)
    const errors: unknown[] = []
    await act(async () => {
      root = hydrateRoot(container, tree, { onRecoverableError: (e) => errors.push(e) })
    })
    return { serverHtml, serverText, browserText: container.textContent ?? '', errors }
  }
}
