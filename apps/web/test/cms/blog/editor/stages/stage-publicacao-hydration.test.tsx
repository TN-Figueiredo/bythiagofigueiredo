/**
 * The server runs in UTC and the browser in the owner's timezone. Between 00:00
 * and 03:00 UTC the two are on different calendar days, so any date formatted
 * with the runtime's default timezone breaks hydration (React #418).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from '@testing-library/react'
import { hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { EMPTY_VERSION } from '@/app/cms/(authed)/blog/[id]/edit/types'
import type { VersionContent } from '@/app/cms/(authed)/blog/[id]/edit/types'
import { StagePublicacao } from '@/app/cms/(authed)/blog/[id]/edit/stages/stage-publicacao'

let mockVersion: VersionContent
let mockSiteTimezone: string

vi.mock('@/app/cms/(authed)/blog/[id]/edit/context', () => ({
  useSaveActions: () => ({ flush: async () => true, saveNow: vi.fn() }),
  useEditorState: () => ({
    activeLang: 'pt',
    siteTimezone: mockSiteTimezone,
    shared: { hashtags: [], tags: [] },
    content: { pt: mockVersion },
  }),
  useEditorDispatch: () => vi.fn(),
  useEditorVersion: () => mockVersion,
}))
vi.mock('@/app/cms/(authed)/blog/[id]/edit/actions', () => ({ publishPost: vi.fn() }))
vi.mock('@/app/cms/(authed)/blog/actions', () => ({ movePost: vi.fn() }))
vi.mock('@/app/cms/(authed)/blog/_tabs/editorial/schedule-modal', () => ({
  ScheduleModal: () => null,
}))
vi.mock('@/app/cms/(authed)/blog/[id]/edit/hashtag-actions', () => ({
  searchHashtags: vi.fn(),
  createHashtag: vi.fn(),
}))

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
  vi.setSystemTime(new Date('2026-12-24T00:33:00Z'))
  mockVersion = {
    ...EMPTY_VERSION,
    title: 'Post publicado',
    published: true,
    publishedAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    updatedAt: new Date().toISOString(),
  }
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

async function serverThenBrowser(siteTimezone: string, browserTimezone: string) {
  mockSiteTimezone = siteTimezone
  const tree = <StagePublicacao />
  setRuntimeTimezone('UTC')
  container.innerHTML = renderToString(tree)
  const serverText = container.querySelector('[data-testid="pub-dates"]')!.textContent

  setRuntimeTimezone(browserTimezone)
  const errors: unknown[] = []
  await act(async () => {
    root = hydrateRoot(container, tree, { onRecoverableError: (e) => errors.push(e) })
  })
  const browserText = container.querySelector('[data-testid="pub-dates"]')!.textContent
  return { serverText, browserText, errors }
}

describe('StagePublicacao dates across server and browser timezones', () => {
  it.each([
    ['America/Sao_Paulo', 'America/Sao_Paulo', '22 de dez.', '23 de dez.'],
    ['America/Sao_Paulo', 'Asia/Tokyo', '22 de dez.', '23 de dez.'],
    ['Asia/Tokyo', 'America/Sao_Paulo', '23 de dez.', '24 de dez.'],
  ])('site %s, browser %s: same text, no hydration error', async (site, browser, published, updated) => {
    const { serverText, browserText, errors } = await serverThenBrowser(site, browser)
    expect(errors).toEqual([])
    expect(serverText).toContain(`Publicado em ${published}`)
    expect(serverText).toContain(`Atualizado em ${updated}`)
    expect(browserText).toBe(serverText)
  })
})
