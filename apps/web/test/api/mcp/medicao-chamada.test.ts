// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ log: vi.fn() }))
vi.mock('@/lib/pipeline/logger', () => ({ pipelineLog: h.log }))

import { medirChamada as medir, _reiniciarFrio } from '@/lib/pipeline/mcp/medicao-chamada'
import { ACOES } from '@/lib/youtube/observatorio/acesso-ia/acoes'

const chamada = (ua = 'claude-ai/1.2 (Macintosh; Thiago)') =>
  new Request('http://localhost/api/mcp', {
    method: 'POST',
    headers: { 'user-agent': ua, 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'observatorio_leitura', arguments: { segredo: 'NAO-LOGAR' } } }),
  })
const linhas = () => h.log.mock.calls.map((c) => c[3] as Record<string, unknown>)

// Corpo de texto simples: consome até o fim para a linha sair.
const medirChamada = async (...a: Parameters<typeof medir>) => { const r = await medir(...a); await r.text(); return r }

beforeEach(() => { h.log.mockReset(); _reiniciarFrio() })

describe('mcp-chamada: uma linha por chamada', () => {
  it('grava ferramenta, ms, frio e cliente; a 2ª chamada não é fria', async () => {
    await medirChamada(chamada(), async () => new Response('ok', { status: 200 }))
    await medirChamada(chamada(), async () => new Response('ok', { status: 200 }))
    const [a, b] = linhas()
    expect(h.log).toHaveBeenCalledTimes(2)
    expect(a).toMatchObject({ evento: 'mcp-chamada', ferramenta: 'observatorio_leitura', cliente: 'claude-ai', frio: true, status: 200 })
    expect(typeof a.ms).toBe('number')
    expect(b.frio).toBe(false)
  })

  it('sem argumentos, sem corpo e sem o resto do User-Agent', async () => {
    await medirChamada(chamada(), async () => new Response('ok'))
    const texto = JSON.stringify(h.log.mock.calls)
    expect(texto).not.toContain('NAO-LOGAR')
    expect(texto).not.toContain('Thiago')
  })

  it('grava a linha mesmo quando a rota lança', async () => {
    await expect(medirChamada(chamada(), async () => { throw new Error('x') })).rejects.toThrow('x')
    expect(linhas()[0]).toMatchObject({ evento: 'mcp-chamada', status: 500 })
  })

  it('corpo ilegível e sem User-Agent: desconhecido', async () => {
    await medirChamada(new Request('http://localhost/api/mcp', { method: 'POST', body: 'lixo' }), async () => new Response('ok'))
    expect(linhas()[0]).toMatchObject({ ferramenta: 'desconhecido', cliente: 'desconhecido' })
  })

  const sse = (ms: number) => new Response(
    new ReadableStream({ start(c) { setTimeout(() => { c.enqueue(new TextEncoder().encode('data: x\n\n')); c.close() }, ms) } }),
    { headers: { 'content-type': 'text/event-stream' } },
  )

  it('SSE: a linha sai no fim do corpo, com ms até o fim', async () => {
    const r = await medir(chamada(), async () => sse(120))
    expect(h.log).not.toHaveBeenCalled()
    await r.text()
    expect(h.log).toHaveBeenCalledTimes(1)
    expect(linhas()[0].ms as number).toBeGreaterThanOrEqual(100)
    expect(linhas()[0]).toMatchObject({ desfecho: 'ok', status: 200 })
  })

  it('SSE: status, cabeçalho e texto passam iguais', async () => {
    const r = await medir(chamada(), async () => sse(5))
    expect(r.status).toBe(200)
    expect(r.headers.get('content-type')).toBe('text/event-stream')
    expect(await r.text()).toBe('data: x\n\n')
  })

  it('SSE cancelado: uma linha só, cortado', async () => {
    const r = await medir(chamada(), async () => sse(500))
    await r.body!.cancel()
    expect(h.log).toHaveBeenCalledTimes(1)
    expect(linhas()[0]).toMatchObject({ desfecho: 'cortado' })
  })

  it('SSE que falha no meio: status 500 e erro_corpo', async () => {
    const r = await medir(chamada(), async () => new Response(new ReadableStream({ start(c) { c.error(new Error('x')) } })))
    await expect(r.text()).rejects.toThrow()
    expect(linhas()[0]).toMatchObject({ desfecho: 'erro_corpo', status: 500 })
  })

  it('frio traz desde_inicio_ms; a 2ª não', async () => {
    await medirChamada(chamada(), async () => new Response('ok'))
    await medirChamada(chamada(), async () => new Response('ok'))
    expect(typeof linhas()[0].desde_inicio_ms).toBe('number')
    expect(linhas()[1]).not.toHaveProperty('desde_inicio_ms')
  })

  it('corpo grande demais nem é lido: ferramenta grande', async () => {
    const req = new Request('http://localhost/api/mcp', { method: 'POST', headers: { 'content-length': '100000' }, body: 'lixo' })
    await medirChamada(req, async () => new Response('ok'))
    expect(linhas()[0]).toMatchObject({ ferramenta: 'grande' })
  })
})

describe('mcp-chamada: a ação do Observatório', () => {
  const pedido = (args: unknown, name = 'observatorio_leitura') =>
    new Request('http://localhost/api/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })
  const linhaDe = async (req: Request) => { h.log.mockReset(); await medirChamada(req, async () => new Response('ok')); return linhas()[0] }

  it('grava o nome de cada ação da lista fechada, sem os argumentos', async () => {
    for (const acao of ACOES) {
      const l = await linhaDe(pedido({ acao, canal_id: 'NAO-LOGAR' }))
      expect(l, acao).toMatchObject({ ferramenta: 'observatorio_leitura', acao })
      expect(JSON.stringify(h.log.mock.calls)).not.toContain('NAO-LOGAR')
    }
  })
  it('ação fora da lista, ou que não é texto, vira desconhecida e o valor não sai no log', async () => {
    for (const acao of ['NAO-LOGAR', 'comparar NAO-LOGAR', { x: 'NAO-LOGAR' }, ['comparar'], 7]) {
      const l = await linhaDe(pedido({ acao }))
      expect(l.acao, JSON.stringify(acao)).toBe('desconhecida')
      expect(JSON.stringify(h.log.mock.calls)).not.toContain('NAO-LOGAR')
    }
  })
  it('sem ação, sem argumentos ou de outra ferramenta: a linha não tem o campo', async () => {
    for (const req of [pedido({}), pedido(undefined), pedido(null), pedido({ acao: 'comparar' }, 'outra_ferramenta')]) {
      expect(await linhaDe(req)).not.toHaveProperty('acao')
    }
  })
  it('lote JSON-RPC: a linha diz quantos itens eram (só o 1º é descrito); pedido sozinho não tem o campo', async () => {
    const um = (acao: string) => ({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'observatorio_leitura', arguments: { acao } } })
    const lote = (itens: unknown[]) => new Request('http://localhost/api/mcp', { method: 'POST', body: JSON.stringify(itens) })
    expect(await linhaDe(lote([um(ACOES[0]), um(ACOES[1]), um(ACOES[1])]))).toMatchObject({ acao: ACOES[0], lote: 3 })
    expect(await linhaDe(pedido({ acao: ACOES[0] }))).not.toHaveProperty('lote')
    expect(await linhaDe(lote([um(ACOES[0])]))).not.toHaveProperty('lote')
  })
})
