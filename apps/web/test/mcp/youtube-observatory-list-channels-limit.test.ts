import { describe, it, expect } from 'vitest'
import { cabeCanais } from '../../src/lib/pipeline/mcp/services/youtube-observatory'

const lista = (n: number) => ({ count: n, medidas_indisponiveis: 0, channels: Array.from({ length: n }, (_, i) => ({ id: `c${i}`, nome: 'x'.repeat(50) })) }) as never

describe('list_channels respeita limit', () => {
  it('limit=1 devolve 1 canal, mantém count do total e aponta a próxima página', () => {
    const r = cabeCanais(lista(10), 0, undefined, 1)
    const o = JSON.parse(r.texto)
    expect(r.cortada).toBe(true)
    expect(o.channels).toHaveLength(1)
    expect(o.count).toBe(10)
    expect(o.proximo_offset).toBe(1)
    expect(o.canais_omitidos).toBe(9)
  })
  it('limit=50 (default de produção), cabendo, devolve tudo', () => {
    const r = cabeCanais(lista(10), 0, undefined, 50)
    expect(r.cortada).toBe(false)
    expect(JSON.parse(r.texto).channels).toHaveLength(10)
  })
})
