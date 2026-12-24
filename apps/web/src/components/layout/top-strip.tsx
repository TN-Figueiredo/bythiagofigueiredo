'use client'

import { usePathname } from 'next/navigation'

const CONTENT_PREFIXES = ['/blog/', '/campaigns/']

function isContentPath(bare: string): boolean {
  return CONTENT_PREFIXES.some((p) => bare.startsWith(p))
}

export function TopStrip() {
  const pathname = usePathname()
  const isPt = pathname === '/pt' || pathname.startsWith('/pt/')

  const barePath = isPt ? (pathname.slice(3) || '/') : pathname

  const switchedPath = isContentPath(barePath)
    ? (isPt ? '/' : '/pt')
    : (isPt ? barePath : (pathname === '/' ? '/pt' : `/pt${pathname}`))

  return (
    <div
      className="top-strip-bar pl-7 pr-[18px] min-[360px]:pr-7"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 999,
        height: 44,
        background: 'var(--pb-strip)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
        borderBottom: '1px solid var(--pb-line)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
      }}
    >
      <div
        data-testid="lang-pill"
        className="font-jetbrains"
        style={{
          display: 'flex',
          background: 'var(--pb-pill)',
          borderRadius: 999,
          padding: 3,
          fontSize: 11,
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
        }}
      >
        {isPt ? (
          <span
            data-active="true"
            style={{
              background: 'var(--pb-ink)',
              color: 'var(--pb-bg)',
              borderRadius: 999,
              padding: '4px 10px',
              fontWeight: 600,
            }}
          >
            PT
          </span>
        ) : (
          <a
            href={switchedPath}
            hrefLang="pt"
            style={{
              color: 'var(--pb-ink)',
              textDecoration: 'none',
              opacity: 0.7,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minWidth: 44,
              position: 'relative',
              padding: '13.25px 14.5px 14.25px',
              margin: '-9.25px -4.5px -10.25px',
            }}
          >
            PT
          </a>
        )}
        {!isPt ? (
          <span
            data-active="true"
            style={{
              background: 'var(--pb-ink)',
              color: 'var(--pb-bg)',
              borderRadius: 999,
              padding: '4px 10px',
              fontWeight: 600,
            }}
          >
            EN
          </span>
        ) : (
          <a
            href={switchedPath}
            hrefLang="en"
            style={{
              color: 'var(--pb-ink)',
              textDecoration: 'none',
              opacity: 0.7,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minWidth: 44,
              position: 'relative',
              padding: '13.25px 14.5px 14.25px',
              margin: '-9.25px -4.5px -10.25px',
            }}
          >
            EN
          </a>
        )}
      </div>
    </div>
  )
}
