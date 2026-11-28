'use client'

import { useState, useTransition } from 'react'

type Props = {
  currentTheme: 'dark' | 'light'
  size?: number
}

export function ThemeToggle({ currentTheme, size = 44 }: Props) {
  const [theme, setTheme] = useState<'dark' | 'light'>(currentTheme)
  const [pending, startTransition] = useTransition()
  const [hovered, setHovered] = useState(false)

  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    startTransition(async () => {
      await fetch('/api/theme', {
        method: 'POST',
        body: JSON.stringify({ theme: next }),
        headers: { 'Content-Type': 'application/json' },
      })
      document.documentElement.dataset.theme = next
      document.documentElement.classList.toggle('dark', next === 'dark')
    })
  }

  return (
    <button
      onClick={toggle}
      disabled={pending}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      className="transition-colors duration-150"
      style={{
        width: size,
        height: size,
        border: `1px dashed ${hovered ? 'var(--pb-accent)' : 'var(--pb-line)'}`,
        background: 'transparent',
        borderRadius: 6,
        color: hovered ? 'var(--pb-ink)' : 'var(--pb-muted)',
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: Math.min(size * 0.5, 16),
        transition: 'color 0.15s ease, border-color 0.15s ease',
      }}
    >
      {theme === 'dark' ? '☀' : '☾'}
    </button>
  )
}
