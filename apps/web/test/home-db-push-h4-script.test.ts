// @vitest-environment node
/**
 * H4 T1: `scripts/home-publica/db-push-h4.sh` hermético: lista de prod, refs de staging, resposta da
 * conferência e diff de tipos entram por variável de ambiente. Sem rede, sem `git fetch`, sem link, sem push.
 */
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'

const RAIZ = resolve(__dirname, '../../..')
const SCRIPT = resolve(RAIZ, 'scripts/home-publica/db-push-h4.sh')
const LOCAIS = readdirSync(resolve(RAIZ, 'supabase/migrations')).filter((f) => f.endsWith('.sql'))
const NOSSA = LOCAIS.find((f) => f.endsWith('_newsletter_types_is_internal.sql'))!
const TS = NOSSA.split('_')[0]
const DIR = mkdtempSync(join(tmpdir(), 'h4-lista-'))
const ENV_OK = join(DIR, 'ok.env')
writeFileSync(ENV_OK, 'NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:1\nNEXT_PUBLIC_SUPABASE_ANON_KEY=chave-falsa\n')
// staging simulado só até a nossa: migrations criadas depois do H4 não entram no portão de ordem
const ANTERIORES = LOCAIS.filter((f) => f < NOSSA)
const REMOTAS_OK = join(DIR, 'remotas-ok.txt')
writeFileSync(REMOTAS_OK, ANTERIORES.join('\n'))

let n = 0
const arquivo = (conteudo: string) => {
  const a = join(DIR, `f-${n++}.txt`)
  writeFileSync(a, conteudo)
  return a
}
interface Opcoes { args?: string[]; remotas?: string; env?: string; curl?: string }
function roda(lista: string[], o: Opcoes = {}) {
  const arq = arquivo(['   Local          | Remote         | Time (UTC)', '  ---------------|----------------|-----------', ...lista].join('\n'))
  const env: Record<string, string | undefined> = {
    ...process.env, H4_WT: RAIZ, H4_LISTA_TESTE: arq,
    H4_REMOTAS_TESTE: o.remotas ?? REMOTAS_OK, H4_ENV_FILE: o.env ?? join(DIR, 'nao-existe.env'),
  }
  if (o.curl !== undefined) env.H4_CURL_TESTE = arquivo(o.curl)
  const r = spawnSync('bash', [SCRIPT, ...(o.args ?? ['newsletter_types_is_internal'])], { env, encoding: 'utf8' })
  return { code: r.status, out: `${r.stdout}${r.stderr}` }
}
const linha = (l: string, r: string) => `   ${l.padEnd(14)} | ${r.padEnd(14)} | 2026-11-28`
const COM_FLAG = '[{"id":"main-pt","is_internal":false},{"id":"test-daily-validation","is_internal":true}]'

describe('db-push-h4.sh: passos de ordem e portões (lista simulada)', () => {
  it('só a nossa pendente: "vai aplicar" e sai sem push', () => {
    const r = roda([linha('20261127000001', '20261127000001'), linha(TS, '')])
    expect(r.out).toContain(`vai aplicar: ${NOSSA}`)
    expect(r.code).toBe(0)
  })
  it('staging com migration mais nova que a nossa: ERRO no passo 2', () => {
    const rem = arquivo(`${ANTERIORES.join('\n')}\n20261129000001_x.sql`)
    const r = roda([linha(TS, '')], { remotas: rem })
    expect(r.code).toBe(1)
    expect(r.out).toContain('staging tem migration mais nova')
  })
  it('staging com migration que a worktree não tem: ERRO (worktree atrasada)', () => {
    const rem = arquivo(`${ANTERIORES.join('\n')}\n20200101000001_so_no_staging.sql`)
    const r = roda([linha(TS, '')], { remotas: rem })
    expect(r.code).toBe(1)
    expect(r.out).toContain('worktree atrasada')
  })
  it('pendente além da nossa: ERRO', () => {
    const r = roda([linha('20261127000001', ''), linha(TS, '')])
    expect(r.code).toBe(1)
    expect(r.out).toContain('pendente(s) além da nossa')
  })
  it('prod com migration que a worktree não tem: ERRO', () => {
    const r = roda([linha('', '20261127000002'), linha(TS, '')])
    expect(r.code).toBe(1)
    expect(r.out).toContain('prod tem migration que esta worktree não tem')
  })
  it('prod com versão mais nova que a nossa (e a worktree tem): ERRO', () => {
    const r = roda([linha('20261129000001', '20261129000001'), linha(TS, '')])
    expect(r.code).toBe(1)
    expect(r.out).toContain('mais novo que')
  })
  it('lista de staging vazia: ERRO, não pula o portão de ordem (N-2)', () => {
    const r = roda([linha(TS, '')], { remotas: arquivo('') })
    expect(r.code).toBe(1)
    expect(r.out).toContain('lista de migrations de origin/staging vazia')
  })
  it('sem argumento: uso, código 2', () => {
    expect(roda([], { args: [] }).code).toBe(2)
  })
})

describe('db-push-h4.sh: a conferência decide o código de saída', () => {
  it('já aplicada + env ausente: sem prova, código 3', () => {
    const r = roda([linha(TS, TS)])
    expect(r.code).toBe(3)
    expect(r.out).toContain('sem prova')
  })
  it('já aplicada + 42703: código 1 e diz OUTRA migration', () => {
    const r = roda([linha(TS, TS)], { env: ENV_OK, curl: '{"code":"42703","message":"column does not exist"}' })
    expect(r.code).toBe(1)
    expect(r.out).toContain('OUTRA migration')
  })
  it('já aplicada + tipo de teste não marcado: código 1', () => {
    const r = roda([linha(TS, TS)], { env: ENV_OK, curl: '[{"id":"test-daily-validation","is_internal":false}]' })
    expect(r.code).toBe(1)
    expect(r.out).toContain('NÃO está is_internal=true')
  })
  it('já aplicada + resposta inesperada: código 1', () => {
    const r = roda([linha(TS, TS)], { env: ENV_OK, curl: '<html>x</html>' })
    expect(r.code).toBe(1)
    expect(r.out).toContain('resposta inesperada')
  })
  it('já aplicada + dado certo: código 0 e "OK: tipo de teste marcado"', () => {
    const r = roda([linha(TS, TS)], { env: ENV_OK, curl: COM_FLAG })
    expect(r.code).toBe(0)
    expect(r.out).toContain('Prod já tem a versão')
    expect(r.out).toContain('OK: tipo de teste marcado')
  })
  it('já aplicada + tipo de teste desativado (coluna existe): código 0', () => {
    const r = roda([linha(TS, TS)], { env: ENV_OK, curl: '[{"id":"main-pt","is_internal":false}]' })
    expect(r.code).toBe(0)
    expect(r.out).toContain('coluna existe')
    expect(r.out).toContain('OK parcial')
    expect(r.out).toContain("select id, is_internal from newsletter_types where id = 'test-daily-validation'")
  })
  it('H4_CURL_TESTE sem modo teste (sem H4_LISTA_TESTE) é recusada (N-4)', () => {
    const r = spawnSync('bash', [SCRIPT, 'newsletter_types_is_internal'], {
      env: { ...process.env, H4_WT: RAIZ, H4_CURL_TESTE: arquivo(COM_FLAG) }, encoding: 'utf8',
    })
    expect(r.status).toBe(2)
    expect(`${r.stdout}${r.stderr}`).toContain('modo teste')
  })
  it('H4_DIFF_TESTE sem modo teste (sem H4_SUJO_TESTE) é recusada (N-4)', () => {
    const r = spawnSync('bash', [SCRIPT, 'x'], { env: { ...process.env, H4_DIFF_TESTE: arquivo('') }, encoding: 'utf8' })
    expect(r.status).toBe(2)
    expect(`${r.stdout}${r.stderr}`).toContain('modo teste')
  })
})

describe('db-push-h4.sh: decisão do diff do db:types', () => {
  const decide = (diff: string, sujo = '0', tiposOk?: string) => {
    const r = spawnSync('bash', [SCRIPT, 'x'], {
      env: { ...process.env, H4_DIFF_TESTE: arquivo(diff), H4_SUJO_TESTE: sujo, ...(tiposOk ? { H4_TIPOS_OK_TESTE: tiposOk } : {}) }, encoding: 'utf8',
    })
    return { code: r.status, out: `${r.stdout}${r.stderr}` }
  }
  const tres = [
    '@@ -8495,0 +8496 @@ export type Database = {', '+          is_internal: boolean',
    '@@ -8510,0 +8512 @@ export type Database = {', '+          is_internal?: boolean',
    '@@ -8520,0 +8523 @@ export type Database = {', '+          is_internal?: boolean',
  ].join('\n')
  it('3 hunks só de is_internal (sem o nome da tabela no diff): o agente commita', () => {
    const r = decide(tres)
    expect(r.code).toBe(0)
    expect(r.out).toContain('só is_internal: o agente commita')
  })
  it('is_internal com linha alheia junto: agente decide, não descarta', () => {
    const r = decide(`${tres}\n+          outra_coluna: string`)
    expect(r.code).toBe(0)
    expect(r.out).toContain('1 linha(s) alheia(s)')
  })
  it('diff sem is_internal e árvore limpa: descarta', () => {
    const r = decide('@@ -1 +1 @@\n-a\n+          outra: string')
    expect(r.code).toBe(1)
    expect(r.out).toContain('descartado')
  })
  it('diff sem is_internal mas arquivo já estava sujo: nunca descarta', () => {
    const r = decide('@@ -1 +1 @@\n-a\n+          outra: string', '1')
    expect(r.code).toBe(2)
    expect(r.out).toContain('nada descartado')
  })
  it('diff vazio: diz "sem diff", nunca "descartado" (N-1)', () => {
    const r = decide('')
    expect(r.code).toBe(3)
    expect(r.out).toContain('sem diff')
    expect(r.out).not.toContain('descartado')
  })
  it('db:types falhou (TIPOS_OK=0): ATENÇÃO e exit 4, mesmo com diff vazio (N-1)', () => {
    const r = decide('', '0', '0')
    expect(r.code).toBe(4)
    expect(r.out).toContain('tipos NÃO regerados')
  })
  it('db:types ok e diff com is_internal: exit 0', () => {
    expect(decide(tres, '0', '1').code).toBe(0)
  })
})
