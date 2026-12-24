import type { EdgeType } from './types'

export interface PendingDelta {
  itemsUpserted: Map<string, { id: string; position_x: number; position_y: number; sort_order: number }>
  itemsRemoved: Set<string>
  edgesCreated: Array<{ source_item_id: string; target_item_id: string; edge_type: EdgeType; label?: string }>
  edgesRemoved: Set<string>
}

export const emptyDelta = (): PendingDelta => ({
  itemsUpserted: new Map(),
  itemsRemoved: new Set(),
  edgesCreated: [],
  edgesRemoved: new Set(),
})

export const hasPending = (d: PendingDelta): boolean =>
  d.itemsUpserted.size > 0 || d.itemsRemoved.size > 0 || d.edgesCreated.length > 0 || d.edgesRemoved.size > 0

/**
 * Puts a delta that was not confirmed back under what was queued while it was in flight.
 * The newer change wins, and nothing about a removed item is sent again except its removal.
 */
export function mergeFailedDelta(
  failed: PendingDelta,
  newer: PendingDelta,
  removedItemIds: ReadonlySet<string>,
  removedEdgeIds: ReadonlySet<string>,
): PendingDelta {
  // A removal undone while it was in flight is not sent again.
  const itemsRemoved = new Set([...[...failed.itemsRemoved].filter((id) => removedItemIds.has(id)), ...newer.itemsRemoved])
  const gone = (id: string) => itemsRemoved.has(id) || removedItemIds.has(id)
  const pair = (e: PendingDelta['edgesCreated'][number]) => `${e.source_item_id}>${e.target_item_id}`
  const newerPairs = new Set(newer.edgesCreated.map(pair))

  return {
    itemsUpserted: new Map([...failed.itemsUpserted, ...newer.itemsUpserted].filter(([id]) => !gone(id))),
    itemsRemoved,
    edgesCreated: [...failed.edgesCreated.filter((e) => !newerPairs.has(pair(e))), ...newer.edgesCreated]
      .filter((e) => !gone(e.source_item_id) && !gone(e.target_item_id)),
    edgesRemoved: new Set([...[...failed.edgesRemoved].filter((id) => removedEdgeIds.has(id)), ...newer.edgesRemoved]),
  }
}
