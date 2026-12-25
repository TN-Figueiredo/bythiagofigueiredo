'use client'

import { useNowMs } from '@/lib/cms/use-now-ms'
import { useSiteTimezone } from '@/lib/cms/site-timezone-context'
interface SaveFooterProps {
  isDirty: boolean
  updatedAt?: string
  /** O título do item não salvou. */
  titleFailed?: boolean
  /** Server clock at render time. */
  nowMs: number
}

function relativeTime(iso: string, now: number, timeZone: string): string {
  const then = new Date(iso).getTime()
  const diffMs = now - then
  if (diffMs < 0 || Number.isNaN(diffMs)) return ''

  const diffSec = Math.floor(diffMs / 1000)
  if (diffSec < 60) return 'agora'

  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `há ${diffMin} min`

  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `há ${diffHr} h`

  return new Date(iso).toLocaleDateString('pt-BR', { timeZone, day: '2-digit', month: 'short' })
}

export function SaveFooter({ isDirty, updatedAt, nowMs, titleFailed = false }: SaveFooterProps) {
  const now = useNowMs(nowMs)
  const siteTimezone = useSiteTimezone()
  const timeLabel = updatedAt ? relativeTime(updatedAt, now, siteTimezone) : ''

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex justify-between items-center px-4 py-1.5 text-[10px]"
      style={{
        borderTop: '1px solid var(--gem-border)',
        background: 'var(--gem-surface, rgba(26,29,40,0.4))',
      }}
    >
      <span
        className="flex items-center gap-1"
        style={{ color: isDirty ? 'var(--gem-warn)' : titleFailed ? 'var(--gem-danger)' : 'var(--gem-done)', fontWeight: !isDirty && titleFailed ? 600 : undefined }}
      >
        <span aria-hidden="true">{isDirty || titleFailed ? '⚠' : '✓'}</span>
        <span>
          {isDirty ? 'Seção não salva: toque em Salvar' : titleFailed ? 'Seção salva. Título não salvou.' : 'Seção salva'}
        </span>
      </span>
      <span style={{ color: 'var(--gem-dim)' }}>
        {isDirty
          ? timeLabel
          : timeLabel || null}
      </span>
    </div>
  )
}
