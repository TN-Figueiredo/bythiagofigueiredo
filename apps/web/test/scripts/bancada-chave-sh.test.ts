// @vitest-environment node
// O .sh numa árvore de mentira: um executável falso no lugar do tsx/script e um .env.local vazio. Nenhum banco.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ORIGINAL = join(__dirname, '../../scripts/bancada-chave.sh')
const RELATIVO = 'apps/web/scripts/bancada-chave.sh'
let pasta: string

const limpo = () =>
  Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|BANCADA_|CDPATH)/.test(k))) as NodeJS.ProcessEnv

function montar(raiz: string, { deps = true, env = true } = {}) {
  mkdirSync(join(raiz, 'apps/web/scripts'), { recursive: true })
  copyFileSync(ORIGINAL, join(raiz, RELATIVO))
  if (env) writeFileSync(join(raiz, 'apps/web/.env.local'), '')
  if (!deps) return
  mkdirSync(join(raiz, 'node_modules/.bin'), { recursive: true })
  const falso = join(raiz, 'node_modules/.bin/tsx')
  writeFileSync(falso, '#!/usr/bin/env bash\necho "pwd=$(pwd)"\necho "env=$BANCADA_ENV_FILE"\necho "sh=$BANCADA_SH"\necho "args=$*"\nexit "${FALSO_CODIGO:-0}"\n')
  chmodSync(falso, 0o755)
}

const rodar = (cwd: string, args: string[], env: Record<string, string> = {}) =>
  spawnSync('bash', args, { cwd, encoding: 'utf8', env: { ...limpo(), ...env } })

beforeEach(() => { pasta = realpathSync(mkdtempSync(join(tmpdir(), 'bancada-sh-'))) })
afterEach(() => rmSync(pasta, { recursive: true, force: true }))

describe('bancada-chave.sh', () => {
  it('passa o .env.local, o próprio caminho absoluto e os argumentos', () => {
    montar(pasta)
    const r = rodar(pasta, [RELATIVO, '--revogar', 'k1'])
    expect(r.status).toBe(0)
    expect(r.stdout).toContain(`env=${pasta}/apps/web/.env.local\n`)
    expect(r.stdout).toContain(`sh=${pasta}/${RELATIVO}\n`)
    expect(r.stdout).toMatch(/args=.*provision-bancada-read-key\.ts --revogar k1\n/)
    expect(r.stdout).not.toContain('pasta principal')
  })

  it('CDPATH exportado não desvia para outra árvore', () => {
    const certa = join(pasta, 'certa')
    const outra = join(pasta, 'outra')
    montar(certa)
    montar(outra)
    const r = rodar(certa, [RELATIVO], { CDPATH: outra })
    expect(r.stdout).toContain(`pwd=${certa}\n`)
    expect(r.stdout).not.toContain(outra)
  })

  it('falha do script vira PAROU e código diferente de zero', () => {
    montar(pasta)
    const r = rodar(pasta, [RELATIVO], { FALSO_CODIGO: '1' })
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('PAROU: terminou com código 1')
  })

  it('sem node_modules diz o que fazer', () => {
    montar(pasta, { deps: false })
    const r = rodar(pasta, [RELATIVO])
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/PAROU: falta node_modules.*git worktree list/)
  })

  it('worktree sem .env.local avisa e usa o da pasta principal', () => {
    const principal = join(pasta, 'principal')
    const wt = join(pasta, 'wt')
    montar(principal, { deps: false })
    writeFileSync(join(principal, '.gitignore'), '.env.local\n')
    const git = (...a: string[]) => execFileSync('git', ['-C', principal, ...a], { env: limpo(), stdio: 'ignore' })
    git('init', '-q')
    git('add', '.')
    git('-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 't')
    git('worktree', 'add', '-q', wt)
    montar(wt, { env: false })
    const r = rodar(wt, [RELATIVO])
    expect(r.status).toBe(0)
    expect(r.stdout).toContain(`esta pasta não tem .env.local; usando o da pasta principal: ${principal}/apps/web/.env.local`)
    expect(r.stdout).toContain(`env=${principal}/apps/web/.env.local\n`)
  })
})
