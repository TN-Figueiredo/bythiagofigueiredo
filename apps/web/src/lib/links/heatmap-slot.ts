const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/**
 * Cell of the day/hour click map (Mon=0) for an instant, on the site's clock.
 * Hourly UTC rows are passed as the instant the hour starts, so in half-hour
 * zones the whole row lands in the local hour where it starts.
 */
export function heatmapSlotter(timeZone: string): (at: Date) => { day: number; hour: number } {
  const format = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', hour: '2-digit', hourCycle: 'h23' })
  return (at) => {
    const parts = format.formatToParts(at)
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)!.value
    return { day: DAYS.indexOf(part('weekday')), hour: Number(part('hour')) }
  }
}
