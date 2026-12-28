'use client'

import { useEffect, useRef } from 'react'
import { computeGraphHash } from './graph-hash'
import type { PlaylistItemEnriched, PlaylistEdgeRow } from '@/lib/playlists/types'

const AUTO_SNAPSHOT_INTERVAL_S = 300
const SAVE_TRANSITION_TIME_S = 1.5

interface UseAutoSnapshotOptions {
  playlistId: string
  siteId: string
  items: PlaylistItemEnriched[]
  edges: PlaylistEdgeRow[]
  saveState: 'saved' | 'saving' | 'error'
  enabled: boolean
  onCreateSnapshot: (siteId: string, playlistId: string, type: 'auto', label: string) => Promise<unknown>
}

export function useAutoSnapshot({
  playlistId,
  siteId,
  items,
  edges,
  saveState,
  enabled,
  onCreateSnapshot,
}: UseAutoSnapshotOptions): void {
  const accumulatedTimeRef = useRef(0)
  const lastSaveStateRef = useRef(saveState)
  const lastSnapshotHashRef = useRef('')

  useEffect(() => {
    if (!enabled) return

    const prev = lastSaveStateRef.current
    lastSaveStateRef.current = saveState

    if (prev === 'saving' && saveState === 'saved') {
      accumulatedTimeRef.current += SAVE_TRANSITION_TIME_S

      if (accumulatedTimeRef.current >= AUTO_SNAPSHOT_INTERVAL_S) {
        const currentHash = computeGraphHash(
          items,
          edges,
        )

        if (currentHash !== lastSnapshotHashRef.current) {
          lastSnapshotHashRef.current = currentHash
          accumulatedTimeRef.current = 0
          const now = new Date()
          const label = `Auto-save ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`
          onCreateSnapshot(siteId, playlistId, 'auto', label).catch(() => {})
        } else {
          accumulatedTimeRef.current = 0
        }
      }
    }
  }, [saveState, enabled, items, edges, playlistId, siteId, onCreateSnapshot])
}
