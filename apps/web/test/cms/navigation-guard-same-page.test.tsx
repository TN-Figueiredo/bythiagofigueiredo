// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, cleanup } from '@testing-library/react'
import { NavigationGuard } from '@/app/cms/(authed)/_shared/editor/navigation-guard'

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))

const flush = () => act(async () => { await Promise.resolve() })

describe('NavigationGuard: a mesma página não é saída', () => {
  beforeEach(() => { window.history.replaceState(null, '', '/cms/blog/new?from=x') })
  afterEach(() => { cleanup() })

  it.each(['replaceState', 'pushState'] as const)('%s para o mesmo endereço, ou sem endereço, passa direto', async (method) => {
    render(<NavigationGuard hasUnsavedChanges />)
    window.history[method]({ a: 1 }, '', '/cms/blog/new?from=x')
    window.history[method]({ a: 2 }, '', window.location.href)
    window.history[method]({ a: 3 }, '')
    await flush()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(window.history.state).toEqual({ a: 3 })
  })

  it.each(['/cms/blog', '/cms/blog/new?from=y'])('mudar para %s continua barrado', async (url) => {
    render(<NavigationGuard hasUnsavedChanges />)
    window.history.replaceState(null, '', url)
    await flush()
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(window.location.pathname + window.location.search).toBe('/cms/blog/new?from=x')
  })
})
