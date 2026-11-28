import type { HomeInstagramPost, HomePost, HomeVideo } from './types'

/** "Mais do blog": os posts recentes sem o destaque, até 6. */
export function selectBlogPosts(latest: HomePost[], featured: HomePost | null): HomePost[] {
  return latest.filter((p) => p.id !== featured?.id).slice(0, 6)
}

/** Faixa do YouTube: sem o vídeo já usado no destaque, até 3 (o leitor devolve até 4). */
export function selectYouTubeVideos(videos: HomeVideo[], pick: HomeVideo | null): HomeVideo[] {
  return videos.filter((v) => v.id !== pick?.id).slice(0, 3)
}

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
