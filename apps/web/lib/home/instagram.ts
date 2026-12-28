import { getInstagramFeedDataCached } from '@/lib/instagram/queries'
import { extractUsername } from '@/lib/instagram/handle'
import type { ResolvedSlot } from '@/lib/instagram/types'
import type { HomeInstagramPost } from './types'

export function toHomeInstagramPosts(slots: ResolvedSlot[]): HomeInstagramPost[] {
  return slots.map((slot) => ({
    id: slot.post.id,
    cachedImageUrl: slot.post.cachedImageUrl,
    caption: slot.post.caption,
    permalink: slot.post.permalink,
    likeCount: slot.post.likeCount,
    igTimestamp: slot.post.igTimestamp,
    pinned: slot.pinned,
  }))
}

export function profileUrlFromHandle(handle: string): string | null {
  const username = extractUsername(handle)
  if (!username) return null
  return 'https://instagram.com/' + encodeURIComponent(username)
}

/** `@usuario` para a nota da seção; null quando a URL não é a de um perfil. */
export function instagramHandle(profileUrl: string | null): string | null {
  if (!profileUrl) return null
  try {
    const url = new URL(profileUrl)
    if (url.hostname !== 'instagram.com' && url.hostname !== 'www.instagram.com') return null
    const username = decodeURIComponent(url.pathname.split('/')[1] ?? '')
    return /^[A-Za-z0-9._]+$/.test(username) ? '@' + username : null
  } catch {
    return null
  }
}

/** 50 = teto de posts que o leitor lê: a home escolhe os mais recentes com foto entre todos. */
export async function getHomeInstagram(
  siteId: string,
  locale: string,
): Promise<{ posts: HomeInstagramPost[]; profileUrl: string | null }> {
  const { account, slots } = await getInstagramFeedDataCached(siteId, locale, 50)
  return {
    posts: toHomeInstagramPosts(slots),
    profileUrl: account ? profileUrlFromHandle(account.handle) : null,
  }
}
