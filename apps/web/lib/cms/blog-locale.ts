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
    .select('id, updated_at')
    .single()
  if (inserted.error) {
    if (inserted.error.code !== '23505') return dbError(inserted.error.message)
    // Outro salvamento criou a mesma linha, ou o slug é de outro post.
    const again = await find()
    if (again.error) return dbError(again.error.message)
    return again.data ? { ok: true, created: false } : { ok: false, error: 'slug_taken' }
  }

  // O post pode ter ido ao ar entre a leitura e o insert: desfaz só a linha criada aqui,
  // e só se ninguém gravou nela depois (o gatilho muda updated_at).
  const after = await readStatus()
  if (!after.error && after.data && !isLivePost(after.data.status as string)) return { ok: true, created: true }
  const nova = inserted.data as { id: string; updated_at: string }
  const undone = await db.from('blog_translations').delete().eq('id', nova.id).eq('updated_at', nova.updated_at)
  if (undone.error) return dbError(undone.error.message)
  if (after.error || !after.data) return dbError(after.error?.message ?? 'post_not_found')
  return { ok: false, error: 'post_live' }
}

type Traducao = { post_id: string; locale: string; title: string | null; content_html: string | null; content_mdx: string | null }

const semTexto = (v: string | null) => !(v ?? '').replace(/<p>(\s|&nbsp;|<br[^>]*>)*<\/p>/g, '').trim()

/**
 * Post com dois ou mais idiomas só vai ao ar se todos tiverem título e corpo.
 * Devolve uma mensagem por post com problema (vazio: pode publicar).
 */
export async function findIncompleteLanguages(
  db: ReturnType<typeof getSupabaseServiceClient>,
  postIds: string[],
): Promise<{ ok: true; problems: Map<string, string>; titles: Map<string, string> } | { ok: false; error: string }> {
  const { data, error } = await db
    .from('blog_translations')
    .select('post_id, locale, title, content_html, content_mdx')
    .in('post_id', postIds)
  if (error) return { ok: false, error: error.message }
  const rows = (data ?? []) as Traducao[]
  const problems = new Map<string, string>()
  const titles = new Map<string, string>()
  for (const id of postIds) {
    const txs = rows.filter((r) => r.post_id === id)
    if (txs.length < 2) continue
    const faltas = txs.flatMap((t) => {
      const falta = [
        !(t.title ?? '').trim() && 'título',
        semTexto(t.content_html) && semTexto(t.content_mdx) && 'corpo',
      ].filter(Boolean)
      return falta.length ? [`${t.locale.split('-')[0]!.toUpperCase()} está sem ${falta.join(' e ')}`] : []
    })
    if (!faltas.length) continue
    problems.set(id, `Não dá para publicar: ${faltas.join('; ')}. Complete o idioma ou remova-o.`)
    const comTitulo = txs.filter((t) => (t.title ?? '').trim())
    titles.set(id, (comTitulo.find((t) => t.locale === 'pt-BR') ?? comTitulo[0])?.title?.trim() ?? 'sem título')
  }
  return { ok: true, problems, titles }
}
