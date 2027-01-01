// apps/web/test/integration/obs-arquivo-ensaio.test.ts
// @vitest-environment node
/**
 * L103 T7: o ensaio contra o banco real, sem dublê de SQL. Só o B2 e o terminal são dublês: o B2 responde que nenhum arquivo
 * existe, e o que se prova é o vermelho gravado nas tabelas. Tudo numa transação desfeita no fim: as transações do comando
 * viram pontos de salvamento da transação do teste.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { Client } from 'pg'
import { randomUUID, createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { skipIfNoLocalDb, dbUrlDoTeste } from '../helpers/db-skip'
import { travarDdl } from '../helpers/ddl-testes'
import { apagarCanais } from '../helpers/limpa-cena'
import { escalar, q1, semearCanal, semearDiaria } from '../helpers/m3b'
import { exportarUnidade } from '@/lib/youtube/observatorio/arquivo/exportar'
import { serializarResumo, type LinhasDoResumo } from '@/lib/youtube/observatorio/arquivo-mensal/resumo'
import { montarManifesto, type LinhasDoManifesto } from '@/lib/youtube/observatorio/arquivo-mensal/manifesto-mensal'
import { FRASE_DO_COFRE, rodarEnsaio, type ClientePg, type LigacaoB2 } from '@/lib/youtube/observatorio/arquivo/ensaio/cli'
import { lerSqlDoEnsaio } from '@/lib/youtube/observatorio/arquivo/ensaio/policy'

const PG_URL = dbUrlDoTeste()
const RAIZ = resolve(__dirname, '../../../..')
const MES = '2026-10-01'
const DAILY = 'competitor_video_daily'
const EARLY = 'competitor_video_early'
const sha = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex')

interface Lida { columns: Array<{ nome: string }>; rows: Array<Array<string | null>>; row_count: string; control_sum: string | null; hash_conteudo: string; schema_fp: string; first_key: unknown; last_key: unknown }
interface Gravada { arquivo_id: string | null }
interface Item { arquivo_id: string; sha256: string; bytes: number; linhas: number | null; soma: string | null }

describe.skipIf(skipIfNoLocalDb())('L103 T7: ensaio com todos os arquivos ausentes', () => {
  let c: Client
  beforeAll(async () => { c = new Client({ connectionString: PG_URL }); await c.connect() })
  afterAll(async () => { await c?.end() })

  const agora = (ts: string): Promise<unknown> => c.query(`select set_config('obs_archive.agora', $1, true)`, [ts])
  const receber = async (site: string, itens: Item[]): Promise<void> => { await c.query(`select public.obs_archive_receive($1, $2::jsonb)`, [site, JSON.stringify(itens)]) }

  /** Grava e recebe uma unidade da série pelo mesmo caminho da rota; vazia não tem arquivo. */
  async function unidade(site: string, tabela: string, canal: string): Promise<void> {
    const todas: Array<Array<string | null>> = []
    let primeira: Lida | null = null
    for (let off = 0; ; off += 1000) {
      const p = (await c.query(`select * from public.obs_archive_read_unit($1, 'serie', $2, $3, $4::date, $5, 1000)`, [site, tabela, canal, MES, off])).rows[0] as Lida
      primeira ??= p
      todas.push(...p.rows)
      if (off + 1000 >= Number(p.row_count)) break
    }
    const l = primeira!
    const n = Number(l.row_count)
    const exp = await exportarUnidade({ ler: async () => ({ colunas: l.columns.map(x => x.nome), linhas: todas, contagem: n, soma: l.control_sum }) }, null,
      { tabela, canal, de: MES, ate: MES, rotulo: 'x', colunasDeOrdem: null })
    const payload = { classe: 'serie', tabela, canal, mes: MES, row_count: n, control_sum: l.control_sum, hash_conteudo: l.hash_conteudo, schema_fp: l.schema_fp,
      sha256_bytes: n ? exp.sha256 : '', csv_sha256: n ? exp.csvSha256 : '', file_bytes: n ? exp.bytes : 0, partes: 1, min_key: l.first_key, max_key: l.last_key }
    const r = (await c.query(`select public.obs_archive_record($1, 'unidade', $2::jsonb) as r`, [site, JSON.stringify(payload)])).rows[0].r as Gravada
    if (n > 0) await receber(site, [{ arquivo_id: r.arquivo_id!, sha256: exp.sha256, bytes: exp.bytes, linhas: n, soma: l.control_sum }])
  }

  /** Um site com um canal e o mês de série de outubro selado, com tudo recebido. */
  async function mesSelado(): Promise<string> {
    const a = await semearCanal(c, { site: randomUUID(), videos: 2 })
    await semearDiaria(c, a.videos, MES, 31)
    // o comando exige um só site com canal; num banco recém-criado isto não apaga nada
    await apagarCanais(c, 'site_id <> $1', [a.site])
    for (const t of [DAILY, EARLY]) await unidade(a.site, t, a.canal)
    const linhas = (await c.query(`select public.obs_archive_summary_rows($1, 'serie', $2, $3::date) as r`, [a.site, a.canal, MES])).rows[0].r as LinhasDoResumo
    const s = serializarResumo(linhas)
    const por = (p: string) => s.arquivos.find(x => x.papel === p)
    const payload = { classe: 'serie', canal: a.canal, mes: MES, vazio: s.vazio, unit_hashes: s.unit_hashes,
      canal_sha256: por('canal')?.sha256 ?? null, canal_bytes: por('canal')?.bytes ?? null, canal_rows: por('canal')?.linhas ?? null,
      video_sha256: por('video')?.sha256 ?? null, video_bytes: por('video')?.bytes ?? null, video_rows: por('video')?.linhas ?? null }
    const r = (await c.query(`select public.obs_archive_record($1, 'resumo', $2::jsonb) as r`, [a.site, JSON.stringify(payload)])).rows[0].r as Gravada
    if (!s.vazio) await receber(a.site, s.arquivos.map(x => ({ arquivo_id: `${r.arquivo_id}:${x.papel}`, sha256: x.sha256, bytes: x.bytes, linhas: x.linhas, soma: null })))
    const rows = (await c.query(`select public.obs_archive_manifest_rows($1, 'serie', $2::date) as r`, [a.site, MES])).rows[0].r as LinhasDoManifesto
    const m = montarManifesto(rows, a.site)
    await c.query(`select public.obs_archive_record_manifest($1, 'serie', $2::date, $3, $4, $5, $6, $7)`, [a.site, MES, rows.versao, sha(m.json), m.json.length, sha(m.lista), m.lista.length])
    const base = `m:serie:2026-10:v${rows.versao}`
    await receber(a.site, [{ arquivo_id: `${base}:json`, sha256: sha(m.json), bytes: m.json.length, linhas: null, soma: null },
      { arquivo_id: `${base}:sha256`, sha256: sha(m.lista), bytes: m.lista.length, linhas: null, soma: null }])
    return a.site
  }

  /** A conexão do teste vestida de cliente novo: `begin`/`commit`/`rollback` do comando viram pontos de salvamento. */
  function mesmaConexao(): ClientePg {
    return {
      connect: async () => undefined,
      query: async (texto, valores) => {
        const t = texto.trim()
        if (/^begin\b/i.test(t)) return c.query('savepoint ensaio')
        if (t === 'commit') return c.query('release savepoint ensaio')
        if (t === 'rollback') { await c.query('rollback to savepoint ensaio'); return c.query('release savepoint ensaio') }
        return c.query(texto, valores)
      },
      end: async () => undefined,
      on: () => undefined,
    }
  }

  const tudoAusente: LigacaoB2 = {
    rclone: { executar: async () => ({ codigo: 0, saida: '', erro: '' }) },
    conferirRemoto: async () => ({ ok: true }),
    baixar: async (_r, _remoto, arquivos) => ({ ok: [], ausentes: arquivos.map(a => a.id), estragados: [], naoAutentica: [] }),
    protegerDestino: () => () => undefined,
  }

  it('grava o vermelho: retirada pelo dono, ensaio com diferença na diária, early pulada, saída 1, portão recusa', async () => {
    await c.query('begin')
    try {
      await c.query('select pg_advisory_xact_lock(7339001)')
      await travarDdl(c)
      await c.query(`select set_config('obs_archive.hoje', '2026-11-28', true)`)
      await agora('2026-11-29 12:00-03')
      const site = await mesSelado()
      // o recibo grava a hora real (`now()`), não a do relógio de teste: 72 h depois dela a ausência já conta
      await agora(new Date(Date.now() + 72 * 3_600_000).toISOString())

      const r = await rodarEnsaio(
        { classe: 'serie', mes: '2026-10', por: 'dono@t.test', remoto: 'arq:', semGravar: false },
        { url: PG_URL, ehTerminal: true, b2: tudoAusente, perguntar: async () => FRASE_DO_COFRE, perguntarOculto: async () => PG_URL,
          criarCliente: mesmaConexao, lerSql: () => lerSqlDoEnsaio(RAIZ) },
      )

      expect(r.saida.join('\n')).toContain('falhou, registrado')
      expect(r.codigo).toBe(1)
      expect(r.saida.join('\n')).toContain(`pulada: ${EARLY} sem o que ensaiar`)
      const m = await q1(c, `select b2_withdrawn_via, b2_withdrawn_at is not null as retirado, b2_dono_ok_at
                               from public.obs_archive_months where site_id = $1 and class = 'serie' and table_name = $2 and month = $3::date`, [site, DAILY, MES])
      expect(m).toEqual({ b2_withdrawn_via: 'dono', retirado: true, b2_dono_ok_at: null })
      expect(await q1(c, `select table_name, units_checked, diff_rows::int as diff, done_by from public.obs_archive_restores where site_id = $1`, [site]))
        .toEqual({ table_name: DAILY, units_checked: 1, diff: 62, done_by: 'dono@t.test' })
      expect(await escalar(c, `select count(*)::int from public.obs_archive_restores where site_id = $1`, [site])).toBe(1)
      // o portão depois da gravação real: a retirada cai na condição 6 e a diferença, na 7
      const faltas = await escalar<Array<{ codigo: string; motivo?: string; mes?: string }>>(c,
        `select public.obs_archive_gate($1, 'serie', $2, $3::date, null, 'clique', null, array[6,7], true)`, [site, DAILY, MES])
      expect(faltas).toMatchObject([{ codigo: 'b2_sem_atestacao', motivo: 'retirada' }, { codigo: 'restauracao_falhou', mes: MES }])
    } finally { await c.query('rollback') }
  }, 120_000)
})
