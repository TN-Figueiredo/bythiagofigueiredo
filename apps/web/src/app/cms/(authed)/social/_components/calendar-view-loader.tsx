import { addWeeks, getISOWeek, getISOWeekYear, subWeeks } from 'date-fns'
import { listCalendarEvents, type CalendarEvent } from '@/lib/social/actions'
import { CalendarWeekView } from './calendar-week-view'
import { getSiteContext } from '@/lib/cms/site-context'
import { todayInSiteTz, toDateStringInTz, toISOInTimezone } from '@/lib/cms/format-site-datetime'

/**
 * The week is built from calendar days held as runtime-local midnight, so they
 * are read back with the runtime zone. Only real instants use the site zone.
 */
function dayKey(date: Date): string {
  return date.toLocaleDateString('sv-SE')
}

function getWeekRange(timezone: string, weekStr?: string): { from: string; to: string; weekLabel: string; startDate: Date } {
  let startDate: Date
  if (weekStr && /^\d{4}-W\d{2}$/.test(weekStr)) {
    const [year, week] = weekStr.split('-W').map(Number) as [number, number]
    const jan4 = new Date(year, 0, 4)
    const dayOfWeek = jan4.getDay() || 7
    startDate = new Date(jan4)
    startDate.setDate(jan4.getDate() - dayOfWeek + 1 + (week - 1) * 7)
  } else {
    const [year, month, day] = todayInSiteTz(timezone).split('-').map(Number) as [number, number, number]
    startDate = new Date(year, month - 1, day)
  }
  startDate.setHours(0, 0, 0, 0)

  const endDate = new Date(startDate)
  endDate.setDate(startDate.getDate() + 6)
  const afterEnd = new Date(startDate)
  afterEnd.setDate(startDate.getDate() + 7)

  return {
    from: toISOInTimezone(dayKey(startDate), '00:00', timezone)!,
    to: new Date(Date.parse(toISOInTimezone(dayKey(afterEnd), '00:00', timezone)!) - 1).toISOString(),
    weekLabel: isoWeekLabel(startDate),
    startDate,
  }
}

/** ISO 8601 week: the year is the one of that week's Thursday, not of the date. */
function isoWeekLabel(date: Date): string {
  return `${getISOWeekYear(date)}-W${String(getISOWeek(date)).padStart(2, '0')}`
}

export async function CalendarViewLoader({ siteId, week }: { siteId: string; week?: string }) {
  const { timezone } = await getSiteContext()
  const { from, to, weekLabel, startDate } = getWeekRange(timezone, week)
  const result = await listCalendarEvents(siteId, from, to)

  if (!result.ok) {
    return (
      <div className="mt-4 rounded-lg border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-sm text-amber-400">
        Erro ao carregar eventos do calendário
      </div>
    )
  }

  const events = result.data
  const prevWeek = isoWeekLabel(subWeeks(startDate, 1))
  const nextWeek = isoWeekLabel(addWeeks(startDate, 1))

  const endDate = new Date(startDate)
  endDate.setDate(startDate.getDate() + 6)

  const dateRange = `${startDate.getDate()} ${startDate.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')} – ${endDate.getDate()} ${endDate.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}`

  const days: Array<{ date: Date; dateStr: string; events: CalendarEvent[] }> = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(startDate)
    d.setDate(startDate.getDate() + i)
    const dateStr = dayKey(d)
    days.push({
      date: d,
      dateStr,
      events: events.filter(e => toDateStringInTz(new Date(e.scheduledAt), timezone) === dateStr),
    })
  }

  return (
    <CalendarWeekView
      days={days.map(d => ({
        dateStr: d.dateStr,
        dayName: d.date.toLocaleDateString('pt-BR', { weekday: 'short' }),
        dayNum: d.date.getDate(),
        isToday: d.dateStr === todayInSiteTz(timezone),
        events: d.events.map(e => ({
          postId: e.postId,
          title: e.title,
          time: e.scheduledAt ? new Date(e.scheduledAt).toLocaleTimeString('pt-BR', { timeZone: timezone, hour: '2-digit', minute: '2-digit' }) : '',
          tint: e.tint,
          status: e.status,
          provider: e.provider,
        })),
      }))}
      weekLabel={weekLabel}
      prevWeek={prevWeek}
      nextWeek={nextWeek}
      dateRange={dateRange}
    />
  )
}
