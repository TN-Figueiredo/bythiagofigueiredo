import { pipelineLog } from '@/lib/pipeline/logger'

// Uma linha por chamada da rota /api/mcp (acessoir-19, K-2 do plano A4): ferramenta, ms, instância fria e cliente. Procurar por `mcp-chamada`.
// Sem argumentos da chamada, sem corpo, sem credencial, sem pessoa: só o nome da ferramenta (ou do método), o tempo e o produto do User-Agent.

let jaChamou = false
/** Só para teste: volta a instância ao estado "fria". */
export function _reiniciarFrio(): void { jaChamou = false }

/** O nome da ferramenta (`tools/call`) ou o método JSON-RPC; qualquer outra coisa vira `desconhecido`. Nunca lança. */
export async function ferramentaDe(req: Request): Promise<string> {
  try {
    if (req.method !== 'POST') return req.method.toLowerCase()
    if (Number(req.headers.get('content-length') ?? '0') > 65_536) return 'grande'
    const corpo: unknown = JSON.parse(await req.clone().text())
    const um = Array.isArray(corpo) ? corpo[0] : corpo
    const o = (typeof um === 'object' && um !== null ? um : {}) as { method?: unknown; params?: { name?: unknown } }
    const nome = o.method === 'tools/call' ? o.params?.name : o.method
    return typeof nome === 'string' && /^[A-Za-z0-9_./:-]{1,64}$/.test(nome) ? nome : 'desconhecido'
  } catch {
    return 'desconhecido'
  }
}

/** O produto do User-Agent (1º item, sem versão); fora do padrão = `desconhecido`. */
export function clienteDe(req: Request): string {
  const m = /^([A-Za-z][A-Za-z0-9._-]{0,39})/.exec(req.headers.get('user-agent') ?? '')
  return m?.[1] ?? 'desconhecido'
}

/**
 * Mede a chamada e grava a linha, também quando o `corre` lança.
 * Com corpo (SSE), a linha sai quando o corpo termina ou é cancelado: o `ms` vai até o fim, não até o cabeçalho
 * (`ms_cabecalho` guarda o tempo até a Response). `status` é o HTTP; corpo que falha no meio grava 500 e `desfecho: erro_corpo`.
 * Não se parseia o SSE: erro de ferramenta dentro do fluxo sem falha de corpo não aparece aqui.
 */
export async function medirChamada(req: Request, corre: () => Promise<Response>): Promise<Response> {
  const t0 = performance.now()
  const frio = !jaChamou
  jaChamou = true
  const ferramenta = await ferramentaDe(req)
  const cliente = clienteDe(req)
  const desdeInicio = frio ? { desde_inicio_ms: Math.round(t0) } : {}
  let status = 500
  let gravarNoFim = true
  const grava = (extra: Record<string, unknown>) =>
    pipelineLog('info', 'mcp/chamada', 'mcp-chamada', { evento: 'mcp-chamada', ferramenta, ms: Math.round(performance.now() - t0), frio, cliente, status, ...desdeInicio, ...extra })
  try {
    const r = await corre()
    status = r.status
    if (!r.body) return r
    gravarNoFim = false
    const msCabecalho = Math.round(performance.now() - t0)
    let gravado = false
    const fim = (desfecho: 'ok' | 'cortado' | 'erro_corpo') => {
      if (gravado) return
      gravado = true
      if (desfecho === 'erro_corpo') status = 500
      grava({ ms_cabecalho: msCabecalho, desfecho })
    }
    const leitor = r.body.getReader()
    const corpo = new ReadableStream<Uint8Array>({
      async pull(c) {
        try {
          const { done, value } = await leitor.read()
          if (done) { c.close(); fim('ok') } else c.enqueue(value)
        } catch (e) { fim('erro_corpo'); c.error(e) }
      },
      cancel(motivo) { fim('cortado'); return leitor.cancel(motivo) },
    })
    return new Response(corpo, { status: r.status, statusText: r.statusText, headers: r.headers })
  } finally {
    if (gravarNoFim) grava({})
  }
}
