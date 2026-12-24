import * as Sentry from '@sentry/nextjs'

/** PostgREST `max_rows`: one request never returns more than this, whatever `.limit()` asks. */
const PAGE = 1000

/**
 * Reads a query past the 1000-row cap. The query needs a total order (end it on a unique
 * column). An error on any page gives no rows, never a silently partial list.
 */
export async function readPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  maxPages = 50,
): Promise<T[]> {
  const out: T[] = []
  for (let n = 0; n < maxPages; n++) {
    const { data, error } = await page(n * PAGE, n * PAGE + PAGE - 1)
    if (error) {
      Sentry.captureException(error, { tags: { links: 'true', component: 'read-pages' } })
      return []
    }
    out.push(...(data ?? []))
    if ((data?.length ?? 0) < PAGE) break
  }
  return out
}
