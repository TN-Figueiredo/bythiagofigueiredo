import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

// Mock the package component — test only that the consumer wires it correctly
const mockAdminLogin = vi.fn((_props: unknown) => (
  <div data-testid="admin-login-component">AdminLogin mounted</div>
))
vi.mock('@tn-figueiredo/admin/login', () => ({
  AdminLogin: (props: unknown) => mockAdminLogin(props),
  AdminForgotPassword: (_props: unknown) => <div data-testid="admin-forgot-component">AdminForgotPassword mounted</div>,
}))

// Track F4 made /admin/login a server component. See cms-login.test.tsx for
// the shared mock contract.
vi.mock('next/headers', () => ({
  headers: async () => ({ get: () => null }),
}))
vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    rpc: vi.fn(async () => ({ data: null, error: null })),
  })),
}))

// Mock the actions re-exports (these are 'use server' — cannot run in vitest)
vi.mock('../../src/app/admin/login/actions', () => ({
  signInWithPassword: vi.fn(),
  signInWithGoogle: vi.fn(),
}))
vi.mock('../../src/app/admin/forgot/actions', () => ({
  forgotPassword: vi.fn(),
}))
vi.mock('@tn-figueiredo/cms/login', () => ({
  CmsResetPassword: () => <div data-testid="cms-reset-component">CmsResetPassword mounted</div>,
}))
vi.mock('../../src/app/admin/reset/actions', () => ({
  resetPassword: vi.fn(),
}))
vi.mock('../../lib/auth/has-recovery-session', () => ({
  hasRecoverySession: vi.fn(async () => true),
}))

import AdminLoginPage from '../../src/app/admin/login/page'
import AdminForgotPage from '../../src/app/admin/forgot/page'
import AdminResetPage from '../../src/app/admin/reset/page'

describe('admin login pages', () => {
  it('mounts <AdminLogin> with actions and optional turnstile prop', async () => {
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'test-key'
    const el = await AdminLoginPage({})
    render(el)
    expect(screen.getByTestId('admin-login-component')).toBeTruthy()
    const callProps = mockAdminLogin.mock.calls[0]?.[0] as Record<string, unknown>
    expect(callProps).toHaveProperty('actions')
    expect(callProps).toHaveProperty('turnstile')
    expect((callProps.turnstile as { siteKey: string }).siteKey).toBe('test-key')
  })

  it('passes undefined turnstile when NEXT_PUBLIC_TURNSTILE_SITE_KEY is unset', async () => {
    delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
    mockAdminLogin.mockClear()
    const el = await AdminLoginPage({})
    render(el)
    const callProps = mockAdminLogin.mock.calls[0]?.[0] as Record<string, unknown>
    expect(callProps.turnstile).toBeUndefined()
  })

  it('mounts <AdminForgotPassword>', () => {
    render(<AdminForgotPage />)
    expect(screen.getByTestId('admin-forgot-component')).toBeTruthy()
  })

  it('mounts the reset form', async () => {
    render(await AdminResetPage())
    expect(screen.getByTestId('cms-reset-component')).toBeTruthy()
  })
})
