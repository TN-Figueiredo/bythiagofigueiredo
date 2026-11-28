import type { HomeInstagramPost } from './types'

const DAY_MS = 86_400_000

/**
 * Instagram da home: só post com foto; a seção some se o mais novo (entre os com foto, de
 * todos os devolvidos pelo leitor, não só dos primeiros slots) passa de `maxAgeDays`;
 * senão os 5 mais recentes por `igTimestamp` (a ordem dos slots não conta).
 */
export function selectInstagramPosts(
  posts: HomeInstagramPost[],
  now: Date,
  maxAgeDays = 60,
): HomeInstagramPost[] {
  const withPhoto = posts
    .filter((p) => p.cachedImageUrl != null && p.cachedImageUrl !== '')
    .map((p) => ({ p, ts: new Date(p.igTimestamp).getTime() }))
    .filter((x) => !Number.isNaN(x.ts))
  if (withPhoto.length === 0) return []
  withPhoto.sort((a, b) => b.ts - a.ts)
  if (withPhoto[0]!.ts < now.getTime() - maxAgeDays * DAY_MS) return []
  return withPhoto.slice(0, 5).map((x) => x.p)
}
