// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { ContextualBanner } from '@/app/cms/(authed)/newsletters/_components/contextual-banner'

const banner = (errorMessage: string) =>
  render(<ContextualBanner nowMs={Date.now()} status="failed" scheduledAt={null} sendProgress={null} errorMessage={errorMessage} />)

describe('ContextualBanner send blocked', () => {
  afterEach(cleanup)

  it.each([
    ['unreplaced_marker', /has no real address/i],
    ['no_working_unsubscribe_link', /no working unsubscribe link/i],
  ])('explains %s in words', (code, text) => {
    const { container } = banner(code)
    expect(screen.getByText(text)).toBeTruthy()
    expect(container.textContent).not.toContain(code)
  })

  it.each(['SES: throttled', 'constructor'])('shows any other message (%s) as it came', (message) => {
    banner(message)
    expect(screen.getByText(message)).toBeTruthy()
  })
})
