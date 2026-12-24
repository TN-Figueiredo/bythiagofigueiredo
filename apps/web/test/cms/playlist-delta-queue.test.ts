import { describe, it, expect } from 'vitest'
import { emptyDelta, mergeFailedDelta, type PendingDelta } from '@/lib/playlists/delta-queue'

const pos = (id: string, x: number) => [id, { id, position_x: x, position_y: 0, sort_order: 1 }] as const
const edge = (s: string, t: string, type: 'sequence' | 'related' = 'sequence') => ({ source_item_id: s, target_item_id: t, edge_type: type })
const delta = (over: Partial<PendingDelta>): PendingDelta => ({ ...emptyDelta(), ...over })

describe('mergeFailedDelta', () => {
  it('keeps what was not sent and lets the newer change win', () => {
    const merged = mergeFailedDelta(
      delta({ itemsUpserted: new Map([pos('a', 1), pos('b', 1)]), edgesCreated: [edge('a', 'b')], edgesRemoved: new Set(['e1']) }),
      delta({ itemsUpserted: new Map([pos('a', 2)]), edgesCreated: [edge('a', 'b', 'related')], edgesRemoved: new Set(['e2']) }),
      new Set(),
      new Set(['e1', 'e2']),
    )
    expect(merged.itemsUpserted.get('a')!.position_x).toBe(2)
    expect(merged.itemsUpserted.get('b')!.position_x).toBe(1)
    expect(merged.edgesCreated).toEqual([edge('a', 'b', 'related')])
    expect([...merged.edgesRemoved]).toEqual(['e1', 'e2'])
  })

  it('drops the change and the edges of an item removed afterwards', () => {
    const merged = mergeFailedDelta(
      delta({ itemsUpserted: new Map([pos('a', 1), pos('b', 1)]), edgesCreated: [edge('a', 'c'), edge('c', 'b'), edge('c', 'd')] }),
      delta({ itemsRemoved: new Set(['a']) }),
      new Set(['a', 'b']),
      new Set(),
    )
    expect(merged.itemsUpserted.size).toBe(0)
    expect(merged.edgesCreated).toEqual([edge('c', 'd')])
    expect([...merged.itemsRemoved]).toEqual(['a'])
  })

  it('drops a removal that was undone while it was in flight', () => {
    const merged = mergeFailedDelta(
      delta({ itemsRemoved: new Set(['a', 'b']), edgesRemoved: new Set(['e1', 'e2']) }),
      emptyDelta(),
      new Set(['b']),
      new Set(['e2']),
    )
    expect([...merged.itemsRemoved]).toEqual(['b'])
    expect([...merged.edgesRemoved]).toEqual(['e2'])
  })
})
