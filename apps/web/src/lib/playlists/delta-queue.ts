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

/**
 * A graph read from the server, with what is not stored there yet applied on top:
 * removed things stay out and waiting positions win (later maps win over earlier ones).
 */
export function applyPending<
  I extends { id: string; position_x: number; position_y: number; sort_order: number },
  E extends { id: string; source_item_id: string; target_item_id: string },
>(
  graph: { items: I[]; edges: E[] },
  removedItemIds: ReadonlySet<string>,
  removedEdgeIds: ReadonlySet<string>,
  upserts: ReadonlyArray<PendingDelta['itemsUpserted']>,
): { items: I[]; edges: E[] } {
  const positions = new Map(upserts.flatMap((map) => [...map]))
  return {
    items: graph.items.filter((i) => !removedItemIds.has(i.id)).map((i) => ({ ...i, ...positions.get(i.id) })),
    edges: graph.edges.filter(
      (e) => !removedEdgeIds.has(e.id) && !removedItemIds.has(e.source_item_id) && !removedItemIds.has(e.target_item_id),
    ),
  }
}
