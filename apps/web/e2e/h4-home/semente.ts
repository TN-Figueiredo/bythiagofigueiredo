/** Semente da home (fases dados/vazio). Tudo com prefixo próprio, datas relativas e limpeza idempotente. */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { seedBlogPost } from '../fixtures/seed-helpers'

export const POST_PREFIX = 'e2e-h4-ordem-'
export const EMAIL_PREFIX = 'e2e-h4-'
const CH_SLUG = 'e2e-h4-canal'

export const cliente = (): SupabaseClient =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

export function ok<T>(r: { data: T; error: { message: string } | null }, onde: string): T {
  if (r.error) throw new Error(`${onde}: ${r.error.message}`)
  return r.data
}

export async function limpar(sb: SupabaseClient, siteId: string) {
  const posts = ok(await sb.from('blog_translations').select('post_id').like('slug', `${POST_PREFIX}%`), 'sobra de posts') ?? []
  const ids = [...new Set(posts.map((p) => p.post_id as string))]
  if (ids.length) {
    ok(await sb.from('blog_translations').delete().in('post_id', ids), 'apagar traduções')
    ok(await sb.from('blog_posts').delete().in('id', ids), 'apagar posts')
  }
  ok(await sb.from('newsletter_subscriptions').delete().like('email', `${EMAIL_PREFIX}%`), 'apagar inscrições')
  const canais = ok(await sb.from('youtube_channels').select('id').eq('site_id', siteId).like('slug', `${CH_SLUG}%`), 'sobra de canais') ?? []
  for (const c of canais) {
    ok(await sb.from('youtube_videos').delete().eq('channel_id', c.id), 'apagar vídeos')
    ok(await sb.from('youtube_channels').delete().eq('id', c.id), 'apagar canal')
  }
}

export async function donoId(sb: SupabaseClient): Promise<string> {
  const { data } = await sb.auth.admin.listUsers({ perPage: 1000 })
  const id = data?.users.find((u) => u.email === 'e2e-admin@test.local')?.id
  if (!id) throw new Error('e2e-admin@test.local não existe: o global-setup não rodou?')
  return id
}

/** `ordemDeInsercao` inverte quem entra primeiro: a tela não pode depender da ordem de gravação. */
export async function semearPar(
  sb: SupabaseClient,
  siteId: string,
  dono: string,
  locale: 'pt-BR' | 'en',
  ordemDeInsercao: Array<'novo' | 'antigo'>,
) {
  // os dois mais novos que o post do dev.sql (now() - 1 dia), senão banco recém-semeado não roda
  const idade = { novo: 60_000, antigo: 3600_000 }
  const slug = (q: string) => `${POST_PREFIX}${q}-${locale.toLowerCase()}`
  for (const q of ordemDeInsercao) {
    await seedBlogPost(sb, siteId, dono, { locale, title: `Post ${q} ${locale}`, slug: slug(q) }, {
      status: 'published',
      published_at: new Date(Date.now() - idade[q]).toISOString(),
    })
  }
  const gravadas = ok(await sb.from('blog_translations').select('slug').like('slug', `${POST_PREFIX}%`).eq('locale', locale), 'conferir par')
  if (gravadas?.length !== 2) throw new Error(`semente de ${locale}: esperava 2 traduções, há ${gravadas?.length ?? 0}`)
  return { novo: slug('novo'), antigo: slug('antigo') }
}

/**
 * Canal de vitrine próprio (PT) com 4 vídeos: o mais novo vai ao destaque, os 3 seguintes à faixa.
 * Se o banco local já tem canal de vitrine do idioma, FALHA com a causa (não mexe no dos outros).
 */
export async function semearCanalPt(sb: SupabaseClient, siteId: string) {
  const vitrine = ok(await sb.from('youtube_channels').select('slug').eq('site_id', siteId).eq('locale', 'pt').eq('showcase', true), 'vitrine')
  if (vitrine?.length) throw new Error(`já há canal de vitrine PT no banco local (${vitrine[0]!.slug}): semente não sobrepõe`)
  const canal = ok(
    await sb.from('youtube_channels').insert({
      site_id: siteId, channel_id: 'UCe2eH4canal', locale: 'pt', handle: '@e2e-h4', name: 'Canal E2E H4',
      uploads_playlist_id: 'UUe2eH4canal', slug: CH_SLUG, showcase: true,
    }).select('id').single(),
    'canal',
  )!
  const videos = [1, 2, 3, 4].map((n) => ({
    site_id: siteId, channel_id: canal.id, youtube_video_id: `e2eh4vid00${n}`, title: `Vídeo E2E ${n}`,
    duration: '10:00', duration_seconds: 600, privacy_status: 'public', is_hidden: false,
    published_at: new Date(Date.now() - n * 24 * 3600_000).toISOString(),
  }))
  ok(await sb.from('youtube_videos').insert(videos), 'vídeos')
  return videos.map((v) => v.youtube_video_id)
}
