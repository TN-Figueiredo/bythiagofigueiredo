export interface FormatSiteDateTimeOpts {
  mode?: 'full' | 'short' | 'time-only'
  includeLocal?: boolean
  includeSeconds?: boolean
}

export interface FormatSiteDateTimeResult {
  primary: string
  local: string
  crossDay: boolean
  tooltip: string
  tzAbbr: string
  localTzAbbr: string
}

export const DEFAULT_SITE_TIMEZONE = 'America/Sao_Paulo'

/** An empty or unknown zone makes every Intl call throw and takes the page down. */
export function safeSiteTimezone(timezone: string | null | undefined): string {
  if (!timezone) return DEFAULT_SITE_TIMEZONE
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone })
    return timezone
  } catch {
    return DEFAULT_SITE_TIMEZONE
  }
}

export function getTimezoneAbbr(timezone: string, date?: Date): string {
  const d = date ?? new Date()
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    timeZoneName: 'short',
  }).formatToParts(d)
  return parts.find((p) => p.type === 'timeZoneName')?.value ?? timezone
}

export function todayInSiteTz(siteTimezone: string): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: siteTimezone })
}

/** Share of the day already elapsed on the site's clock, 0-100. */
export function dayProgressInTz(siteTimezone: string): number {
  const [hours, minutes] = formatTimeParts(new Date(), siteTimezone, false).split(':').map(Number) as [number, number]
  return Math.round(((hours * 60 + minutes) / 1440) * 100)
}

function formatTimeParts(
  date: Date,
  timezone: string,
  includeSeconds: boolean,
): string {
  const opts: Intl.DateTimeFormatOptions = {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }
  if (includeSeconds) opts.second = '2-digit'
  return date.toLocaleTimeString('en-GB', opts)
}

function formatDateShort(date: Date, timezone: string): string {
  return date.toLocaleDateString('en-US', {
    timeZone: timezone,
    month: 'short',
    day: 'numeric',
  })
}

function formatDateFull(date: Date, timezone: string): string {
  return date.toLocaleDateString('en-US', {
    timeZone: timezone,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function formatIsoInTz(date: Date, timezone: string): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '0'
  const y = get('year')
  const mo = get('month')
  const d = get('day')
  const h = get('hour')
  const mi = get('minute')
  const s = get('second')

  const utcMs = date.getTime()
  const wallMs = Date.UTC(
    parseInt(y),
    parseInt(mo) - 1,
    parseInt(d),
    parseInt(h),
    parseInt(mi),
    parseInt(s),
  )
  const offsetMs = wallMs - utcMs
  const offsetMin = Math.round(offsetMs / 60_000)
  const sign = offsetMin >= 0 ? '+' : '-'
  const absMin = Math.abs(offsetMin)
  const offsetH = pad(Math.floor(absMin / 60))
  const offsetM = pad(absMin % 60)

  return `${y}-${mo}-${d}T${h}:${mi}:${s}${sign}${offsetH}:${offsetM}`
}

function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return 'UTC'
  }
}

export function formatSiteDateTime(
  date: Date | string,
  siteTimezone: string,
  opts?: FormatSiteDateTimeOpts,
): FormatSiteDateTimeResult {
  const d = typeof date === 'string' ? new Date(date) : date
  const mode = opts?.mode ?? 'full'
  const includeLocal = opts?.includeLocal ?? true
  const includeSeconds = opts?.includeSeconds ?? false

  const localTimezone = getBrowserTimezone()
  const tzAbbr = getTimezoneAbbr(siteTimezone, d)
  const localTzAbbr = getTimezoneAbbr(localTimezone, d)

  const siteDate = toDateStringInTz(d, siteTimezone)
  const localDate = toDateStringInTz(d, localTimezone)
  const crossDay = includeLocal && siteDate !== localDate

  const siteTime = formatTimeParts(d, siteTimezone, includeSeconds)
  const localTime = formatTimeParts(d, localTimezone, includeSeconds)

  let primary: string
  let local: string

  switch (mode) {
    case 'time-only':
      primary = siteTime
      local = includeLocal ? localTime : ''
      break
    case 'short':
      primary = `${formatDateShort(d, siteTimezone)} at ${siteTime}`
      local = includeLocal
        ? `${formatDateShort(d, localTimezone)} at ${localTime}`
        : ''
      break
    case 'full':
    default:
      primary = `${formatDateFull(d, siteTimezone)} at ${siteTime}`
      local = includeLocal
        ? `${formatDateFull(d, localTimezone)} at ${localTime}`
        : ''
      break
  }

  const tooltip = `${formatIsoInTz(d, siteTimezone)} (${siteTimezone})`

  return { primary, local, crossDay, tooltip, tzAbbr, localTzAbbr }
}

/** The wall clock of `d` in `tz`, written as if it were UTC. */
function wallClockMs(d: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0')
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
}

export function getTimezoneOffsetHours(
  tz1: string,
  tz2: string,
  date?: Date,
): number {
  const d = date ?? new Date()
  return (wallClockMs(d, tz1) - wallClockMs(d, tz2)) / 3_600_000
}

export function toDateStringInTz(d: Date, siteTimezone: string): string {
  return d.toLocaleDateString('sv-SE', { timeZone: siteTimezone })
}

export function tomorrowInSiteTz(siteTimezone: string): string {
  const now = new Date()
  const todayStr = todayInSiteTz(siteTimezone)
  const todayMs = new Date(`${todayStr}T12:00:00Z`).getTime()
  const tomorrowMs = todayMs + 86_400_000
  return new Date(tomorrowMs).toLocaleDateString('sv-SE', { timeZone: 'UTC' })
}

export function toISOInTimezone(dateStr: string, timeStr: string, tz: string): string | null {
  if (!dateStr || !timeStr) return null
  const naive = new Date(`${dateStr}T${timeStr}:00Z`)
  if (isNaN(naive.getTime())) return null
  if (tz === 'UTC') return naive.toISOString()
  // The offset has to be the one in force at the resulting instant, not at the
  // same digits read as UTC, so it is measured twice.
  const wall = naive.getTime()
  const offsetAt = (ms: number) => ms - wallClockMs(new Date(ms), tz)
  const first = wall + offsetAt(wall)
  const second = wall + offsetAt(first)
  if (first === second) return new Date(first).toISOString()
  if (wallClockMs(new Date(second), tz) === wall) return new Date(second).toISOString()
  // That wall time was skipped by the clocks: move it forward by the size of the
  // gap (New York 02:30 -> 03:30). Only when the gap starts at midnight is this
  // the first instant of the day. A repeated wall time is settled above: the
  // earlier occurrence west of UTC, the later one east of it.
  return new Date(Math.max(first, second)).toISOString()
}

export function formatSchedulePreview(
  date: Date,
  tz: string,
): { dateStr: string; timeStr: string; tzAbbr: string; dateKey: string } {
  const dateStr = date.toLocaleDateString('en-US', { timeZone: tz, month: 'short', day: 'numeric', year: 'numeric' })
  const timeStr = date.toLocaleTimeString('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false })
  const tzAbbr = getTimezoneAbbr(tz, date)
  const dateKey = toDateStringInTz(date, tz)
  return { dateStr, timeStr, tzAbbr, dateKey }
}
