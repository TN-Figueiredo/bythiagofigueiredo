'use client'

import { useSyncExternalStore, type ComponentProps } from 'react'
import { usePathname } from 'next/navigation'
import { Toaster } from 'sonner'

// The only Toaster of the CMS, mounted by the (authed) layout: sonner repeats every toast in each mounted Toaster.
type Options = Omit<ComponentProps<typeof Toaster>, 'theme'>

const PILL: Options = {
  position: 'bottom-center',
  toastOptions: { style: { borderRadius: '999px', boxShadow: 'var(--shadow-pop)' } },
}

const PLAYLIST_CANVAS: Options = { position: 'bottom-right' }

const NEWSLETTER_LIST: Options = {
  position: 'bottom-right',
  visibleToasts: 3,
  toastOptions: {
    classNames: {
      success: 'bg-green-50 border-green-200 text-green-800',
      error: 'bg-red-50 border-red-200 text-red-800',
      warning: 'bg-yellow-50 border-yellow-200 text-yellow-800',
    },
  },
}

function optionsFor(pathname: string): Options {
  if (pathname === '/cms/newsletters') return NEWSLETTER_LIST
  if (/^\/cms\/playlists\/(?!new$)[^/]+$/.test(pathname)) return PLAYLIST_CANVAS
  return PILL
}

// The CMS theme lives in <html data-theme>, changed at runtime by the theme toggle.
function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  return () => observer.disconnect()
}
const readTheme = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')
const serverTheme = () => 'dark' as const

export function CmsToaster() {
  const pathname = usePathname() ?? ''
  const theme = useSyncExternalStore(subscribeTheme, readTheme, serverTheme)
  return <Toaster theme={theme} duration={4000} {...optionsFor(pathname)} />
}
