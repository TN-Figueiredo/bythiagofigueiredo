import type { HomePost, HomeVideo } from './types'

/** "Mais do blog": os posts recentes sem o destaque, até 6. */
export function selectBlogPosts(latest: HomePost[], featured: HomePost | null): HomePost[] {
  return latest.filter((p) => p.id !== featured?.id).slice(0, 6)
}

/** Faixa do YouTube: sem o vídeo já usado no destaque, até 3 (o leitor devolve até 4). */
export function selectYouTubeVideos(videos: HomeVideo[], pick: HomeVideo | null): HomeVideo[] {
  return videos.filter((v) => v.id !== pick?.id).slice(0, 3)
}
