import * as Sentry from '@sentry/nextjs'

/** Erro de leitor da home com o código do PostgREST, para o Sentry. */
export class ReaderError extends Error {
  constructor(msg: string, readonly code: string | undefined) {
    super(msg)
    this.name = 'ReaderError'
  }
}

/**
 * Roda um leitor cacheado (que LANÇA em erro, para o `unstable_cache` não guardar
 * o vazio). Em erro: Sentry e `empty`, só nesta chamada.
 */
export async function guardReader<T>(leitor: string, run: () => Promise<T>, empty: T): Promise<T> {
  try {
    return await run()
  } catch (e) {
    const code = e instanceof ReaderError ? e.code : undefined
    Sentry.captureMessage(`${leitor} falhou`, {
      level: 'error',
      tags: { component: 'reader-guard', leitor },
      extra: { code },
    })
    return empty
  }
}
