// @vitest-environment node
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { baixar, conferirRemoto, rcloneReal } from '@/lib/youtube/observatorio/arquivo/ensaio/b2'
import type { ArquivoRemoto, Rclone } from '@/lib/youtube/observatorio/arquivo/ensaio/tipos'

let pasta: string
beforeEach(() => { pasta = mkdtempSync(join(tmpdir(), 'l103-b2-')) })
afterEach(() => { rmSync(pasta, { recursive: true, force: true }); vi.unstubAllEnvs(); vi.restoreAllMocks() })

const CIMA = { type: 'crypt', remote: 'b2arq:balde/prefixo', filename_encryption: 'off', password: 'XXX' }
const BAIXO = { type: 'b2', account: 'XXX', key: 'XXX' }

function redigido(remotos: Record<string, Record<string, string> | undefined>): Rclone {
  return {
    executar: async args => {
      const c = remotos[args[2]!]
      if (args[0] !== 'config' || args[1] !== 'redacted') throw new Error('chamada inesperada')
      if (!c) return { codigo: 1, saida: '', erro: 'x' }
      const corpo = Object.entries(c).map(([k, v]) => `${k} = ${v}`).join('\n')
      return { codigo: 0, saida: `[${args[2]}]\n${corpo}\n### Double check the config for sensitive info before posting publicly\n`, erro: '' }
    },
  }
}
const conferir = (cima: Record<string, string> | undefined, baixo: Record<string, string> | undefined = BAIXO, remoto = 'arq:') =>
  conferirRemoto(redigido({ arq: cima, b2arq: baixo }), remoto)

describe('conferirRemoto', () => {
  const naoE = { ok: false, motivo: 'nao_e_b2' }

  it('aceita crypt sobre um bucket do b2', async () => {
    expect(await conferir(CIMA)).toEqual({ ok: true })
  })

  it.each([
    ['pasta local', '/tmp/copias'],
    ['NAS por sftp', 'nas:copias'],
    ['connection string', 'arq,download_url=x:'],
    ['vazio', ''],
  ])('recusa o nome que não é só um remoto: %s', async (_n, remoto) => {
    expect(await conferir(CIMA, BAIXO, remoto)).toEqual(naoE)
  })

  it.each<[string, Record<string, string>]>([
    ['alias', { type: 'alias', remote: 'b2arq:balde' }],
    ['crypt sobre pasta', { ...CIMA, remote: '/tmp/cofre' }],
    ['connection string em remote', { ...CIMA, remote: 'b2arq,download_url=https://x:balde' }],
    ['connection string depois do nome', { ...CIMA, remote: ':b2,download_url=x:balde' }],
    ['sem bucket', { ...CIMA, remote: 'b2arq:' }],
    ['cifra de nome ligada', { ...CIMA, filename_encryption: 'standard' }],
    ['cifra de nome no padrão', { type: 'crypt', remote: 'b2arq:balde' }],
  ])('recusa o remoto de cima: %s', async (_n, cima) => {
    expect(await conferir(cima)).toEqual(naoE)
  })

  it.each<[string, Record<string, string>]>([
    ['sftp', { type: 'sftp', host: 'XXX' }],
    ['endpoint', { ...BAIXO, endpoint: 'https://x.invalid' }],
    ['download_url', { ...BAIXO, download_url: 'https://x.invalid' }],
  ])('recusa o remoto de baixo: %s', async (_n, baixo) => {
    expect(await conferir(CIMA, baixo)).toEqual(naoE)
  })

  it('sem configuração legível não é "não é B2": é sem_config', async () => {
    const semConfig = { ok: false, motivo: 'sem_config' }
    expect(await conferir(undefined)).toEqual(semConfig)
    expect(await conferirRemoto(redigido({ arq: CIMA }), 'arq:')).toEqual(semConfig)
    expect(await conferirRemoto({ executar: async () => ({ codigo: 0, saida: '', erro: '' }) }, 'arq:')).toEqual(semConfig)
  })
})

const A: ArquivoRemoto[] = [
  { id: '1', filho: 'numerico', caminho: 'serie/a.csv.gz' },
  { id: '2', filho: 'numerico', caminho: 'serie/b.csv.gz' },
  { id: '3', filho: 'texto', caminho: 'serie/c.json' },
]
const H = '2026/12/31 20:22:50'
const linhasDe = (arquivo: string, frase: string): string => [
  `${H} NOTICE: ${arquivo}.fedc6bef.partial: Removing partially written file on error: ${frase}`,
  `${H} ERROR : ${arquivo}: Failed to copy: ${frase}`,
  `${H} ERROR : Attempt 1/1 failed with 1 errors and: ${frase}`,
  `${H} NOTICE: Failed to copy: ${frase}`,
].join('\n')
const SENHA = 'failed to authenticate decrypted block - bad password?'
const MAGIC = 'failed to open source object: not an encrypted file - bad magic string'
const CURTO = 'failed to open source object: file is too short to be encrypted'

interface Falso { listar?: (filho: string, pedidos: string[]) => string[] | number; erros?: Record<string, string>; codigo?: number; sumir?: string[]; raiz?: string[] | number }

/** Dublê do `rclone`: `erros` é por caminho; o arquivo com erro (ou em `sumir`) não aparece no destino. */
function falso({ listar, erros = {}, codigo, sumir = [], raiz = ['numerico/', 'texto/'] }: Falso = {}) {
  const chamadas: string[][] = []
  const rclone: Rclone = {
    executar: async args => {
      chamadas.push(args)
      if (args.includes('--dirs-only')) {
        if (typeof raiz === 'number') return { codigo: raiz, saida: '', erro: 'x' }
        return { codigo: 0, saida: raiz.map(p => `${p}\n`).join(''), erro: '' }
      }
      const pedidos = readFileSync(args[args.indexOf('--files-from') + 1]!, 'utf8').split('\n').filter(Boolean)
      if (args[0] === 'lsf') {
        const r = listar?.(args[1]!, pedidos) ?? pedidos
        if (typeof r === 'number') return { codigo: r, saida: '', erro: linhasDe('x', SENHA) }
        return { codigo: 0, saida: r.map(p => `${p}\n`).join(''), erro: '' }
      }
      for (const p of pedidos) {
        if (erros[p] !== undefined || sumir.includes(p)) continue
        mkdirSync(dirname(join(args[2]!, p)), { recursive: true })
        writeFileSync(join(args[2]!, p), 'dado')
      }
      const falhos = pedidos.filter(p => erros[p] !== undefined)
      return { codigo: codigo ?? (falhos.length ? 1 : 0), saida: '', erro: falhos.map(p => linhasDe(p, erros[p]!)).join('\n') }
    },
  }
  return { rclone, chamadas }
}
const rodar = (o: Falso = {}, remoto = 'arq:') => baixar(falso(o).rclone, remoto, A, pasta)
const semAcesso = { falha: 'sem_acesso' }

describe('baixar', () => {
  it('tudo baixado: ok, no desenho do remoto, por filho', async () => {
    const f = falso()
    expect(await baixar(f.rclone, 'arq:', A, pasta)).toEqual({ ok: ['1', '2', '3'], ausentes: [], estragados: [], naoAutentica: [] })
    expect(existsSync(join(pasta, 'numerico', 'serie/a.csv.gz'))).toBe(true)
    expect(f.chamadas.map(c => `${c[0]} ${c[1]}`)).toEqual(['lsf arq:numerico', 'copy arq:numerico', 'lsf arq:texto', 'copy arq:texto'])
  })

  it('fora da listagem que deu certo: ausente, sem tentar copiar', async () => {
    const f = falso({ listar: (filho, pedidos) => (filho.endsWith('texto') ? [] : pedidos.slice(1)) })
    expect(await baixar(f.rclone, 'arq:', A, pasta)).toEqual({ ok: ['2'], ausentes: ['1', '3'], estragados: [], naoAutentica: [] })
    expect(f.chamadas.filter(c => c[0] === 'copy')).toHaveLength(1)
  })

  const nenhum = (): string[] => []
  const todosAusentes = { ok: [], ausentes: ['1', '2', '3'], estragados: [], naoAutentica: [] }

  it('nenhum arquivo listado e a raiz sem as pastas pedidas: nada_no_remoto', async () => {
    for (const raiz of [[], ['outra/']]) expect(await rodar({ listar: nenhum, raiz })).toEqual({ falha: 'nada_no_remoto' })
  })

  it('nenhum arquivo listado e a raiz com as pastas, ou com uma delas: todos ausentes', async () => {
    const f = falso({ listar: nenhum })
    expect(await baixar(f.rclone, 'arq:', A, pasta)).toEqual(todosAusentes)
    expect(f.chamadas.at(-1)).toEqual(['lsf', 'arq:', '--dirs-only', '--max-depth', '1'])
    expect(await rodar({ listar: nenhum, raiz: ['numerico/'] })).toEqual(todosAusentes)
  })

  it('erro ao listar a raiz é falha de acesso', async () => {
    expect(await rodar({ listar: nenhum, raiz: 1 })).toEqual(semAcesso)
  })

  it('com algum arquivo listado a raiz nem é consultada', async () => {
    const f = falso({ listar: (filho, pedidos) => (filho.endsWith('texto') ? pedidos : []), raiz: [] })
    expect(await baixar(f.rclone, 'arq:', A, pasta)).toEqual({ ok: ['3'], ausentes: ['1', '2'], estragados: [], naoAutentica: [] })
    expect(f.chamadas.some(c => c.includes('--dirs-only'))).toBe(false)
  })

  it('senha errada: naoAutentica; cabeçalho errado e truncado: estragados', async () => {
    expect(await rodar({ erros: { 'serie/a.csv.gz': SENHA, 'serie/b.csv.gz': MAGIC, 'serie/c.json': CURTO } }))
      .toEqual({ ok: [], ausentes: [], estragados: ['2', '3'], naoAutentica: ['1'] })
  })

  it('listagem com código ≠ 0 é falha de acesso, mesmo com frase de cifra', async () => {
    expect(await rodar({ listar: () => 1 })).toEqual(semAcesso)
  })

  it('arquivo com erro sem frase nunca vira ausente nem ok: falha de acesso', async () => {
    expect(await rodar({ erros: { 'serie/a.csv.gz': 'write: no space left on device' } })).toEqual(semAcesso)
    expect(await rodar({ erros: { 'serie/a.csv.gz': SENHA, 'serie/b.csv.gz': 'context deadline exceeded' } })).toEqual(semAcesso)
  })

  it('código ≠ 0 sem nenhuma linha que nomeie um arquivo pedido é falha de acesso', async () => {
    expect(await rodar({ codigo: 1 })).toEqual(semAcesso)
    expect(await rodar({ erros: { 'serie/a.csv.gz': SENHA }, sumir: ['serie/b.csv.gz'] })).toEqual(semAcesso)
  })

  it('código 0 sem o arquivo no destino é falha de acesso', async () => {
    expect(await rodar({ sumir: ['serie/b.csv.gz'] })).toEqual(semAcesso)
    // sobra de outra execução no destino não conta como baixada
    writeFileSync(join(pasta, 'numerico', 'serie/b.csv.gz'), 'velho')
    expect(await rodar({ sumir: ['serie/b.csv.gz'] })).toEqual(semAcesso)
  })

  it('nada de saida ou erro do rclone chega à tela ou ao resultado', async () => {
    const telas = [vi.spyOn(process.stdout, 'write'), vi.spyOn(process.stderr, 'write'), vi.spyOn(console, 'log'), vi.spyOn(console, 'error')]
    const r = await rodar({ erros: { 'serie/a.csv.gz': SENHA } })
    expect(JSON.stringify(r)).not.toContain('authenticate')
    for (const t of telas) expect(t).not.toHaveBeenCalled()
  })

  it('caminho que sai da pasta ou quebra a lista aborta antes de qualquer chamada', async () => {
    for (const caminho of ['../x', '/etc/x', 'a/../../x', 'a\nb', '']) {
      const f = falso()
      await expect(baixar(f.rclone, 'arq:', [{ id: '1', filho: 'numerico', caminho }], pasta)).rejects.toThrow(/caminho/)
      expect(f.chamadas).toEqual([])
    }
  })

  it('remoto vazio ou que parece opção é falha de acesso; pasta local ganha a barra', async () => {
    expect(await rodar({}, '')).toEqual(semAcesso)
    expect(await rodar({}, '--config=x')).toEqual(semAcesso)
    const f = falso()
    await baixar(f.rclone, '/mnt/copias', A, pasta)
    expect(f.chamadas[0]![1]).toBe('/mnt/copias/numerico')
  })
})

function script(corpo: string): string {
  const arquivo = join(pasta, 'falso-rclone')
  writeFileSync(arquivo, `#!${process.execPath}\n${corpo}`)
  chmodSync(arquivo, 0o755)
  return arquivo
}

describe('processo real', () => {
  const vazio = { codigo: -1, saida: '', erro: '' }

  it('tira todo RCLONE_* e o endereço do banco do ambiente, passa os argumentos extras e não deixa pedir senha', async () => {
    vi.stubEnv('RCLONE_CONFIG_ARQ_TYPE', 'local')
    vi.stubEnv('RCLONE_CONFIG', '/tmp/outro.conf')
    vi.stubEnv('L103_FICA', 'sim')
    vi.stubEnv('OBS_ARQUIVO_DB_URL', 'postgresql://u:s@h/x')
    const binario = script(`console.log(JSON.stringify({ rclone: Object.keys(process.env).filter(n => n.startsWith('RCLONE_')), fica: process.env.L103_FICA, banco: 'OBS_ARQUIVO_DB_URL' in process.env, args: process.argv.slice(2) }))`)
    const r = await rcloneReal({ binario, argumentos: ['--config', 'c'] }).executar(['lsf', 'a:'])
    expect(JSON.parse(r.saida)).toEqual({ rclone: [], fica: 'sim', banco: false, args: ['--config', 'c', 'lsf', 'a:', '--ask-password=false', '--retries', '1'] })
  })

  it('filho que não termina morre no prazo, sem nada para interpretar', async () => {
    const binario = script(`process.stderr.write(${JSON.stringify(linhasDe('serie/a.csv.gz', SENHA))}); setInterval(() => {}, 1000)`)
    expect(await rcloneReal({ binario, prazoMs: 1500 }).executar([])).toEqual(vazio)
  }, 20_000)

  it('saída acima do teto aborta', async () => {
    const binario = script(`process.stdout.write('x'.repeat(5000)); setInterval(() => {}, 1000)`)
    expect(await rcloneReal({ binario, tetoBytes: 100 }).executar([])).toEqual(vazio)
  }, 20_000)

  it('o teto padrão passa de 1 MB', async () => {
    const binario = script(`process.stdout.write('x'.repeat(2 * 1024 * 1024))`)
    expect((await rcloneReal({ binario }).executar([])).saida).toHaveLength(2 * 1024 * 1024)
  })

  it('binário que não existe é código ≠ 0, e o baixar diz falha de acesso', async () => {
    const rclone = rcloneReal({ binario: join(pasta, 'nao-ha') })
    expect(await rclone.executar([])).toEqual(vazio)
    expect(await baixar(rclone, 'arq:', A, pasta)).toEqual(semAcesso)
  })
})

describe('sinal', () => {
  const b2 = pathToFileURL(resolve(__dirname, '../../../src/lib/youtube/observatorio/arquivo/ensaio/b2.ts')).href

  it.each([['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]] as const)(
    '%s depois do download: mata o rclone, apaga a pasta, sai %i e nada é gravado',
    async (sinal, codigo) => {
      const destino = join(pasta, 'decifrados')
      const gravou = join(pasta, 'gravou')
      const pidDoRclone = join(pasta, 'pid')
      // o rclone falso: o primeiro responde e acaba (o download); o segundo fica vivo quando o sinal chega
      const binario = script(`
        const fs = require('node:fs')
        if (process.argv[2] === 'preso') { fs.writeFileSync(${JSON.stringify(pidDoRclone)}, String(process.pid)); setInterval(() => {}, 1000) }`)
      const filho = join(pasta, 'comando.mjs')
      writeFileSync(filho, `
        import { mkdirSync, writeFileSync } from 'node:fs'
        import { protegerDestino, rcloneReal } from ${JSON.stringify(b2)}
        mkdirSync(${JSON.stringify(destino)})
        writeFileSync(${JSON.stringify(join(destino, 'decifrado'))}, 'dado')
        protegerDestino(${JSON.stringify(destino)})
        const rclone = rcloneReal({ binario: ${JSON.stringify(binario)} })
        await rclone.executar(['baixado'])
        const preso = rclone.executar(['preso'])
        console.log('baixou')
        await preso
        writeFileSync(${JSON.stringify(gravou)}, 'gravou')
      `)
      const p = spawn(process.execPath, ['--import', 'tsx', filho], { cwd: resolve(__dirname, '../../..'), stdio: ['ignore', 'pipe', 'pipe'] })
      const saiu = new Promise<number | null>(r => p.on('close', r))
      try {
        await vi.waitFor(() => expect(existsSync(pidDoRclone)).toBe(true), { timeout: 15_000 })
        const pid = Number(readFileSync(pidDoRclone, 'utf8'))
        p.kill(sinal)
        expect(await saiu).toBe(codigo)
        expect(existsSync(destino)).toBe(false)
        expect(existsSync(gravou)).toBe(false)
        await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(), { timeout: 5_000 })
      } finally {
        p.kill('SIGKILL')
      }
    }, 30_000)
})

const temRclone = (() => {
  try { execFileSync('rclone', ['version'], { stdio: 'ignore' }); return true } catch { return false }
})()

/** Prova real e local: `crypt` sobre pasta temporária, `rclone.conf` temporário, senha gerada na hora. */
describe.skipIf(!temRclone)('rclone de verdade, sem rede', () => {
  let base: string
  let rclone: Rclone
  const conteudo = (a: ArquivoRemoto): string => `linha sintética ${a.id}\n`.repeat(20)
  const cifrado = (a: ArquivoRemoto): string => join(base, 'cofre', a.filho, `${a.caminho}.bin`)
  const falta: ArquivoRemoto = { id: '9', filho: 'numerico', caminho: 'serie/nao-ha.csv.gz' }

  beforeAll(async () => {
    base = mkdtempSync(join(tmpdir(), 'l103-b2-real-'))
    rclone = rcloneReal({ argumentos: ['--config', join(base, 'rclone.conf')] })
    const senha = randomBytes(24).toString('hex')
    const sal = randomBytes(24).toString('hex')
    const criar = async (...args: string[]): Promise<void> => {
      expect((await rclone.executar(['config', 'create', ...args, '--obscure'])).codigo).toBe(0)
    }
    const crypt = (nome: string, remote: string, password: string) =>
      criar(nome, 'crypt', `remote=${remote}`, 'filename_encryption=off', 'directory_name_encryption=false', `password=${password}`, `password2=${sal}`)
    await crypt('t', join(base, 'cofre'), senha)
    await crypt('e', join(base, 'cofre'), randomBytes(24).toString('hex'))
    await criar('bfalso', 'b2', 'account=falsa', 'key=falsa')
    await crypt('arq', 'bfalso:balde/prefixo', senha)
  }, 60_000)

  beforeEach(async () => {
    rmSync(join(base, 'cofre'), { recursive: true, force: true })
    rmSync(join(base, 'claro'), { recursive: true, force: true })
    for (const a of A) {
      mkdirSync(dirname(join(base, 'claro', a.filho, a.caminho)), { recursive: true })
      writeFileSync(join(base, 'claro', a.filho, a.caminho), conteudo(a))
    }
    expect((await rclone.executar(['copy', join(base, 'claro'), 't:'])).codigo).toBe(0)
  }, 60_000)

  afterAll(() => { rmSync(base, { recursive: true, force: true }) })

  it('cifra um mês sintético e decifra; o que não está no remoto é ausente', async () => {
    expect(A.every(a => existsSync(cifrado(a)))).toBe(true)
    expect(await baixar(rclone, 't:', [...A, falta], pasta))
      .toEqual({ ok: ['1', '2', '3'], ausentes: ['9'], estragados: [], naoAutentica: [] })
    for (const a of A) expect(readFileSync(join(pasta, a.filho, a.caminho), 'utf8')).toBe(conteudo(a))
  }, 60_000)

  it('senha trocada: naoAutentica em todos', async () => {
    expect(await baixar(rclone, 'e:', A, pasta)).toEqual({ ok: [], ausentes: [], estragados: [], naoAutentica: ['1', '2', '3'] })
  }, 60_000)

  it('truncado e cabeçalho errado: estragados; o bom continua ok', async () => {
    writeFileSync(cifrado(A[0]!), 'x')
    writeFileSync(cifrado(A[1]!), 'x'.repeat(64))
    expect(await baixar(rclone, 't:', A, pasta)).toEqual({ ok: ['3'], ausentes: [], estragados: ['1', '2'], naoAutentica: [] })
  }, 60_000)

  it('pasta que não existe no remoto é falha de acesso, não ausente', async () => {
    rmSync(join(base, 'cofre', 'texto'), { recursive: true, force: true })
    expect(await baixar(rclone, 't:', A, pasta)).toEqual(semAcesso)
  }, 60_000)

  it('conferirRemoto lê o config redacted: recusa o crypt local, aceita o crypt sobre b2', async () => {
    expect(await conferirRemoto(rclone, 't:')).toEqual({ ok: false, motivo: 'nao_e_b2' })
    expect(await conferirRemoto(rclone, 'arq:')).toEqual({ ok: true })
    expect(await conferirRemoto(rclone, 'naoha:')).toEqual({ ok: false, motivo: 'sem_config' })
  }, 60_000)
})
