import type { HomeInstagramPost, HomePost, HomeVideo } from './types'

/**
 * Instagram da home: os 5 posts com foto mais recentes por `igTimestamp` (a ordem dos slots
 * não conta). A idade não esconde a seção: cada foto mostra a data com o ano.
 */
export function selectInstagramPosts(posts: HomeInstagramPost[]): HomeInstagramPost[] {
  return posts
    .filter((p) => p.cachedImageUrl != null && p.cachedImageUrl !== '')
    .map((p) => ({ p, ts: new Date(p.igTimestamp).getTime() }))
    .filter((x) => !Number.isNaN(x.ts))
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 5)
    .map((x) => x.p)
}

/** Blog do mural: o destaque primeiro, sem repetição, até 4. */
export function selectHomePosts(latest: HomePost[], featured: HomePost | null): HomePost[] {
  const rest = latest.filter((p) => p.id !== featured?.id)
  return (featured ? [featured, ...rest] : rest).slice(0, 4)
}

/** Vídeos do mural: o fixado (ou o mais recente) em destaque e até 3 ao lado, sem repetir. */
export function selectHomeVideos(
  videos: HomeVideo[],
  pick: HomeVideo | null,
): { main: HomeVideo | null; side: HomeVideo[] } {
  const main = pick ?? videos[0] ?? null
  return { main, side: videos.filter((v) => v.id !== main?.id).slice(0, 3) }
}
