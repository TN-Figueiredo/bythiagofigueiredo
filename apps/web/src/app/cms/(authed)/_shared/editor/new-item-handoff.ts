// Texto de um item recém-criado, em memória, da tela de criação para a tela do item.
// A chave é o id do item: nunca é aplicado a outro.

const EXPIRES_MS = 60_000
// Menor que o teto do envio: a espera corre dentro dele.
const SETTLE_TIMEOUT_MS = 15_000
const handoffs = new Map<string, { read: () => unknown; at: number }>()

const expired = (at: number) => Date.now() - at > EXPIRES_MS

/** Espera os envios da tela antiga, com teto, para o texto velho não chegar depois do novo. */
export async function waitSettled(settled: () => Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    settled(),
    new Promise<void>((resolve) => { timer = setTimeout(resolve, SETTLE_TIMEOUT_MS) }),
  ])
  clearTimeout(timer)
}

/** `read` é chamada por quem recebe: devolve o que a tela antiga tem naquele instante. */
export function putHandoff<T>(id: string, read: () => T): void {
  for (const [key, entry] of handoffs) if (expired(entry.at)) handoffs.delete(key)
  handoffs.set(id, { read, at: Date.now() })
}

/** Só lê (pode rodar no render); quem aplicou chama `clearHandoff` num efeito. */
export function peekHandoff<T>(id: string): T | null {
  const entry = handoffs.get(id)
  if (!entry) return null
  if (expired(entry.at)) {
    handoffs.delete(id)
    return null
  }
  return entry.read() as T
}

export function clearHandoff(id: string): void {
  handoffs.delete(id)
}
