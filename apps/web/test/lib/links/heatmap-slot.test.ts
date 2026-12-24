// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { heatmapSlotter } from '@/lib/links/heatmap-slot'

// Mon=0 … Sun=6
const at = (tz: string, iso: string) => heatmapSlotter(tz)(new Date(iso))

describe('heatmapSlotter', () => {
  it('00:10Z of Thursday is Wednesday 21h in São Paulo', () => {
    expect(at('America/Sao_Paulo', '2026-12-24T00:10:00Z')).toEqual({ day: 2, hour: 21 })
  })

  it('is Thursday 09h in Tokyo', () => {
    expect(at('Asia/Tokyo', '2026-12-24T00:10:00Z')).toEqual({ day: 3, hour: 9 })
  })

  it('writes local midnight as hour 0, not 24', () => {
    expect(at('America/Sao_Paulo', '2026-12-24T03:00:00Z')).toEqual({ day: 3, hour: 0 })
  })

  it('files an hourly UTC row under the local hour where it starts (Kolkata, +05:30)', () => {
    // The 18:00-18:59Z row spans local 23:30-00:29; all of it goes to Wednesday 23h.
    expect(at('Asia/Kolkata', '2026-12-23T18:00:00Z')).toEqual({ day: 2, hour: 23 })
    expect(at('Asia/Kolkata', '2026-12-23T18:45:00Z')).toEqual({ day: 3, hour: 0 })
  })

  it('follows the New York DST change', () => {
    // 2026-03-08: 02h does not exist
    expect(at('America/New_York', '2026-03-08T06:00:00Z')).toEqual({ day: 6, hour: 1 })
    expect(at('America/New_York', '2026-03-08T07:00:00Z')).toEqual({ day: 6, hour: 3 })
    // 2026-11-01: 01h happens twice
    expect(at('America/New_York', '2026-11-01T05:00:00Z')).toEqual({ day: 6, hour: 1 })
    expect(at('America/New_York', '2026-11-01T06:00:00Z')).toEqual({ day: 6, hour: 1 })
  })
})
