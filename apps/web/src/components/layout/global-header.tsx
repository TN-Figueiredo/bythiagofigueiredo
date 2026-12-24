import Link from 'next/link'
import { BrandWordmark } from '@/components/brand/brand-wordmark'
import { localePath } from '@/lib/i18n/locale-path'
import type { GlobalHeaderProps } from './header-types'
import { buildNavItems } from './header-types'
import { DesktopNav } from './desktop-nav'
import { HeaderCTAs } from './header-ctas'
import { ThemeToggle } from './theme-toggle'
import { MobileNavDrawer } from './mobile-nav-drawer'

export function GlobalHeader({ locale, currentTheme, variant, ctas, t, channelUrl }: GlobalHeaderProps) {
  const homeHref = localePath('/', locale)
  const items = buildNavItems(locale, variant, t)

  return (
    <header
      style={{
        position: 'sticky',
        top: 44,
        zIndex: 5,
        background: 'var(--pb-bg)',
        borderBottom: '1px dashed var(--pb-line)',
      }}
    >
      <div
        className="pl-[18px] pr-1.5 gap-2 min-[360px]:pr-[18px] min-[360px]:gap-3 md:px-7 md:gap-6"
        style={{
          maxWidth: 1280,
          margin: '0 auto',
          paddingTop: 8,
          paddingBottom: 8,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexShrink: 0 }}>
          <Link href={homeHref} aria-label="by Thiago Figueiredo" className="no-underline inline-flex min-h-[44px] items-center focus-visible:outline-2 focus-visible:outline-[var(--pb-accent)]">
            <span className="hidden min-[1120px]:inline-block"><BrandWordmark theme={currentTheme} size={22} /></span>
            <span className="inline-block min-[1120px]:hidden"><BrandWordmark theme={currentTheme} size={18} /></span>
          </Link>
          <span
            aria-hidden="true"
            className="font-caveat hidden min-[1120px]:inline-block"
            style={{
              fontSize: 17,
              color: 'var(--pb-accent)',
              transform: 'rotate(-1deg)',
              opacity: 0.85,
              whiteSpace: 'nowrap',
            }}
          >
            — blog + canal —
          </span>
        </div>

        <DesktopNav items={items} />

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <div className="hidden min-[1120px]:flex items-center gap-2">
            <HeaderCTAs variant={ctas} locale={locale} t={t} channelUrl={channelUrl} />
            <ThemeToggle currentTheme={currentTheme} />
          </div>
          <MobileNavDrawer
            locale={locale}
            currentTheme={currentTheme}
            variant={variant}
            ctas={ctas}
            t={t}
            channelUrl={channelUrl}
          />
        </div>
      </div>
    </header>
  )
}
