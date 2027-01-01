/**
 * L103 (ensaiar-restauracao), T7: os passos 7 e 8 do plano, a única escrita do comando. Uma transação em conexão nova:
 * confere que o mês é o mesmo que foi lido, atesta a cópia e registra o ensaio de cada tabela. Qualquer resposta que não
 * seja a esperada desfaz tudo; "gravado" só existe depois do `commit`. Só `node:`/relativo.
 */
import type { ConexaoDoEnsaio, ResultadoDoEnsaio } from './comando'

export type VereditoDoEnsaio = Extract<ResultadoDoEnsaio, { tipo: 'veredito' }>

/** `mes` é AAAA-MM; `por` é o e-mail de quem rodou. */
export interface PedidoDeGravacao { site: string; classe: string; mes: string; por: string }

export type Gravacao =
  | { tipo: 'gravado'; verde: boolean }
  | { tipo: 'nada'; frase: string }
  | { tipo: 'incerto'; frases: string[] }

const RODE_DE_NOVO = 'o mês mudou, rode de novo'
export const CONFERENCIA = 'select class,table_name,month,done_at,diff_rows from obs_archive_restores order by done_at desc limit 5'
const VEREDITO_INCOERENTE = 'o veredito do ensaio não fecha; avise o Claude'

class Desistir extends Error {}
const desistir = (frase: string): never => { throw new Desistir(frase) }

/** Verde é a ausência de qualquer sinal de falha, com pelo menos uma tabela ensaiada. Sinais que se contradizem não gravam. */
export function vereditoVerde(v: VereditoDoEnsaio): boolean | null {
  const ensaiadas = v.tabelas.filter(t => t.units > 0)
  if (ensaiadas.length === 0) return null
  if (!v.chaveNaoAutentica && v.itens.length === 0) return null
  const ruim = v.chaveNaoAutentica || v.itens.some(i => i.resultado !== 'ok')
  if (ensaiadas.some(t => (t.diff > 0) !== ruim)) return null
  return !ruim
}

async function escrever(sql: ConexaoDoEnsaio, p: PedidoDeGravacao, v: VereditoDoEnsaio, verde: boolean): Promise<void> {
  const um = async (texto: string, valores: unknown[]): Promise<unknown> => (await sql.query(texto, valores)).rows[0]?.r
  const dia1 = `${p.mes}-01`
  await sql.query('begin')
  await sql.query(`set local lock_timeout = '10s'`)
  await sql.query(`set local statement_timeout = '60s'`)
  const meses = (await sql.query(
    `select manifest_sha256 as manifesto, sealed_at is not null as selado, unsealed_at is not null as reaberto
       from public.obs_archive_months where site_id = $1 and class = $2 and month = $3::date order by table_name for update`,
    [p.site, p.classe, dia1])).rows
  if (meses.length === 0 || meses.some(m => m.manifesto !== v.manifestSha || m.selado !== true || m.reaberto !== false)) desistir(RODE_DE_NOVO)

  // chave que não autentica nada não atesta: não há o que dizer de arquivo nenhum
  if (v.itens.length > 0) {
    const a = await um('select public.obs_archive_attest_b2_dono($1, $2, $3::date, $4, $5::jsonb) as r',
      [p.site, p.classe, dia1, p.por, JSON.stringify(v.itens)]) as { ok?: unknown; faltam?: unknown } | undefined
    if (!a || typeof a.ok !== 'boolean' || !Array.isArray(a.faltam)) desistir('a atestação não respondeu o esperado; nada foi gravado')
    const temRuim = v.itens.some(i => i.resultado !== 'ok')
    // sem item ruim, só o `ok` sem falta vale; com item ruim, um `ok` seria o banco não ter visto a falha
    if (!temRuim && (a!.ok !== true || (a!.faltam as unknown[]).length > 0)) desistir(RODE_DE_NOVO)
    if (temRuim && a!.ok !== false) desistir('a atestação não respondeu o esperado; nada foi gravado')
  }

  for (const t of v.tabelas.filter(x => x.units > 0)) {
    const r = await um('select public.obs_archive_record_restore($1, $2, $3, $4::date, $5, $6::int, $7::bigint, $8::bigint, $9) as r',
      [p.site, p.classe, t.tabela, dia1, t.schemaFp, t.units, t.rows, verde ? 0 : t.diff, p.por]) as { status?: unknown; codigo?: unknown } | undefined
    if (r?.status !== 'ok') {
      const codigo = typeof r?.codigo === 'string' && /^[a-z_]+$/.test(r.codigo) ? r.codigo : 'sem resposta'
      desistir(`o banco recusou o registro de ${t.tabela} (${codigo}); nada foi gravado`)
    }
  }
}

export async function gravarEnsaio(
  conectar: () => Promise<ConexaoDoEnsaio>, pedido: PedidoDeGravacao, veredito: VereditoDoEnsaio,
): Promise<Gravacao> {
  const verde = vereditoVerde(veredito)
  if (verde === null) return { tipo: 'nada', frase: VEREDITO_INCOERENTE }
  let sql: ConexaoDoEnsaio
  try {
    sql = await conectar()
  } catch {
    return { tipo: 'nada', frase: 'não foi possível conectar ao banco para gravar; nada foi gravado' }
  }
  try {
    try {
      await escrever(sql, pedido, veredito, verde)
    } catch (erro) {
      await sql.query('rollback').catch(() => undefined)
      if (erro instanceof Desistir) return { tipo: 'nada', frase: erro.message }
      // a mensagem do pg nunca vai para a tela
      const codigo = (erro as { code?: unknown } | null)?.code
      // 40P01: impasse; 55P03: a trava de 10 s estourou
      return {
        tipo: 'nada',
        frase: codigo === '40P01' ? 'o banco estava ocupado com este mês; nada foi gravado, rode de novo'
          : codigo === '55P03' ? 'outra rotina está segurando este mês (a forja ou uma saída); nada foi gravado, rode de novo em alguns minutos'
          : 'o banco falhou na gravação; nada foi gravado',
      }
    }
    try {
      await sql.query('commit')
    } catch {
      return { tipo: 'incerto', frases: ['não sei se gravou', `confira com: ${CONFERENCIA}`] }
    }
    return { tipo: 'gravado', verde }
  } finally {
    await sql.end().catch(() => undefined)
  }
}
