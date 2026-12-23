import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { CausaNaoLida, Parte } from '../medidas/ler'
import { spDateStart } from '../time'

// acessoir-35: quando as medidas de um canal não vêm, o `missing_since` dos vídeos dele se perde junto. Esta leitura busca só os
// removidos desses canais (id e data). Nunca lança: o que não foi lido vira `{ lido: false, causa }`. Sempre com o filtro de site.
const PAGINA = 1000
const MAX_PAGINAS = 10

export async function lerSaidosDosVideos(sb: SupabaseClient, o: { siteId: string; canais: string[] }): Promise<Parte<Map<string, number>>> {
  const out = new Map<string, number>()
  const naoLido = (causa: CausaNaoLida): Parte<Map<string, number>> => ({ lido: false, causa })
  try {
    for (let p = 0; p < MAX_PAGINAS; p++) {
      const r = await sb.from('competitor_videos').select('id, missing_since, competitor_channels!inner(site_id)')
        .eq('competitor_channels.site_id', o.siteId).in('competitor_channel_id', o.canais).not('missing_since', 'is', null)
        .order('id').range(p * PAGINA, p * PAGINA + PAGINA - 1)
      if (r.error !== null && r.error !== undefined) return naoLido('erro_do_banco')
      if (!Array.isArray(r.data)) return naoLido('erro_do_banco')
      for (const x of r.data as Array<{ id?: unknown; missing_since?: unknown }>) {
        const ms = typeof x.missing_since === 'string' ? spDateStart(x.missing_since) : Number.NaN
        if (typeof x.id === 'string' && !Number.isNaN(ms)) out.set(x.id, ms)
      }
      if (r.data.length < PAGINA) return { lido: true, dados: out }
    }
    return naoLido('cortado')
  } catch {
    return naoLido('erro_do_banco')
  }
}
