/**
 * L103 (ensaiar-restauracao), T7: a borda do subcomando. Terminal, endereço do banco, frase do cofre, pasta temporária,
 * núcleo (T6), gravação e saída. O B2 chega por injeção (`LigacaoB2`); o cliente do banco, por `criarCliente`.
 * O endereço do banco e a mensagem de erro do `pg` nunca vão para a saída. Só `node:`/relativo.
 */
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { ensaiarLote, type ConexaoDoEnsaio, type ResultadoDoEnsaio } from './comando'
import { CONFERENCIA, gravarEnsaio, vereditoVerde, type VereditoDoEnsaio } from './gravar'
import type { Baixar, ConferirRemoto, Rclone } from './tipos'

export interface LigacaoB2 {
  rclone: Rclone
  conferirRemoto: ConferirRemoto
  baixar: Baixar
  /** Apaga a pasta no sinal e na saída, e no sinal mostra o `aviso`; devolve quem desliga os ouvintes. */
  protegerDestino(pasta: string, aviso?: string): () => void
}

export interface PedidoDoComando { classe: string; mes: string; por: string; remoto: string; semGravar: boolean }

/** O pedaço do `pg.Client` que a borda usa. */
export interface ClientePg {
  connect(): Promise<unknown>
  query(texto: string, valores?: unknown[]): Promise<{ rows: unknown[] }>
  end(): Promise<unknown>
  on(evento: 'error', ouvinte: (erro: Error) => void): unknown
}
export interface ConfigDoCliente {
  connectionString: string
  ssl: false | { rejectUnauthorized: true }
  connectionTimeoutMillis: number
  query_timeout: number
}

export interface DepsDoEnsaioCli {
  /** `OBS_ARQUIVO_DB_URL`; sem ela, o terminal pergunta. */
  url: string | undefined
  ehTerminal: boolean
  perguntar(pergunta: string): Promise<string>
  /** A digitação não aparece na tela. */
  perguntarOculto(pergunta: string): Promise<string>
  /** Nulo enquanto o `b2.ts` não está ligado. */
  b2: LigacaoB2 | null
  criarCliente(config: ConfigDoCliente): ClientePg
  lerSql(): { policySql: string; hashSql: string }
  /** Só para teste. */
  ensaiar?: typeof ensaiarLote
}

export interface SaidaDoEnsaio { codigo: 0 | 1 | 2; saida: string[]; erros?: string[] }

export const PERGUNTA_DO_ENDERECO = 'Cole o endereço do banco (pooler, porta 5432). Ele não aparece na tela.'
export const FRASE_DO_COFRE = 'a chave veio do cofre'
const SEM_URL = 'OBS_ARQUIVO_DB_URL não está definida. Ela é a conexão direta ao banco e não vem do .env.local.'
const SEM_CONEXAO = 'não foi possível conectar ao banco; nada foi gravado. Confira o endereço (pooler, porta 5432, senha com caracteres especiais codificados) e a rede, e rode de novo'

const recusado = (...saida: string[]): SaidaDoEnsaio => ({ codigo: 1, saida })

const SEM_CERTIFICADO = 'não consegui conferir o certificado do banco; nada foi gravado. Baixe o certificado no painel do Supabase (Project Settings, Database, SSL Configuration) e rode de novo com NODE_EXTRA_CA_CERTS=<arquivo baixado> na frente do comando'
const SEM_TLS = 'o banco não aceitou conexão cifrada; nada foi gravado. Confira se o endereço é o do pooler do Supabase'
const DE_CERTIFICADO = /CERT|SIGNATURE|ALTNAME|SELF_SIGNED/

const LOCAIS = new Set(['127.0.0.1', 'localhost', '[::1]'])

/**
 * Fora desta máquina a conexão é sempre cifrada e com o certificado conferido. Os `ssl*` do endereço saem porque o `pg`
 * os prefere ao `ssl` do cliente; `host`/`hostaddr` na consulta trocam o destino, e por isso nunca contam como local.
 */
function alvoDaConexao(url: string): Pick<ConfigDoCliente, 'connectionString' | 'ssl'> {
  const alvo = new URL(url)
  for (const p of [...alvo.searchParams.keys()]) {
    if (p.toLowerCase().startsWith('ssl') || p.toLowerCase() === 'uselibpqcompat') alvo.searchParams.delete(p)
  }
  const local = LOCAIS.has(alvo.hostname.toLowerCase()) && !alvo.searchParams.has('host') && !alvo.searchParams.has('hostaddr')
  return { connectionString: alvo.toString(), ssl: local ? false : { rejectUnauthorized: true } }
}

/** A mensagem é sempre nossa: a do `pg` pode trazer o endereço. */
class SemConexao extends Error {}

function porQueNaoConectou(erro: unknown): string {
  const e = erro as { code?: unknown; message?: unknown } | null
  if (typeof e?.code === 'string' && DE_CERTIFICADO.test(e.code)) return SEM_CERTIFICADO
  if (typeof e?.message === 'string' && e.message.includes('does not support SSL')) return SEM_TLS
  return SEM_CONEXAO
}

export function conectarCom(criar: (c: ConfigDoCliente) => ClientePg, url: string): () => Promise<ConexaoDoEnsaio> {
  return async () => {
    let cliente: ClientePg
    try {
      cliente = criar({ ...alvoDaConexao(url), connectionTimeoutMillis: 15_000, query_timeout: 90_000 })
      // sem ouvinte, a queda da conexão derruba o processo sem passar pelo `finally`
      cliente.on('error', () => undefined)
      await cliente.connect()
    } catch (erro) {
      throw new SemConexao(porQueNaoConectou(erro))
    }
    return {
      query: async (texto, valores) => ({ rows: (await cliente.query(texto, valores)).rows as Array<Record<string, unknown>> }),
      end: async () => { await cliente.end().catch(() => undefined) },
    }
  }
}

/** Ctrl-C, Ctrl-D ou entrada fechada devolvem vazio: a pergunta nunca fica sem resposta (o processo sairia com 0). */
export function perguntarNoTerminal(
  pergunta: string, oculto: boolean, entrada: NodeJS.ReadableStream = process.stdin, saida: NodeJS.WritableStream = process.stdout,
): Promise<string> {
  return new Promise(resolve => {
    let mudo = false
    const eco = new Writable({ write(pedaco, _e, pronto) { if (!mudo) saida.write(pedaco); pronto() } })
    const leitor = createInterface({ input: entrada, output: eco, terminal: true })
    let feito = false
    const terminar = (resposta: string): void => {
      if (feito) return
      feito = true
      leitor.close()
      if (oculto) saida.write('\n')
      resolve(resposta)
    }
    leitor.on('SIGINT', () => terminar(''))
    leitor.on('close', () => terminar(''))
    // `question` redesenha a linha: pergunta escrita por fora seria apagada. Oculta, ela sai antes e o eco é calado
    if (!oculto) { leitor.question(`${pergunta} `, terminar); return }
    saida.write(`${pergunta} `)
    mudo = true
    leitor.question('', terminar)
  })
}

const MOTIVO = { canal_removido: 'canal removido', expurgada: 'expurgada', perdida: 'perdida' }

/** As linhas do veredito; `sufixo` só entra nas tabelas que bateram. */
function linhasDoVeredito(v: VereditoDoEnsaio, mes: string, sufixo: string): string[] {
  return [
    ...v.tabelas.map(t => t.units === 0 ? `pulada: ${t.tabela} sem o que ensaiar; nada é registrado para ela`
      : t.diff === 0 && vereditoVerde(v) === true ? `conferido: ${t.tabela} ${mes} ${t.units} unidades, ${t.rows} linhas, 0 diferença${sufixo}`
      : `não bateu: ${t.tabela} ${mes} ${t.units} unidades, ${t.rows} linhas, ${t.diff} de diferença`),
    ...v.puladas.map(p => `pulada: ${p.tabela}, canal ${p.canal} (${MOTIVO[p.motivo]})`),
    ...v.problemas,
    ...(v.naoEB2 ? ['atenção: este remoto não é o B2; isto não prova a cópia'] : []),
  ]
}

async function resolverSite(conectar: () => Promise<ConexaoDoEnsaio>): Promise<{ site: string } | { erro: string }> {
  const sql = await conectar()
  try {
    const sites = (await sql.query('select distinct site_id from public.competitor_channels')).rows.map(l => String(l.site_id))
    if (sites.length === 1) return { site: sites[0]! }
    return { erro: sites.length === 0 ? 'nenhum site tem canal de concorrente' : `há ${sites.length} sites com canal de concorrente; avise o Claude` }
  } finally {
    await sql.end()
  }
}

async function ensaiarEGravar(p: PedidoDoComando, d: DepsDoEnsaioCli, b2: LigacaoB2, url: string, destino: string): Promise<SaidaDoEnsaio> {
  const conectar = conectarCom(d.criarCliente, url)
  const s = await resolverSite(conectar)
  if ('erro' in s) return recusado(s.erro, 'nada gravado')
  const r: ResultadoDoEnsaio = await (d.ensaiar ?? ensaiarLote)(
    { conectar, rclone: b2.rclone, conferirRemoto: b2.conferirRemoto, baixar: b2.baixar, remoto: p.remoto, destino, ...d.lerSql() },
    { site: s.site, classe: p.classe, mes: p.mes, semGravar: p.semGravar },
  )
  if (r.tipo === 'recusa') return recusado(r.frase, 'nada gravado')
  const verde = vereditoVerde(r)
  if (p.semGravar) {
    return { codigo: verde === true ? 0 : 1, saida: [...linhasDoVeredito(r, p.mes, ''), ...(verde === true ? [] : ['falhou']), 'nada gravado'] }
  }
  const g = await gravarEnsaio(conectar, { site: s.site, classe: p.classe, mes: p.mes, por: p.por }, r)
  if (g.tipo === 'nada') return recusado(...linhasDoVeredito(r, p.mes, ''), g.frase, 'nada gravado')
  if (g.tipo === 'incerto') return recusado(...linhasDoVeredito(r, p.mes, ''), ...g.frases)
  if (g.verde) return { codigo: 0, saida: linhasDoVeredito(r, p.mes, ', gravado') }
  return recusado(...linhasDoVeredito(r, p.mes, ''), 'falhou, registrado')
}

const UM_DIA_MS = 24 * 60 * 60_000

/** `SIGKILL` ou queda da máquina deixa arquivos decifrados no temporário: a execução seguinte os apaga. */
function varrerSobras(): void {
  let nomes: string[] = []
  try { nomes = readdirSync(tmpdir()) } catch { return }
  for (const nome of nomes.filter(n => n.startsWith('obs-ensaio-'))) {
    const pasta = join(tmpdir(), nome)
    try {
      if (Date.now() - statSync(pasta).mtimeMs > UM_DIA_MS) rmSync(pasta, { recursive: true, force: true })
    } catch { /* sumiu no meio, ou é de outro usuário: não impede o ensaio */ }
  }
}

export async function rodarEnsaio(p: PedidoDoComando, d: DepsDoEnsaioCli): Promise<SaidaDoEnsaio> {
  let url = d.url?.trim() ?? ''
  if (!d.ehTerminal) return url === '' ? { codigo: 2, saida: [], erros: [SEM_URL] } : recusado('o ensaio só se faz num terminal: a confirmação é digitada por você')
  if (d.b2 === null) return recusado('esta versão ainda não baixa do B2', 'nada gravado')
  if (url === '') url = (await d.perguntarOculto(PERGUNTA_DO_ENDERECO)).trim()
  // texto que não é endereço faria o `pg` conectar no padrão da máquina
  if (!/^postgres(ql)?:\/\/.+/.test(url)) return { codigo: 2, saida: [], erros: ['isso não é um endereço de banco (começa com postgresql://); nada foi feito'] }
  const digitado = (await d.perguntar(`Digite "${FRASE_DO_COFRE}" se a senha e o sal do remoto vieram do cofre:`)).trim()
  if (digitado !== FRASE_DO_COFRE) return recusado('a frase não confere', 'nada gravado')

  varrerSobras()
  const destino = mkdtempSync(join(tmpdir(), 'obs-ensaio-'))
  let liberar: () => void = () => undefined
  try {
    liberar = d.b2.protegerDestino(destino, p.semGravar ? 'interrompido; nada gravado'
      : `interrompido. Se já estava gravando, não sei se gravou; confira com: ${CONFERENCIA}`)
    return await ensaiarEGravar(p, d, d.b2, url, destino)
  } catch (erro) {
    // tudo o que grava está em `gravarEnsaio`, que não lança: o que chega aqui é anterior à escrita
    if (erro instanceof SemConexao) return recusado(erro.message)
    // só o código (`ENOSPC`, `42P01`): a mensagem pode trazer endereço ou caminho decifrado
    const codigo = (erro as { code?: unknown } | null)?.code
    const qual = typeof codigo === 'string' && /^[A-Z0-9_]{3,30}$/.test(codigo) ? ` (${codigo})` : ''
    return recusado(`o ensaio falhou antes de gravar; nada foi gravado; avise o Claude${qual}`)
  } finally {
    liberar()
    rmSync(destino, { recursive: true, force: true })
  }
}
