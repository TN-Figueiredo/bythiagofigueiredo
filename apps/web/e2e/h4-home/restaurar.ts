/** Diário do que a fase "vazio" escondeu e a devolução dele (usada também no global-setup). */
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ok } from './semente'

export const DIARIO = resolve(__dirname, '../.auth/h4-vazio-restaurar.json')
export const ALVOS = [
  { tabela: 'blog_posts', coluna: 'status', ligado: 'published', desligado: 'draft' },
  { tabela: 'newsletter_types', coluna: 'active', ligado: true, desligado: false },
  { tabela: 'youtube_videos', coluna: 'is_hidden', ligado: false, desligado: true },
] as const

export async function restaurar(sb: SupabaseClient) {
  if (!existsSync(DIARIO)) return
  const feito = JSON.parse(readFileSync(DIARIO, 'utf-8')) as Record<string, string[]>
  for (const a of ALVOS) {
    const ids = feito[a.tabela] ?? []
    if (ids.length) ok(await sb.from(a.tabela).update({ [a.coluna]: a.ligado }).in('id', ids), `restaurar ${a.tabela}`)
  }
  rmSync(DIARIO)
}
