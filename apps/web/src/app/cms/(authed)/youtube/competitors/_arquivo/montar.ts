import 'server-only'
import * as Sentry from '@sentry/nextjs'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import type { Observatory } from '@/lib/youtube/observatorio'
import { lerPagina } from '@/lib/youtube/observatorio/arquivo-mensal/pagina'
import { montarPagina, modeloDesligado, modeloNaoLido, type ModeloPagina, type RespostaDoBanco } from '@/lib/youtube/observatorio/arquivo-mensal/estado-do-mes'
import { sinalDoVerificador } from '@/lib/youtube/observatorio/arquivo-mensal/pendencias'
import { montarBloco, type LeituraBloco } from '@/lib/youtube/observatorio/arquivo-mensal/canais-removidos'
import { lerPendenciasDosCanais } from './pendencias-dos-canais'
import { listaDosRemovidos } from './leituras'
import { meuEmailDoSite } from '../_canais/meu-email'
import { lerCapacidades, SAIDA_DE_MES_EXISTE } from '@/lib/youtube/observatorio/arquivo-mensal/capacidades'
import { openObservatoryPage } from '../_chrome/page-data'
import { permissoesDoSite } from '../_chrome/permissoes'
import type { ForjaView } from '../_chrome/forja-view-model'
import { encaixarSaida } from '../_arquivo-saida/encaixar'

export type ArquivoMontado =
  | { acesso: 'so_le' }
  | { acesso: 'edita' | 'administra'; obs: Observatory; forja: ForjaView | null; meuCanalLembrado: string | null; modelo: ModeloPagina; bloco: LeituraBloco }

/** D-M5-14: as peças de saída (M6) entram nos slots da M5, depois de `montarPagina`. Qualquer falha devolve o modelo da M5, sem `acoes`: a página nunca cai por causa delas.
 *  Sem a migration da M6 (`SAIDA_DE_MES_EXISTE` false) o encaixe nem roda: nenhuma chamada ao banco da M6, a página é a da M5 (Yannis I-2). A pessoa vem de `openObservatoryPage` (uma checagem de sessão só). */
async function encaixar(modelo: ModeloPagina, sb: ReturnType<typeof getSupabaseServiceClient>, siteId: string, userId: string | undefined, ehAdmin: boolean, remontar: (banco: RespostaDoBanco) => ModeloPagina): Promise<ModeloPagina> {
  if (!SAIDA_DE_MES_EXISTE) return modelo
  // L103: sem a resposta do banco a página não diz que dá para apagar
  const semBanco = (): ModeloPagina => remontar(() => null)
  if (!userId) return semBanco()
  try {
    return await encaixarSaida(modelo, { sb, site: siteId, por: userId, ehAdmin, remontar })
  } catch (e) {
    Sentry.captureException(e)
    return semBanco()
  }
}

/** O servidor da página Arquivo. A guarda de acesso vem primeiro (openObservatoryPage); depois a de edição; só então o cliente de serviço. */
export async function montarArquivo(): Promise<ArquivoMontado> {
  const pagina = await openObservatoryPage(permissoesDoSite)
  const perm = pagina.extra
  if (!perm.podeEditar) return { acesso: 'so_le' }
  const base = { acesso: perm.canUnlock ? 'administra' : 'edita', obs: pagina.obs, forja: null, meuCanalLembrado: pagina.meuCanalLembrado } as const
  if (process.env.OBS_ARQUIVO !== 'on') return { ...base, modelo: modeloDesligado(), bloco: { ok: false } }
  const sb = getSupabaseServiceClient()
  const [lida, removidos, pend, email] = await Promise.all([lerPagina(sb, pagina.siteId), listaDosRemovidos(pagina.siteId), lerPendenciasDosCanais(pagina.siteId), perm.canUnlock ? meuEmailDoSite() : null])
  const cap = lerCapacidades()
  if (!lida.ok) {
    // o bloco lido à parte continua à vista; sem a página não há "casa" nem relógio do banco: o relógio do conjunto serve só para a idade
    const modelo = modeloNaoLido(lida.porque)
    return { ...base, modelo, bloco: removidos.ok ? { ok: true, bloco: montarBloco(removidos.lista, { agora: pagina.now, casa: modelo.casa, cap, administra: perm.canUnlock, pend }) } : { ok: false } }
  }
  // o grupo "Dado de teste" é de quem administra (D-M5-6): para quem só edita o modelo nem o leva
  const montar = (banco?: RespostaDoBanco): ModeloPagina => {
    const completo = montarPagina(lida.pagina, { arquivoLigado: true, quem: { administra: perm.canUnlock, email }, banco })
    return perm.canUnlock ? completo : { ...completo, teste: null }
  }
  const modelo = await encaixar(montar(), sb, pagina.siteId, pagina.userId, perm.canUnlock, montar)
  const bloco: LeituraBloco = removidos.ok ? { ok: true, bloco: montarBloco(removidos.lista, { agora: Date.parse(lida.pagina.lido_em), casa: modelo.casa, cap, administra: perm.canUnlock, pend, verificadorEm: sinalDoVerificador(lida.pagina.casa) }) } : { ok: false }
  return { ...base, modelo, bloco }
}
