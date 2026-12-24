/* Idioma dos posts do blog. Sem 'use server': o editor (cliente) também importa. */
import type { getSupabaseServiceClient } from '@/lib/supabase/service'

export function toDbLocale(locale: 'pt' | 'en'): 'pt-BR' | 'en'
export function toDbLocale(locale: string): string
export function toDbLocale(locale: string): string {
  const l = locale.toLowerCase()
  if (l === 'pt' || l === 'pt-br') return 'pt-BR'
  return l === 'en' ? 'en' : locale
}

/** Status em que um idioma novo iria ao ar (os leitores filtram só pelo status do post). */
export function isLivePost(status: string): boolean {
  return status === 'published' || status === 'scheduled' || status === 'queued'
}

export const LOCALE_ERROR_MESSAGES = {
  post_live: 'O idioma novo iria ao ar: este post está no ar ou agendado. Volte o post para rascunho para criar o idioma.',
  slug_taken: 'Já existe um post com este slug neste idioma. Mude o slug e salve de novo.',
} as const

export type LocaleErrorCode = keyof typeof LOCALE_ERROR_MESSAGES

export function isLocaleError(code: string | undefined): code is LocaleErrorCode {
  return code === 'post_live' || code === 'slug_taken'
}

export type EnsureTranslationResult =
  | { ok: true; created: boolean }
  | { ok: false; error: LocaleErrorCode }
  | { ok: false; error: 'db_error'; message: string }

/** Cria a linha do idioma se ainda não existe, só em post que não está no ar nem agendado. */
export async function ensureTranslation(
  db: ReturnType<typeof getSupabaseServiceClient>,
  postId: string,
  locale: string,
  row: { title: string; slug: string; content_mdx: string },
): Promise<EnsureTranslationResult> {
  const find = () => db.from('blog_translations').select('id').eq('post_id', postId).eq('locale', locale).maybeSingle()
  const readStatus = () => db.from('blog_posts').select('status').eq('id', postId).maybeSingle()
  const dbError = (message: string) => ({ ok: false as const, error: 'db_error' as const, message })

  const existing = await find()
  if (existing.error) return dbError(existing.error.message)
  if (existing.data) return { ok: true, created: false }

  const before = await readStatus()
  if (before.error || !before.data) return dbError(before.error?.message ?? 'post_not_found')
  if (isLivePost(before.data.status as string)) return { ok: false, error: 'post_live' }

  const inserted = await db
    .from('blog_translations')
    .insert({ post_id: postId, locale, ...row })
    .select('id')
    .single()
  if (inserted.error) {
    if (inserted.error.code !== '23505') return dbError(inserted.error.message)
    // Outro salvamento criou a mesma linha, ou o slug é de outro post.
    const again = await find()
    if (again.error) return dbError(again.error.message)
    return again.data ? { ok: true, created: false } : { ok: false, error: 'slug_taken' }
  }

  // O post pode ter ido ao ar entre a leitura e o insert: desfaz só a linha criada aqui.
  const after = await readStatus()
  if (!after.error && after.data && !isLivePost(after.data.status as string)) return { ok: true, created: true }
  const undone = await db.from('blog_translations').delete().eq('id', (inserted.data as { id: string }).id)
  if (undone.error) return dbError(undone.error.message)
  if (after.error || !after.data) return dbError(after.error?.message ?? 'post_not_found')
  return { ok: false, error: 'post_live' }
}
