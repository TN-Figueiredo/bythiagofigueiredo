'use client'

import { useEffect, useState } from 'react'

// O link "Hub" dos editores volta com os filtros que o Hub tinha. sessionStorage pode faltar
// ou lançar (navegação privada): aí vale o href padrão.
const FILTERS = new Set(['tab', 'tag', 'locale', 'type'])

export function useRememberHubQuery(key: string, query: string): void {
  useEffect(() => {
    try { window.sessionStorage.setItem(key, query) } catch { /* sem armazenamento */ }
  }, [key, query])
}

/** O servidor renderiza `fallback`; a query guardada entra depois de montar. */
export function useHubHref(key: string, base: string, fallback: string): string {
  const [href, setHref] = useState(fallback)
  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem(key)
      if (stored === null) return
      const query = new URLSearchParams([...new URLSearchParams(stored)].filter(([k]) => FILTERS.has(k))).toString()
      setHref(query ? `${base}?${query}` : base)
    } catch { /* sem armazenamento */ }
  }, [key, base])
  return href
}
