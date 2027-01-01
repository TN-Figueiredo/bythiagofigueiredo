/**
 * L103 (ensaiar-restauracao), T6: o núcleo do ensaio, do registro da produção ao veredito (passos 1 a 6 do plano).
 * NÃO escreve em produção: lê dentro de uma transação `read only`, fecha a conexão antes do download e devolve a recusa
 * ou o veredito; quem grava é a T7. Ausência de dado nunca vira `ok`: ou é recusa, ou é diferença, ou é erro lançado.
 * Só `node:`/relativo (o `tsx` da raiz importa este módulo).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { abrirLeitura, fechar, type ClienteSql } from '../sessao'
import { ArquivoRecusado, conferirSha, juntarPartes, lerArquivo, type ArquivoLido } from './arquivo'
import { abrirDescartavel, LinhaRecusada, type BancoDescartavel, type Coluna } from './banco'
import type { ArquivoRemoto, Baixar, ConferirRemoto, Rclone } from './tipos'

export interface ConexaoDoEnsaio extends ClienteSql { end(): Promise<void> }

export interface DependenciasDoEnsaio {
  conectar(): Promise<ConexaoDoEnsaio>
  rclone: Rclone
  remoto: string
  conferirRemoto: ConferirRemoto
  baixar: Baixar
  /** Pasta temporária vazia; quem a cria é quem a apaga. */
  destino: string
  policySql: string
  hashSql: string
  abrir?: typeof abrirDescartavel
}

/** `mes` é AAAA-MM. `semGravar` aceita um remoto que não é o B2. */
export interface PedidoDeEnsaio { site: string; classe: string; mes: string; semGravar?: boolean }

export interface ItemDoVeredito { arquivo_id: string; resultado: 'ok' | 'divergente' | 'ausente' }
export interface TabelaDoVeredito { tabela: string; units: number; rows: number; diff: number; schemaFp: string }
export interface UnidadePulada { tabela: string; canal: string; motivo: 'canal_removido' | 'expurgada' | 'perdida' }

export type ResultadoDoEnsaio =
  | { tipo: 'recusa'; frase: string }
  | {
    tipo: 'veredito'
    /** Vazio quando a chave não autentica nada: nesse caso não se atesta. */
    itens: ItemDoVeredito[]
    /** Todas as tabelas da classe; `units` 0 = tabela sem o que ensaiar (não grava). */
    tabelas: TabelaDoVeredito[]
    /** O remoto ensaiado não é o B2 (só com `semGravar`). */
    naoEB2?: true
    chaveNaoAutentica: boolean
    manifestSha: string
    puladas: UnidadePulada[]
    problemas: string[]
  }

const CLASSES = ['horaria', 'serie']
const MUDANDO = 'o registro está no meio de uma mudança'

class Recusa extends Error {}
const recusar = (frase: string): never => { throw new Recusa(frase) }
/** O registro se contradiz: não é uma mudança em andamento, e esperar não resolve. */
const naoFecha = (motivo: string): never => recusar(`o registro da cópia não fecha: ${motivo}. Nada foi gravado; avise o Claude.`)

interface Unidade { id: string; tabela: string; canal: string; versao: number; linhas: string; soma: string | null; hash: string; fp: string; partes: number }
interface Arquivo extends ArquivoRemoto {
  tipo: string; tabela: string | null; canal: string | null; versao: number
  recebido: boolean; recente: boolean; depoisDe: string | null; sha: string
}
interface Tabela { tabela: string; colunas: Coluna[]; pk: string[] }
interface Registro { manifestSha: string; tabelas: Tabela[]; unidades: Unidade[]; puladas: UnidadePulada[]; arquivos: Arquivo[] }

/** Passo 2: tudo o que se lê da produção, num só retrato. Toda falta aqui é recusa. */
async function lerRegistro(sql: ClienteSql, site: string, classe: string, mes: string): Promise<Registro> {
  const linhas = async <T>(texto: string, valores: unknown[]): Promise<T[]> => (await sql.query(texto, valores)).rows as T[]
  const chave = [site, classe, mes]

  const meses = await linhas<{ selado: boolean; reaberto: boolean; linhas: string | null; manifesto: string | null }>(
    `select sealed_at is not null as selado, unsealed_at is not null as reaberto, rows_total::text as linhas, manifest_sha256 as manifesto
       from public.obs_archive_months where site_id = $1 and class = $2 and month = $3::date`, chave)
  if (meses.length === 0) recusar('o mês não tem registro; escolha outro mês')
  if (meses.some(m => m.reaberto)) recusar('o mês foi reaberto; escolha outro mês')
  if (meses.some(m => !m.selado)) recusar('o mês ainda não está selado; escolha outro mês')
  if (meses.every(m => Number(m.linhas ?? 0) === 0)) recusar('o mês não tem linhas; escolha outro mês')
  const manifestSha = meses[0]!.manifesto
  if (manifestSha === null || meses.some(m => m.manifesto !== manifestSha)) recusar(MUDANDO)

  const correntes = await linhas<Unidade & { removido: boolean; expurgada: boolean; perdida: boolean }>(
    `select u.id::text as id, u.table_name as tabela, u.channel_ref as canal, u.version::int as versao, u.row_count::text as linhas,
            u.control_sum::text as soma, u.hash_conteudo as hash, u.schema_fp as fp, u.parts::int as partes,
            (public.obs_archive_channel_is_removed($1::uuid, u.channel_ref) ->> 'removido')::boolean as removido,
            u.purged_at is not null as expurgada, u.lost_at is not null as perdida
       from public.obs_archive_current_units($1::uuid, $2, $3::date) u where u.row_count > 0
      order by u.table_name, u.channel_ref`, chave)
  const unidades: Unidade[] = []
  const puladas: UnidadePulada[] = []
  for (const u of correntes) {
    const motivo = u.expurgada ? 'expurgada' : u.perdida ? 'perdida' : u.removido !== false ? 'canal_removido' : null
    if (motivo === null) unidades.push(u)
    else puladas.push({ tabela: u.tabela, canal: u.canal, motivo })
  }
  if (unidades.length === 0) {
    const n = (m: UnidadePulada['motivo']) => puladas.filter(p => p.motivo === m).length
    recusar(`nada a ensaiar neste mês: ${n('canal_removido')} unidade(s) de canal removido, ${n('expurgada')} expurgada(s), ${n('perdida')} perdida(s)`)
  }

  const listados = await linhas<Omit<Arquivo, 'sha'>>(
    `select f.arquivo_id as id, f.tipo, f.filho, f.caminho, f.table_name as tabela, f.channel_ref as canal, f.version::int as versao,
            f.received_at is not null as recebido,
            coalesce(f.received_at >= public.obs_archive_agora() - interval '48 hours', false) as recente,
            to_char((f.received_at + interval '48 hours') at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') as "depoisDe"
       from public.obs_archive_month_files($1::uuid, $2, $3::date) f order by f.arquivo_id`, chave)
  if (!listados.some(f => f.tipo === 'manifesto')) recusar(MUDANDO)
  for (const u of unidades) {
    const dela = listados.filter(f => f.tabela === u.tabela && f.canal === u.canal)
    if (dela.length === 0 || dela.some(f => f.versao !== u.versao || f.id.split(':')[1] !== u.id)) recusar(MUDANDO)
    if (dela.length !== u.partes) naoFecha(`${u.tabela}, canal ${u.canal} tem ${dela.length} arquivos e o registro diz ${u.partes}`)
  }
  // o inverso: arquivo de tabela sem unidade esperada receberia `ok` só pelo sha, sem carga. O de canal removido é o previsto.
  const sobra = listados.find(f => f.tabela !== null
    && !unidades.some(u => u.tabela === f.tabela && u.canal === f.canal)
    && !puladas.some(p => p.tabela === f.tabela && p.canal === f.canal && p.motivo === 'canal_removido'))
  if (sobra) naoFecha(`há arquivo sem unidade correspondente (${sobra.caminho})`)
  const semRecibo = listados.find(f => !f.recebido)
  if (semRecibo) recusar(`o site ainda não registrou o recebimento de ${semRecibo.caminho}`)

  const politica = await linhas<{ tabela: string; fp: string | null }>(
    `select p.table_name as tabela, public.obs_archive_schema_fp(pg_catalog.to_regclass('public.' || pg_catalog.quote_ident(p.table_name))) as fp
       from public.obs_archive_policy() p where p.class = $1 order by p.table_name`, [classe])
  for (const u of unidades) {
    const atual = politica.find(p => p.tabela === u.tabela)?.fp
    if (!atual || u.fp !== atual) recusar('o formato mudou desde a cópia')
  }

  const esperados = await linhas<{ id: string; sha: string | null }>(
    `select distinct f.id, i.exp_sha as sha from unnest($2::text[]) f(id)
      cross join lateral public.obs_archive_b2_file_info($1::uuid, f.id) i`, [site, listados.map(f => f.id)])
  const shas = new Map<string, Array<string | null>>()
  for (const e of esperados) shas.set(e.id, [...(shas.get(e.id) ?? []), e.sha])
  // o arquivo que a consulta não devolveu é recusa, como o de sha nulo ou ambíguo: nunca sai da lista
  const arquivos: Arquivo[] = listados.map(f => {
    const dele = shas.get(f.id)
    const sha = dele?.length === 1 ? dele[0] : null
    return sha ? { ...f, sha } : recusar(MUDANDO)
  })

  const tabelas: Tabela[] = []
  for (const { tabela } of politica) {
    const colunas = await linhas<Coluna>(
      `select a.attname as nome, pg_catalog.format_type(a.atttypid, a.atttypmod) as tipo, not a.attnotnull as nulo
         from pg_catalog.pg_attribute a
        where a.attrelid = pg_catalog.to_regclass('public.' || pg_catalog.quote_ident($1)) and a.attnum > 0 and not a.attisdropped
        order by a.attnum`, [tabela])
    const pk = await linhas<{ nome: string }>(
      `select a.attname as nome from pg_catalog.pg_index i
        cross join lateral unnest(i.indkey) with ordinality k(attnum, ord)
         join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
        where i.indrelid = pg_catalog.to_regclass('public.' || pg_catalog.quote_ident($1)) and i.indisprimary
        order by k.ord`, [tabela])
    if (colunas.length === 0 || pk.length === 0) recusar(`a tabela ${tabela} não está no catálogo, ou não tem chave primária`)
    tabelas.push({ tabela, colunas, pk: pk.map(c => c.nome) })
  }
  return { manifestSha: manifestSha!, tabelas, unidades, puladas, arquivos }
}

async function ler(deps: DependenciasDoEnsaio, site: string, classe: string, mes: string): Promise<Registro> {
  const conexao = await deps.conectar()
  try {
    await abrirLeitura(conexao)
    const registro = await lerRegistro(conexao, site, classe, mes)
    await fechar(conexao, 'rollback')
    return registro
  } finally {
    // encerrar a conexão desfaz a transação que um erro tenha deixado aberta
    await conexao.end()
  }
}

/** O erro de carga é do arquivo (valor, chave, vídeo em dois canais) e não do motor. */
const doArquivo = (erro: unknown): boolean =>
  erro instanceof LinhaRecusada || /^2[23]/.test(String((erro as { code?: unknown } | null)?.code ?? ''))

/** Passo 5, uma unidade: falso se o que o arquivo recarrega não é o que o registro diz. */
async function unidadeConfere(
  banco: BancoDescartavel, colunas: Coluna[], u: Unidade, partes: ArquivoLido[], site: string, classe: string, mes: string,
): Promise<boolean> {
  let lido: ArquivoLido
  try {
    lido = juntarPartes(partes, u.partes)
  } catch (erro) {
    if (erro instanceof ArquivoRecusado) return false
    throw erro
  }
  if (lido.colunas.length !== colunas.length || lido.colunas.some((c, i) => c !== colunas[i]!.nome)) return false
  try {
    await banco.carregar({ site, canal: u.canal }, lido.linhas)
  } catch (erro) {
    if (doArquivo(erro)) return false
    throw erro
  }
  const conf = await banco.conferir(site, classe, u.canal, mes)
  // o hash só olha o mês e o canal: a linha a mais fora deles aparece na contagem do arquivo
  return lido.linhas.length === Number(conf.linhas) && conf.linhas === u.linhas && conf.soma === u.soma && conf.hash === u.hash
}

export async function ensaiarLote(deps: DependenciasDoEnsaio, pedido: PedidoDeEnsaio): Promise<ResultadoDoEnsaio> {
  try {
    return await ensaiar(deps, pedido)
  } catch (erro) {
    if (erro instanceof Recusa) return { tipo: 'recusa', frase: erro.message }
    throw erro
  }
}

async function ensaiar(deps: DependenciasDoEnsaio, { site, classe, mes, semGravar }: PedidoDeEnsaio): Promise<ResultadoDoEnsaio> {
  if (!CLASSES.includes(classe)) recusar(`a classe ${classe} não tem ensaio; use horaria ou serie`)
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) recusar('o mês é AAAA-MM')
  const dia1 = `${mes}-01`

  // passo 1
  const remoto = await deps.conferirRemoto(deps.rclone, deps.remoto)
  if (!remoto.ok) {
    if (remoto.motivo === 'sem_config') {
      recusar('falha de acesso: não consegui ler a configuração do remoto. Rode "rclone version" e "rclone listremotes" (deve mostrar arq: e b2arq:); se faltar, refaça a parte "Uma vez" da seção C3 do runbook')
    }
    if (!semGravar) recusar('este remoto não é o B2')
  }

  // passo 2 (a conexão fecha antes do download)
  const { manifestSha, tabelas, unidades, puladas, arquivos } = await ler(deps, site, classe, dia1)

  // passo 3
  const baixados = await deps.baixar(deps.rclone, deps.remoto, arquivos.map(({ id, filho, caminho }) => ({ id, filho, caminho })), deps.destino)
  if ('falha' in baixados) {
    return recusar(baixados.falha === 'nada_no_remoto'
      ? `o remoto não mostra nenhuma pasta do arquivo: o bucket ou a pasta do remoto está errado, ou a cópia sumiu do B2. Não apague nada do banco; confira com "rclone lsf ${deps.remoto} --max-depth 1" (deve mostrar numerico/ e texto/) e avise o Claude se não mostrar`
      : `falha de acesso ao baixar. Rode "rclone lsf ${deps.remoto} --max-depth 1" (deve mostrar numerico/ e texto/): se der erro, é a rede ou a chave do B2; se mostrar, confira o espaço em disco e rode de novo`)
  }
  const estado = new Map<string, keyof typeof baixados>()
  for (const lista of ['ok', 'ausentes', 'estragados', 'naoAutentica'] as const) {
    for (const id of baixados[lista]) {
      if (estado.has(id)) throw new Error('o download classificou um arquivo duas vezes')
      estado.set(id, lista)
    }
  }
  if (estado.size !== arquivos.length || arquivos.some(f => !estado.has(f.id))) {
    throw new Error('o download não classificou exatamente os arquivos pedidos')
  }
  const cedo = arquivos.find(f => estado.get(f.id) === 'ausentes' && f.recente)
  if (cedo) recusar(`a cópia ainda não chegou ao B2; rode depois de ${cedo.depoisDe} (${cedo.caminho})`)
  const chaveNaoAutentica = baixados.naoAutentica.length > 0 && baixados.ok.length === 0 && baixados.estragados.length === 0

  // passo 4: o sha de cada arquivo. Falha ao LER um arquivo baixado sobe como erro: nunca é `ausente`.
  const problemas: string[] = []
  const resultado = new Map<string, ItemDoVeredito['resultado']>()
  const bytes = new Map<string, Uint8Array>()
  const ruim = (f: Arquivo, r: 'divergente' | 'ausente', frase: string): void => {
    if (resultado.has(f.id)) return
    resultado.set(f.id, r)
    // com a chave errada, o que não autentica não está provado estragado: a frase da chave já o cobre
    if (chaveNaoAutentica && estado.get(f.id) === 'naoAutentica') return
    problemas.push(`${frase}: ${f.caminho}`)
  }
  for (const f of arquivos) {
    const e = estado.get(f.id)!
    if (e === 'ausentes') ruim(f, 'ausente', 'arquivo ausente')
    else if (e !== 'ok') ruim(f, 'divergente', 'arquivo estragado')
    else {
      const b = readFileSync(join(deps.destino, f.filho, f.caminho))
      try {
        conferirSha(b, f.sha)
        bytes.set(f.id, b)
      } catch (erro) {
        if (!(erro instanceof ArquivoRecusado)) throw erro
        ruim(f, 'divergente', 'o sha256 não é o do registro')
      }
    }
  }

  // passo 5: um descartável por tabela da classe (o schema_fp sai dele mesmo sem carga nenhuma)
  const abrir = deps.abrir ?? abrirDescartavel
  const divergentes = new Set<Unidade>()
  const fps = new Map<string, string>()
  for (const t of tabelas) {
    const banco = await abrir({ tabela: t.tabela, colunas: t.colunas, pk: t.pk, policySql: deps.policySql, hashSql: deps.hashSql })
    try {
      fps.set(t.tabela, banco.schemaFp())
      for (const u of unidades.filter(x => x.tabela === t.tabela)) {
        const dela = arquivos.filter(f => f.tabela === u.tabela && f.canal === u.canal)
        const partes: ArquivoLido[] = []
        for (const f of dela) {
          const b = bytes.get(f.id)
          if (b === undefined || resultado.has(f.id)) continue
          try {
            partes.push(lerArquivo(b))
          } catch (erro) {
            if (!(erro instanceof ArquivoRecusado)) throw erro
            ruim(f, 'divergente', 'arquivo estragado')
          }
        }
        if (dela.some(f => resultado.has(f.id))) divergentes.add(u)
        else if (!(await unidadeConfere(banco, t.colunas, u, partes, site, classe, dia1))) {
          divergentes.add(u)
          for (const f of dela) resultado.set(f.id, 'divergente')
          problemas.push(`não bate com o registro: ${u.tabela}, canal ${u.canal}`)
        }
      }
    } finally {
      await banco.fechar()
    }
  }

  // passo 6
  const vermelho = chaveNaoAutentica || resultado.size > 0 || divergentes.size > 0
  const soma = (us: Unidade[]): number => us.reduce((n, u) => n + Number(u.linhas), 0)
  return {
    tipo: 'veredito',
    itens: chaveNaoAutentica ? [] : arquivos.map(f => ({ arquivo_id: f.id, resultado: resultado.get(f.id) ?? 'ok' })),
    tabelas: tabelas.map(t => {
      const esperadas = unidades.filter(u => u.tabela === t.tabela)
      const linhas = soma(esperadas)
      const diff = !vermelho || esperadas.length === 0 ? 0
        : chaveNaoAutentica ? linhas : Math.max(1, soma(esperadas.filter(u => divergentes.has(u))))
      return { tabela: t.tabela, units: esperadas.length, rows: linhas, diff, schemaFp: fps.get(t.tabela)! }
    }),
    chaveNaoAutentica,
    manifestSha,
    puladas,
    // só o `--sem-gravar` chega aqui com remoto que não é o B2
    ...(remoto.ok ? {} : { naoEB2: true as const }),
    // os ausentes não dependem da senha: a frase da chave vem na frente, sem apagar essa lista
    problemas: chaveNaoAutentica ? ['nenhum arquivo autentica: confira a senha e o sal do cofre', ...problemas] : problemas,
  }
}
