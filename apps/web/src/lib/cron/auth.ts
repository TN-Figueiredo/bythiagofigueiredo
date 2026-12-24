import { timingSafeEqual } from 'node:crypto'

/**
 * Autorização das rotas chamadas por cron: `Authorization: Bearer <CRON_SECRET>`.
 * Variável ausente ou vazia recusa tudo (senão o texto "Bearer undefined" passaria).
 */
export function isCronAuthorized(req: Request): boolean {
  const authHeader = req.headers.get('authorization')
  const expected = process.env.CRON_SECRET
  if (!expected || !authHeader) return false
  const expectedBuf = Buffer.from(`Bearer ${expected}`)
  const actualBuf = Buffer.from(authHeader)
  if (expectedBuf.length !== actualBuf.length) return false
  return timingSafeEqual(expectedBuf, actualBuf)
}
