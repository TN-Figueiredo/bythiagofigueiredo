/**
 * L103 (ensaiar-restauracao) T5: o acesso ao B2 por `rclone`. Ausência nunca vira verde nem vira "arquivo ausente":
 * só a listagem que deu certo diz que um arquivo falta, só a frase de cifra na linha que nomeia o arquivo diz que ele
 * não autentica ou está estragado; o resto é falha de acesso. `saida` e `erro` do `rclone` só são interpretados aqui:
 * nunca vão para a tela.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import type { ArquivoRemoto, Baixados, Rclone, RemotoConferido } from './tipos'

const PRAZO_MS = 10 * 60_000
const TETO_BYTES = 8 * 1024 * 1024

/** Os processos `rclone` vivos, para o sinal poder matá-los. */
const filhos = new Set<ChildProcess>()

export interface OpcoesDoRclone {
  binario?: string
  /** antes dos argumentos de cada chamada (o teste passa `--config`; `RCLONE_CONFIG` é removido) */
  argumentos?: string[]
  prazoMs?: number
  tetoBytes?: number
}

export function rcloneReal({ binario = 'rclone', argumentos = [], prazoMs = PRAZO_MS, tetoBytes = TETO_BYTES }: OpcoesDoRclone = {}): Rclone {
  return {
    executar: args => new Promise(resolve => {
      const env = { ...process.env }
      for (const nome of Object.keys(env)) if (nome.startsWith('RCLONE_')) delete env[nome]
      // o endereço do banco não é assunto do `rclone`
      delete env.OBS_ARQUIVO_DB_URL
      const filho = spawn(binario, [...argumentos, ...args, '--ask-password=false', '--retries', '1'], {
        env, stdio: ['ignore', 'pipe', 'pipe'],
      })
      filhos.add(filho)
      const saida: Buffer[] = []
      const erro: Buffer[] = []
      let bytes = 0
      let abortado = false
      let feito = false
      // interrompido (prazo, teto, sinal, não abriu): nada do que ele escreveu é interpretado
      const terminar = (codigo: number | null): void => {
        if (feito) return
        feito = true
        clearTimeout(prazo)
        filhos.delete(filho)
        if (abortado || codigo === null) return resolve({ codigo: -1, saida: '', erro: '' })
        resolve({ codigo, saida: Buffer.concat(saida).toString('utf8'), erro: Buffer.concat(erro).toString('utf8') })
      }
      const abortar = (): void => {
        abortado = true
        filho.kill('SIGKILL')
        // um neto pode segurar os canos abertos depois da morte do filho: não se espera o `close`
        filho.stdout.destroy()
        filho.stderr.destroy()
        terminar(null)
      }
      const juntar = (onde: Buffer[]) => (pedaco: Buffer): void => {
        bytes += pedaco.length
        if (bytes > tetoBytes) return abortar()
        onde.push(pedaco)
      }
      const prazo = setTimeout(abortar, prazoMs)
      filho.stdout.on('data', juntar(saida))
      filho.stderr.on('data', juntar(erro))
      filho.on('error', () => terminar(null))
      filho.on('close', terminar)
    }),
  }
}

/**
 * Para a CLI (T7), em volta da execução inteira: no SIGINT, SIGTERM ou SIGHUP mata o `rclone`, apaga a pasta dos
 * arquivos decifrados e SAI do processo, para nada ser gravado depois do sinal. A pasta também é apagada na saída.
 * `aviso` vai para o stderr antes de sair no sinal. Devolve quem desliga os ouvintes e apaga a pasta.
 */
export function protegerDestino(pasta: string, aviso = ''): () => void {
  const limpar = (): void => {
    for (const filho of filhos) filho.kill('SIGKILL')
    rmSync(pasta, { recursive: true, force: true })
  }
  const sinais = ([['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]] as const).map(([sinal, codigo]) => {
    const ouvir = (): void => {
      try {
        limpar()
        // síncrono, porque o processo sai em seguida; no SIGHUP o terminal já pode ter fechado
        if (aviso) try { writeSync(2, `${aviso}\n`) } catch { /* sem terminal para avisar */ }
      } finally { process.exit(codigo) }
    }
    process.on(sinal, ouvir)
    return [sinal, ouvir] as const
  })
  process.on('exit', limpar)
  return () => {
    for (const [sinal, ouvir] of sinais) process.off(sinal, ouvir)
    process.off('exit', limpar)
    limpar()
  }
}

const NOME = /^[A-Za-z0-9_-]+$/

/** `config redacted <nome>`: `null` quando não há como ler a configuração desse remoto. */
async function configuracao(rclone: Rclone, nome: string): Promise<Map<string, string> | null> {
  const r = await rclone.executar(['config', 'redacted', nome])
  if (r.codigo !== 0) return null
  const mapa = new Map<string, string>()
  for (const linha of r.saida.split('\n')) {
    const par = /^([a-z0-9_]+) =(.*)$/.exec(linha.trimEnd())
    if (par) mapa.set(par[1]!, par[2]!.trim())
  }
  return mapa.has('type') ? mapa : null
}

/** `crypt` sem cifra de nome, sobre um bucket de um `b2` sem outro servidor. */
export async function conferirRemoto(rclone: Rclone, remoto: string): Promise<RemotoConferido> {
  const naoE: RemotoConferido = { ok: false, motivo: 'nao_e_b2' }
  const semConfig: RemotoConferido = { ok: false, motivo: 'sem_config' }
  if (!remoto.endsWith(':') || !NOME.test(remoto.slice(0, -1))) return naoE
  const cima = await configuracao(rclone, remoto.slice(0, -1))
  if (!cima) return semConfig
  if (cima.get('type') !== 'crypt' || cima.get('filename_encryption') !== 'off') return naoE
  const alvo = /^([A-Za-z0-9_-]+):\/*[^:/][^:]*$/.exec(cima.get('remote') ?? '')
  if (!alvo) return naoE
  const baixo = await configuracao(rclone, alvo[1]!)
  if (!baixo) return semConfig
  if (baixo.get('type') !== 'b2' || baixo.has('endpoint') || baixo.has('download_url')) return naoE
  return { ok: true }
}

// os caminhos vêm do registro e viram nome de arquivo local e linha de `--files-from`
const SEGMENTO = /^(?!\.{1,2}$)[A-Za-z0-9._-]+$/
const caminhoSeguro = (c: string): boolean => c.split('/').every(s => SEGMENTO.test(s))

/** A linha do `rclone` que nomeia o arquivo. As outras (`Attempt 1/1`, `NOTICE`) repetem a frase sem nomear nenhum. */
const ERRO_DE_ARQUIVO = /^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d ERROR : (.+?): Failed to copy: (.*)$/

function classe(frase: string): 'naoAutentica' | 'estragados' | null {
  if (frase.includes('failed to authenticate')) return 'naoAutentica'
  if (frase.includes('bad magic') || frase.includes('too short to be encrypted')) return 'estragados'
  return null
}

export async function baixar(rclone: Rclone, remoto: string, arquivos: ArquivoRemoto[], destino: string): Promise<Baixados> {
  const semAcesso: Baixados = { falha: 'sem_acesso' }
  if (remoto === '' || remoto.startsWith('-')) return semAcesso
  const raiz = /[:/]$/.test(remoto) ? remoto : `${remoto}/`
  for (const a of arquivos) {
    if ((a.filho !== 'numerico' && a.filho !== 'texto') || !caminhoSeguro(a.caminho)) {
      throw new Error('o registro traz um caminho que o ensaio não baixa')
    }
  }
  const r = { ok: [] as string[], ausentes: [] as string[], estragados: [] as string[], naoAutentica: [] as string[] }

  for (const filho of ['numerico', 'texto'] as const) {
    const doFilho = arquivos.filter(a => a.filho === filho)
    if (doFilho.length === 0) continue
    const local = join(destino, filho)
    // só vale como baixado o que ESTA chamada baixou
    rmSync(local, { recursive: true, force: true })
    mkdirSync(local, { recursive: true, mode: 0o700 })
    const lista = join(destino, `.lista-${filho}`)
    const escrever = (caminhos: string[]): void => writeFileSync(lista, caminhos.map(c => `${c}\n`).join(''), { mode: 0o600 })

    escrever(doFilho.map(a => a.caminho))
    const lsf = await rclone.executar(['lsf', `${raiz}${filho}`, '-R', '--files-only', '--files-from', lista])
    if (lsf.codigo !== 0) return semAcesso
    const listados = new Set(lsf.saida.split('\n'))
    const presentes = doFilho.filter(a => listados.has(a.caminho))
    for (const a of doFilho) if (!listados.has(a.caminho)) r.ausentes.push(a.id)
    if (presentes.length === 0) continue

    escrever(presentes.map(a => a.caminho))
    const copia = await rclone.executar(['copy', `${raiz}${filho}`, local, '--files-from', lista])
    const erros = new Map<string, 'naoAutentica' | 'estragados'>()
    if (copia.codigo !== 0) {
      for (const linha of copia.erro.split('\n')) {
        const nomeada = ERRO_DE_ARQUIVO.exec(linha.trimEnd())
        if (!nomeada || !presentes.some(a => a.caminho === nomeada[1])) continue
        const c = classe(nomeada[2]!)
        if (!c) return semAcesso
        erros.set(nomeada[1]!, c)
      }
      // código ≠ 0 sem nenhum arquivo nomeado com frase de cifra: o que falhou não se sabe
      if (erros.size === 0) return semAcesso
    }
    for (const a of presentes) {
      const erro = erros.get(a.caminho)
      if (erro) r[erro].push(a.id)
      else if (existsSync(join(local, a.caminho))) r.ok.push(a.id)
      else return semAcesso
    }
  }
  if (arquivos.length > 0 && r.ausentes.length === arquivos.length) {
    // num bucket, prefixo errado lista vazio com código 0: sem nenhuma das pastas na raiz, não se sabe se o arquivo sumiu
    const topo = await rclone.executar(['lsf', remoto, '--dirs-only', '--max-depth', '1'])
    if (topo.codigo !== 0) return semAcesso
    const pastas = new Set(topo.saida.split('\n'))
    if (!arquivos.some(a => pastas.has(`${a.filho}/`))) return { falha: 'nada_no_remoto' }
  }
  return r
}
