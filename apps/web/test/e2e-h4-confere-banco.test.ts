// @vitest-environment node
/** O rodar.sh do e2e da home só pode gravar depois de provar que o Supabase local é o deste repo. Comandos falsos no PATH. */
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ORIGEM = resolve(__dirname, '../e2e/h4-home')
const nosso = [
  'supabase_kong_bythiagofigueiredo 0.0.0.0:54321->8000/tcp',
  'supabase_db_bythiagofigueiredo 0.0.0.0:54322->5432/tcp',
]
// o tonagarantia usa project_id "supabase" e as mesmas portas
const outro = ['supabase_kong_supabase 0.0.0.0:54321->8000/tcp', 'supabase_db_supabase 0.0.0.0:54322->5432/tcp']

interface Cenario {
  containers?: string[]
  url?: string
  urlDoShell?: string
  dockerFalha?: boolean
  contexto?: string
}

/** Roda uma cópia do rodar.sh numa árvore temporária; `gravou` = chegou a chamar o Playwright (npx). */
function rodar(c: Cenario = {}) {
  const raiz = mkdtempSync(join(tmpdir(), 'h4-rodar-'))
  try {
    const web = join(raiz, 'apps/web')
    const e2e = join(web, 'e2e/h4-home')
    const bin = join(raiz, 'bin')
    mkdirSync(e2e, { recursive: true })
    mkdirSync(bin)
    for (const f of ['rodar.sh', 'confere-banco.sh']) copyFileSync(join(ORIGEM, f), join(e2e, f))
    writeFileSync(join(web, '.env.test'), `NEXT_PUBLIC_SUPABASE_URL=${c.url ?? 'http://127.0.0.1:54321'}\n`)
    const chamadas = join(raiz, 'npx.log')
    const falso = (nome: string, corpo: string) => {
      writeFileSync(join(bin, nome), `#!/bin/sh\n${corpo}\n`)
      chmodSync(join(bin, nome), 0o755)
    }
    const lista = (c.containers ?? nosso).map((l) => `echo '${l}'`).join('; ')
    falso(
      'docker',
      c.dockerFalha
        ? 'exit 1'
        : `if [ "$1" = context ]; then echo '${c.contexto ?? 'unix:///var/run/docker.sock'}'; else ${lista || 'true'}; fi`,
    )
    falso('curl', 'exit 0')
    falso('lsof', 'exit 1')
    falso('npx', `echo "$H4_FASE $*" >> "${chamadas}"`)
    const env: NodeJS.ProcessEnv = { ...process.env, PATH: `${bin}:/usr/bin:/bin` }
    delete env.NEXT_PUBLIC_SUPABASE_URL
    delete env.DOCKER_HOST
    if (c.urlDoShell) env.NEXT_PUBLIC_SUPABASE_URL = c.urlDoShell
    const r = spawnSync('bash', [join(e2e, 'rodar.sh'), 'dev'], { env, encoding: 'utf-8' })
    return { status: r.status, stderr: r.stderr, gravou: existsSync(chamadas) }
  } finally {
    rmSync(raiz, { recursive: true, force: true })
  }
}

describe('e2e/h4-home/rodar.sh: prova do banco local', () => {
  it('com o banco deste repo, roda as fases', () => {
    const r = rodar()
    expect(r.stderr).toBe('')
    expect(r).toMatchObject({ status: 0, gravou: true })
  })

  it.each<[string, Cenario]>([
    ['banco do tonagarantia', { containers: outro }],
    ['nosso container parado e o outro nas portas', { containers: [...outro, 'supabase_db_bythiagofigueiredo '] }],
    ['API nossa e Postgres de outro', { containers: [nosso[0]!, outro[1]!] }],
    ['nenhum container', { containers: [] }],
    ['docker sem resposta', { dockerFalha: true }],
    ['docker de outra máquina', { contexto: 'ssh://usuario@maquina' }],
    ['.env.test em outra porta', { url: 'http://127.0.0.1:54421' }],
    ['URL remota exportada no shell', { urlDoShell: 'https://exemplo.supabase.co' }],
  ])('para sem gravar: %s', (_nome, cenario) => {
    const r = rodar(cenario)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('PAREI')
    expect(r.gravou).toBe(false)
  })
})
