import type { getSupabaseServiceClient } from '@/lib/supabase/service'
import type { PublishOutcome } from './workflows'

// "Publicar agora": a ação reserva o post (status 'publishing'), espera a publicação e traduz o resultado.

/** Mensagem de erro da publicação, ou null quando o post terminou `completed`. */
export function publishFailure(outcome: PublishOutcome | null): string | null {
  if (outcome?.status === 'completed') return null
  const prefix = outcome?.status === 'partial_failure' ? 'Publicado só em parte' : 'Falha ao publicar'
  return `${prefix}: ${outcome?.error ?? 'sem detalhe'}. Confira na rede antes de tentar de novo: parte pode ter saído`
}

/** Marca como `failed` o post que a ação reservou e não conseguiu entregar ao workflow. */
export async function failClaimedPost(
  supabase: ReturnType<typeof getSupabaseServiceClient>,
  postId: string,
  siteId: string,
): Promise<void> {
  await supabase
    .from('social_posts')
    .update({ status: 'failed', updated_at: new Date().toISOString() })
    .eq('id', postId)
    .eq('site_id', siteId)
    .eq('status', 'publishing')
}
