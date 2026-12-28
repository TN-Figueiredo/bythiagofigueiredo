import type { HomeInstagramPost, HomePost, HomeVideo } from './types'

/** "Mais do blog": os posts recentes sem o destaque, até 6. */
export function selectBlogPosts(latest: HomePost[], featured: HomePost | null): HomePost[] {
  return latest.filter((p) => p.id !== featured?.id).slice(0, 6)
}

/** Faixa do YouTube: sem o vídeo já usado no destaque, até 3 (o leitor devolve até 4). */
export function selectYouTubeVideos(videos: HomeVideo[], pick: HomeVideo | null): HomeVideo[] {
  return videos.filter((v) => v.id !== pick?.id).slice(0, 3)
}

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
