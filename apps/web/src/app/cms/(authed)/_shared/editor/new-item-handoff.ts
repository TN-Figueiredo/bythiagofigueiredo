// Texto de um item recém-criado, em memória, da tela de criação para a tela do item.
// A chave é o id do item: nunca é aplicado a outro.

const EXPIRES_MS = 60_000
const handoffs = new Map<string, { read: () => unknown; at: number }>()

/** `read` é chamada por quem recebe: devolve o que a tela antiga tem naquele instante. */
export function putHandoff<T>(id: string, read: () => T): void {
  handoffs.set(id, { read, at: Date.now() })
}

/** Só lê (pode rodar no render); quem aplicou chama `clearHandoff` num efeito. */
export function peekHandoff<T>(id: string): T | null {
  const entry = handoffs.get(id)
  if (!entry || Date.now() - entry.at > EXPIRES_MS) return null
  return entry.read() as T
}

export function clearHandoff(id: string): void {
  handoffs.delete(id)
}
