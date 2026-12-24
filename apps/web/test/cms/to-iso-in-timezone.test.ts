// @vitest-environment node
import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest'
import { toISOInTimezone } from '@/lib/cms/format-site-datetime'

const originalTz = process.env.TZ

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-23T12:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  if (originalTz === undefined) delete process.env.TZ
  else process.env.TZ = originalTz
})

// The result must not depend on where the code runs: server (UTC) or a browser with DST.
describe.each(['UTC', 'America/New_York', 'Australia/Sydney'])('toISOInTimezone, runtime %s', (runtime) => {
  beforeEach(() => {
    process.env.TZ = runtime
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(runtime)
  })

  it.each([
    ['Australia/Sydney', '2026-04-05', '00:00', '2026-04-04T13:00:00.000Z'],
    ['Australia/Sydney', '2026-04-06', '00:00', '2026-04-05T14:00:00.000Z'],
    ['Australia/Sydney', '2026-10-04', '00:00', '2026-10-03T14:00:00.000Z'],
    ['Australia/Sydney', '2026-10-05', '00:00', '2026-10-04T13:00:00.000Z'],
    ['America/New_York', '2026-03-08', '00:00', '2026-03-08T05:00:00.000Z'],
    ['America/New_York', '2026-03-08', '12:00', '2026-03-08T16:00:00.000Z'],
    ['America/New_York', '2026-03-09', '00:00', '2026-03-09T04:00:00.000Z'],
    ['America/New_York', '2026-11-01', '00:00', '2026-11-01T04:00:00.000Z'],
    ['America/Sao_Paulo', '2026-03-08', '00:00', '2026-03-08T03:00:00.000Z'],
    ['America/Sao_Paulo', '2026-12-23', '21:10', '2026-12-24T00:10:00.000Z'],
    // Midnight does not exist: the day starts at 01:00 local.
    ['America/Santiago', '2026-09-06', '00:00', '2026-09-06T04:00:00.000Z'],
    ['America/Havana', '2026-03-08', '00:00', '2026-03-08T05:00:00.000Z'],
    // Midnight happens twice: the day starts at the first one.
    ['America/Havana', '2026-11-01', '00:00', '2026-11-01T04:00:00.000Z'],
  ])('%s %s %s', (tz, date, time, iso) => {
    expect(toISOInTimezone(date, time, tz)).toBe(iso)
  })
})
