import * as Sentry from '@sentry/nextjs'

/**
 * Passo que roda depois de a escrita já ter valido no banco: se lançar, o erro
 * vai para o Sentry e o resultado da ação não muda. Só o id do post vai junto.
 */
export async function afterWrite(step: string, postId: string, fn: () => unknown): Promise<void> {
  try {
    await fn()
  } catch (err) {
    Sentry.captureException(err, { tags: { context: 'blog-after-write', step }, extra: { postId } })
  }
}
