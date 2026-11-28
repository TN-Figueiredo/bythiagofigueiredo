import Link from 'next/link'
import { localePath } from '@/lib/i18n/locale-path'

type Props = {
  locale: 'en' | 'pt-BR'
  t: Record<string, string>
}

export function PinboardFooter({ locale, t }: Props) {
  const year = new Date().getFullYear()

  return (
    <footer className="border-t border-[--pb-line] bg-[--pb-bg] mt-8 px-[18px] md:px-7 py-10">
      <div style={{ maxWidth: 1280, margin: '0 auto' }} className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        {/* Brand + tagline */}
        <div>
          <span className="font-fraunces text-pb-ink text-lg" style={{ letterSpacing: '-0.02em' }}>
            by<em>thiago</em><span className="text-pb-accent">.</span>
          </span>
          <p className="text-pb-muted text-xs mt-1">{t['footer.tagline']}</p>
        </div>

        {/* Links */}
        <nav className="flex flex-wrap gap-x-5 gap-y-0 text-pb-muted text-sm" aria-label="Footer navigation">
          <Link href={localePath('/blog', locale)} className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center hover:text-pb-ink transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--pb-accent)]">{t['footer.blog']}</Link>
          <Link href={localePath('/newsletters', locale)} className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center hover:text-pb-ink transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--pb-accent)]">{t['footer.newsletters']}</Link>
          <Link href={localePath('/contact', locale)} className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center hover:text-pb-ink transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--pb-accent)]">{t['footer.contact']}</Link>
          <Link href={localePath('/privacy', locale)} className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center hover:text-pb-ink transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--pb-accent)]">{locale === 'pt-BR' ? 'Privacidade' : 'Privacy'}</Link>
          <Link href={localePath('/terms', locale)} className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center hover:text-pb-ink transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--pb-accent)]">{locale === 'pt-BR' ? 'Termos' : 'Terms'}</Link>
          <a href="/waitlists/rights" className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center hover:text-pb-ink transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--pb-accent)]">{locale === 'pt-BR' ? 'Meus dados' : 'My data'}</a>
          <a href="/feed.xml" className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center hover:text-pb-ink transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--pb-accent)]" title="RSS Feed">RSS</a>
          <a href="https://dev.bythiagofigueiredo.com" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center hover:text-pb-ink transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--pb-accent)] opacity-60">Dev ↗</a>
        </nav>

        {/* Copyright */}
        <p className="text-pb-faint text-xs font-mono">
          {(t['footer.copyright'] ?? '').replace('{year}', String(year))} · {t['footer.madeIn'] ?? ''}
        </p>
      </div>
    </footer>
  )
}
