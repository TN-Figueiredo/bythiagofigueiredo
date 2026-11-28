// @vitest-environment node
/**
 * H4 T1: `scripts/home-publica/db-push-h4.sh` por lista simulada (`H4_LISTA_TESTE`): nunca roda link nem push.
 * `H4_WT` aponta para esta worktree; `H4_ENV_FILE` inexistente impede qualquer chamada de rede da conferência.
 */
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'

const RAIZ = resolve(__dirname, '../../..')
const SCRIPT = resolve(RAIZ, 'scripts/home-publica/db-push-h4.sh')
const NOSSA = readdirSync(resolve(RAIZ, 'supabase/migrations')).find((f) => f.endsWith('_newsletter_types_is_internal.sql'))!
const TS = NOSSA.split('_')[0]
const DIR = mkdtempSync(join(tmpdir(), 'h4-lista-'))

function roda(lista: string[], args: string[] = ['newsletter_types_is_internal']) {
  const arq = join(DIR, `lista-${Math.random().toString(36).slice(2)}.txt`)
  writeFileSync(arq, ['   Local          | Remote         | Time (UTC)', '  ---------------|----------------|-----------', ...lista].join('\n'))
  const r = spawnSync('bash', [SCRIPT, ...args], {
    env: { ...process.env, H4_WT: RAIZ, H4_LISTA_TESTE: arq, H4_ENV_FILE: join(DIR, 'nao-existe.env') },
    encoding: 'utf8',
  })
  return { code: r.status, out: `${r.stdout}${r.stderr}` }
}
const linha = (l: string, r: string) => `   ${l.padEnd(14)} | ${r.padEnd(14)} | 2026-11-28`

describe('db-push-h4.sh (lista simulada)', () => {
  it('só a nossa pendente: "vai aplicar" e sai sem push', () => {
    const r = roda([linha('20261127000001', '20261127000001'), linha(TS, '')])
    expect(r.out).toContain(`vai aplicar: ${NOSSA}`)
    expect(r.code).toBe(0)
  })
  it('pendente além da nossa: ERRO', () => {
    const r = roda([linha('20261127000001', ''), linha(TS, '')])
    expect(r.code).toBe(1)
    expect(r.out).toContain('NÃO digite YES')
  })
  it('prod com migration que a worktree não tem: ERRO', () => {
    const r = roda([linha('', '20261127000002'), linha(TS, '')])
    expect(r.code).toBe(1)
    expect(r.out).toContain('prod tem migration que esta worktree não tem')
  })
  it('prod com versão mais nova que a nossa: ERRO', () => {
    const r = roda([linha('', '20261129000001'), linha(TS, '')])
    expect(r.code).toBe(1)
  })
  it('já aplicada em prod: mostra a conferência e sai 0', () => {
    const r = roda([linha(TS, TS)])
    expect(r.code).toBe(0)
    expect(r.out).toContain('Prod já tem a versão')
  })
  it('sem argumento: uso, código 2', () => {
    expect(roda([], []).code).toBe(2)
  })
})
