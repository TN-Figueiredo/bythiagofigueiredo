// Per-user limit of test sends (in memory, per process): one a minute, ten an
// hour. Shared by the editor and the test center.

const lastSendMap = new Map<string, number>()
const hourlySendMap = new Map<string, { count: number; windowStart: number }>()

const COOLDOWN_MS = 60_000
const HOURLY_CAP = 10
const HOUR_MS = 60 * 60 * 1000

function checkTestSendLimit(userId: string): 'rate_limited' | 'hourly_limit_exceeded' | null {
  const now = Date.now()

  // 60s cooldown
  const lastSend = lastSendMap.get(userId)
  if (lastSend && now - lastSend < COOLDOWN_MS) {
    return 'rate_limited'
  }

  // Hourly cap
  const hourly = hourlySendMap.get(userId)
  if (hourly) {
    if (now - hourly.windowStart > HOUR_MS) {
      // Reset window
      hourlySendMap.set(userId, { count: 0, windowStart: now })
    } else if (hourly.count >= HOURLY_CAP) {
      return 'hourly_limit_exceeded'
    }
  }

  return null
}

function recordTestSend(userId: string): void {
  const now = Date.now()
  lastSendMap.set(userId, now)

  const hourly = hourlySendMap.get(userId)
  if (!hourly || now - hourly.windowStart > HOUR_MS) {
    hourlySendMap.set(userId, { count: 1, windowStart: now })
  } else {
    hourly.count += 1
  }
}

/** Checks and takes the slot in one synchronous step, so parallel calls cannot all pass. */
export function takeTestSendSlot(userId: string): 'rate_limited' | 'hourly_limit_exceeded' | null {
  const error = checkTestSendLimit(userId)
  if (!error) recordTestSend(userId)
  return error
}

export function resetTestSendLimits(): void {
  lastSendMap.clear()
  hourlySendMap.clear()
}
