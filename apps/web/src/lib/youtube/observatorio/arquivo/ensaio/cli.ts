/**
 * L103 (ensaiar-restauracao), T7: a borda do subcomando. Terminal, endereço do banco, frase do cofre, pasta temporária,
 * núcleo (T6), gravação e saída. O B2 chega por injeção (`LigacaoB2`); o cliente do banco, por `criarCliente`.
 * O endereço do banco e a mensagem de erro do `pg` nunca vão para a saída. Só `node:`/relativo.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { ensaiarLote, type ConexaoDoEnsaio, type ResultadoDoEnsaio } from './comando'
import { gravarEnsaio, vereditoVerde, type VereditoDoEnsaio } from './gravar'
import type { Baixar, ConferirRemoto, Rclone } from './tipos'

export interface LigacaoB2 {
  rclone: Rclone
  conferirRemoto: ConferirRemoto
  baixar: Baixar
  /** Apaga a pasta no sinal e na saída; devolve quem desliga os ouvintes. */
  protegerDestino(pasta: string): () => void
}

export interface PedidoDoComando { classe: string; mes: string; por: string; remoto: string; semGravar: boolean }

/** O pedaço do `pg.Client` que a borda usa. */
export interface ClientePg {
  connect(): Promise<unknown>
  query(texto: string, valores?: unknown[]): Promise<{ rows: unknown[] }>
  end(): Promise<unknown>
  on(evento: 'error', ouvinte: (erro: Error) => void): unknown
}
export interface ConfigDoCliente { connectionString: string; connectionTimeoutMillis: number; query_timeout: number }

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
const SEM_CONEXAO = 'não foi possível conectar ao banco; nada foi gravado'

const recusado = (...saida: string[]): SaidaDoEnsaio => ({ codigo: 1, saida })

class SemConexao extends Error {}

export function conectarCom(criar: (c: ConfigDoCliente) => ClientePg, url: string): () => Promise<ConexaoDoEnsaio> {
  return async () => {
    let cliente: ClientePg
    try {
      cliente = criar({ connectionString: url, connectionTimeoutMillis: 15_000, query_timeout: 90_000 })
      // sem ouvinte, a queda da conexão derruba o processo sem passar pelo `finally`
      cliente.on('error', () => undefined)
      await cliente.connect()
    } catch {
      throw new SemConexao()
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
    saida.write(`${pergunta} `)
    mudo = oculto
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

export async function rodarEnsaio(p: PedidoDoComando, d: DepsDoEnsaioCli): Promise<SaidaDoEnsaio> {
  let url = d.url?.trim() ?? ''
  if (!d.ehTerminal) return url === '' ? { codigo: 2, saida: [], erros: [SEM_URL] } : recusado('o ensaio só se faz num terminal: a confirmação é digitada por você')
  if (d.b2 === null) return recusado('esta versão ainda não baixa do B2', 'nada gravado')
  if (url === '') url = (await d.perguntarOculto(PERGUNTA_DO_ENDERECO)).trim()
  // texto que não é endereço faria o `pg` conectar no padrão da máquina
  if (!/^postgres(ql)?:\/\/.+/.test(url)) return { codigo: 2, saida: [], erros: ['isso não é um endereço de banco (começa com postgresql://); nada foi feito'] }
  const digitado = (await d.perguntar(`Digite "${FRASE_DO_COFRE}" se a senha e o sal do remoto vieram do cofre:`)).trim()
  if (digitado !== FRASE_DO_COFRE) return recusado('a frase não confere', 'nada gravado')

  const destino = mkdtempSync(join(tmpdir(), 'obs-ensaio-'))
  let liberar: () => void = () => undefined
  try {
    liberar = d.b2.protegerDestino(destino)
    return await ensaiarEGravar(p, d, d.b2, url, destino)
  } catch (erro) {
    // tudo o que grava está em `gravarEnsaio`, que não lança: o que chega aqui é anterior à escrita
    return recusado(erro instanceof SemConexao ? SEM_CONEXAO : 'o ensaio falhou antes de gravar; nada foi gravado')
  } finally {
    liberar()
    rmSync(destino, { recursive: true, force: true })
  }
}
