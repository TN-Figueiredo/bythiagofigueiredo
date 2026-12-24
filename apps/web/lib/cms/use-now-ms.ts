'use client'

import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

/**
 * "Now" for relative ages: the server's clock while rendering on the server and
 * hydrating (so both agree), the browser's clock from then on.
 */
export function useNowMs(serverNowMs: number): number {
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false)
  return hydrated ? Date.now() : serverNowMs
}
