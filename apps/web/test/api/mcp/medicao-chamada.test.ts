// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ log: vi.fn() }))
vi.mock('@/lib/pipeline/logger', () => ({ pipelineLog: h.log }))

import { medirChamada, _reiniciarFrio } from '@/lib/pipeline/mcp/medicao-chamada'

const chamada = (ua = 'claude-ai/1.2 (Macintosh; Thiago)') =>
  new Request('http://localhost/api/mcp', {
    method: 'POST',
    headers: { 'user-agent': ua, 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'observatorio_leitura', arguments: { segredo: 'NAO-LOGAR' } } }),
  })
const linhas = () => h.log.mock.calls.map((c) => c[3] as Record<string, unknown>)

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
})
