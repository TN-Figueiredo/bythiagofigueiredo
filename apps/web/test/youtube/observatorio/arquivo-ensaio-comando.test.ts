// @vitest-environment node
/**
 * L103 T6: o núcleo do ensaio. O dublê de SQL é um PGlite com as tabelas e funções REAIS recortadas da M3b (as consultas do
 * comando rodam de verdade); o do rclone é um download que escreve os arquivos na pasta. O descartável é o PGlite real.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll, afterEach } from 'vitest'
import { execFileSync, spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { PGlite } from '@electric-sql/pglite'
import { linhaCsv } from '@/lib/youtube/observatorio/arquivo/csv'
import { baixar, conferirRemoto, protegerDestino, rcloneReal } from '@/lib/youtube/observatorio/arquivo/ensaio/b2'
import { abrirDescartavel } from '@/lib/youtube/observatorio/arquivo/ensaio/banco'
import { FRASE_DO_COFRE, rodarEnsaio, type ClientePg, type LigacaoB2 } from '@/lib/youtube/observatorio/arquivo/ensaio/cli'
import { ensaiarLote, type DependenciasDoEnsaio, type ResultadoDoEnsaio } from '@/lib/youtube/observatorio/arquivo/ensaio/comando'
import type { ArquivoRemoto, Baixados } from '@/lib/youtube/observatorio/arquivo/ensaio/tipos'
import { hashSql, policySql } from '../../helpers/ensaio'
import { M3B_SQL } from '../../helpers/m3b'

const SITE = '00000000-0000-4000-8000-000000000001'
const CANAL = '00000000-0000-4000-8000-00000000000a'
const OUTRO = '00000000-0000-4000-8000-00000000000b'
const V1 = '10000000-0000-4000-8000-000000000001'
const V2 = '20000000-0000-4000-8000-000000000002'
const MES = '2026-10'
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex')
const MANIFESTO = sha('manifesto.json')

type Linha = Array<string | null>
const COLUNAS = {
  competitor_video_daily: ['video_id', 'snap_date', 'views'],
  competitor_video_early: ['video_id', 'taken_at', 'views'],
} as const
type Tabela = keyof typeof COLUNAS

const trecho = (re: RegExp): string => {
  const m = M3B_SQL().match(re)
  if (!m) throw new Error(`não achei na M3b: ${re}`)
  return m[0]
}
const tabelaDaM3b = (n: string) => trecho(new RegExp(`create table if not exists public\\.${n} \\([\\s\\S]*?\\n\\);`))
const funcaoDaM3b = (n: string) => trecho(new RegExp(`create or replace function public\\.${n}\\([\\s\\S]*?\\$\\$;|create or replace function public\\.${n}\\([\\s\\S]*?end \\$\\$;`))

let prod: PGlite
let destino: string
/** caminho no remoto -> bytes */
let b2: Map<string, Buffer>

beforeAll(async () => {
  prod = new PGlite()
  await prod.exec(`
    create table public.competitor_channels (id uuid primary key, site_id uuid not null);
    create table public.competitor_video_daily (video_id uuid not null, snap_date date not null, views bigint not null, primary key (video_id, snap_date));
    create table public.competitor_video_early (video_id uuid not null, taken_at timestamptz not null, views bigint not null, primary key (video_id, taken_at));
  `)
  for (const t of ['units', 'unit_parts', 'months', 'summaries', 'b2_files', 'channel_removals']) await prod.exec(tabelaDaM3b(`obs_archive_${t}`))
  for (const f of ['policy', 'schema_fp', 'agora', 'current_units', 'month_files', 'b2_file_info', 'channel_is_removed']) {
    await prod.exec(funcaoDaM3b(`obs_archive_${f}`))
  }
}, 120_000)
afterAll(async () => { await prod.close() })
beforeEach(async () => {
  destino = mkdtempSync(join(tmpdir(), 'ensaio-cmd-'))
  b2 = new Map()
  await prod.exec(`truncate public.competitor_channels, public.obs_archive_units, public.obs_archive_unit_parts, public.obs_archive_months,
    public.obs_archive_summaries, public.obs_archive_b2_files, public.obs_archive_channel_removals`)
})
afterEach(() => { rmSync(destino, { recursive: true, force: true }) })

const csv = (colunas: readonly string[], linhas: Linha[]) => gzipSync([colunas as Linha, ...linhas].map(linhaCsv).join('\n') + '\n')
const hashDe = (linhas: Linha[]) => sha(linhas.map(l => '[' + l.map(v => (v === null ? 'null' : JSON.stringify(v))).join(', ') + ']').join('\n'))
const linhaDe = (t: Tabela, video: string, views: string, dia = '05'): Linha =>
  [video, t === 'competitor_video_daily' ? `2026-10-${dia}` : `2026-10-${dia} 13:00:00+00`, views]
const fpDe = async (t: string) => (await prod.query<{ fp: string }>(`select public.obs_archive_schema_fp($1::text::regclass) as fp`, [`public.${t}`])).rows[0]!.fp

interface Unidade { id: string; caminho: string; canal: string; tabela: Tabela }
/** Grava a unidade no registro e no B2. `registro` são as linhas que a produção hasheou; `arquivo`, as que foram para o B2. */
async function unidade(tabela: Tabela, o: { canal?: string; registro?: Linha[]; arquivo?: Linha[]; fp?: string; cabecalho?: string[] } = {}): Promise<Unidade> {
  const canal = o.canal ?? CANAL
  const registro = o.registro ?? [linhaDe(tabela, canal === CANAL ? V1 : V2, '10')]
  const bytes = csv(o.cabecalho ?? COLUNAS[tabela], o.arquivo ?? registro)
  const id = randomUUID()
  await prod.query(`insert into public.competitor_channels (id, site_id) values ($1, $2) on conflict do nothing`, [canal, SITE])
  await prod.query(
    `insert into public.obs_archive_units (id, site_id, class, table_name, channel_ref, month, version, row_count, control_sum, hash_conteudo, schema_fp, sha256_bytes, received_at)
     values ($1, $2, 'serie', $3, $4, '2026-10-01', 1, $5, $6, $7, $8, $9, now() - interval '72 hours')`,
    [id, SITE, tabela, canal, registro.length, String(registro.reduce((n, l) => n + Number(l[2]), 0)), hashDe(registro), o.fp ?? await fpDe(tabela), sha(bytes)])
  const caminho = `serie/canais/${canal}/${tabela}/${MES}.v1.csv.gz`
  b2.set(caminho, bytes)
  return { id: `u:${id}`, caminho, canal, tabela }
}

/** Os meses selados, o resumo do canal e o manifesto. */
async function selar(): Promise<{ resumo: string[]; manifesto: string[] }> {
  for (const t of Object.keys(COLUNAS)) {
    await prod.query(
      `insert into public.obs_archive_months (site_id, class, table_name, month, rows_total, manifest_version, manifest_sha256, manifest_list_sha256, manifest_received_at, sealed_at)
       values ($1, 'serie', $2, '2026-10-01', 1, 1, $3, $4, now() - interval '72 hours', now())`,
      [SITE, t, MANIFESTO, sha('manifesto.sha256')])
  }
  const sid = randomUUID()
  await prod.query(
    `insert into public.obs_archive_summaries (id, site_id, class, channel_ref, month, version, empty, canal_sha256, video_sha256, unit_hashes, received_at)
     values ($1, $2, 'serie', $3, '2026-10-01', 1, false, $4, $5, '{}', now() - interval '72 hours')`,
    [sid, SITE, CANAL, sha('canal'), sha('video')])
  b2.set(`serie/canais/${CANAL}/resumo/${MES}.v1.canal.csv.gz`, Buffer.from('canal'))
  b2.set(`serie/canais/${CANAL}/resumo/${MES}.v1.video.csv.gz`, Buffer.from('video'))
  b2.set(`serie/manifestos/${MES}.v1.json`, Buffer.from('manifesto.json'))
  b2.set(`serie/manifestos/${MES}.v1.sha256`, Buffer.from('manifesto.sha256'))
  return {
    resumo: [`s:${sid}:canal`, `s:${sid}:video`],
    manifesto: [`m:serie:${MES}:v1:json`, `m:serie:${MES}:v1:sha256`],
  }
}

async function cenario(o: Partial<Record<Tabela, Parameters<typeof unidade>[1]>> = {}) {
  const daily = await unidade('competitor_video_daily', o.competitor_video_daily)
  const early = await unidade('competitor_video_early', o.competitor_video_early)
  return { daily, early, ...await selar() }
}

type Destino = 'ausentes' | 'estragados' | 'naoAutentica'
interface Opcoes { falhar?: (a: ArquivoRemoto) => Destino | null; deps?: Partial<DependenciasDoEnsaio>; semGravar?: boolean; classe?: string }

let ordem: string[]
let pedidos: ArquivoRemoto[]
let consultas: string[]
async function rodar(o: Opcoes = {}): Promise<ResultadoDoEnsaio> {
  ordem = []
  pedidos = []
  consultas = []
  const deps: DependenciasDoEnsaio = {
    conectar: async () => ({
      query: (t, v) => { consultas.push(t); return prod.query<Record<string, unknown>>(t, v) },
      end: async () => { ordem.push('fim-sql'); await prod.query('rollback') },
    }),
    rclone: { executar: async () => { throw new Error('o núcleo não chama o rclone direto') } },
    remoto: 'arq:',
    conferirRemoto: async () => ({ ok: true }),
    baixar: async (_r, _n, arquivos, pasta): Promise<Baixados> => {
      ordem.push('baixar')
      pedidos = arquivos
      const r = { ok: [] as string[], ausentes: [] as string[], estragados: [] as string[], naoAutentica: [] as string[] }
      for (const a of arquivos) {
        const falha = o.falhar?.(a) ?? (b2.has(a.caminho) ? null : 'ausentes')
        if (falha) { r[falha].push(a.id); continue }
        const local = join(pasta, a.filho, a.caminho)
        mkdirSync(dirname(local), { recursive: true })
        writeFileSync(local, b2.get(a.caminho)!)
        r.ok.push(a.id)
      }
      return r
    },
    destino,
    policySql: policySql(),
    hashSql: hashSql(),
    ...o.deps,
  }
  return ensaiarLote(deps, { site: SITE, classe: o.classe ?? 'serie', mes: MES, semGravar: o.semGravar })
}

function veredito(r: ResultadoDoEnsaio) {
  if (r.tipo !== 'veredito') throw new Error(`recusou: ${r.frase}`)
  return r
}
const frase = (r: ResultadoDoEnsaio) => (r.tipo === 'recusa' ? r.frase : 'deu veredito')
const item = (r: ResultadoDoEnsaio, id: string) => veredito(r).itens.find(i => i.arquivo_id === id)?.resultado
const diffs = (r: ResultadoDoEnsaio) => veredito(r).tabelas.map(t => t.diff)

describe('ensaio: o lote que bate', { timeout: 120_000 }, () => {
  it('serie com 2 tabelas, resumo e manifesto: os itens cobrem tudo e nada diverge', async () => {
    const c = await cenario()
    const r = veredito(await rodar())
    expect(r.itens.map(i => i.arquivo_id).sort()).toEqual([c.daily.id, c.early.id, ...c.resumo, ...c.manifesto].sort())
    expect(r.itens.every(i => i.resultado === 'ok')).toBe(true)
    expect(r.tabelas).toEqual([
      { tabela: 'competitor_video_daily', units: 1, rows: 1, diff: 0, schemaFp: await fpDe('competitor_video_daily') },
      { tabela: 'competitor_video_early', units: 1, rows: 1, diff: 0, schemaFp: await fpDe('competitor_video_early') },
    ])
    expect([r.chaveNaoAutentica, r.manifestSha, r.puladas, r.problemas]).toEqual([false, MANIFESTO, [], []])
    // a conexão fecha antes do download
    expect(ordem).toEqual(['fim-sql', 'baixar'])
    // a produção só é lida dentro de uma transação `read only`
    expect(consultas[0]).toMatch(/^begin\b.*\bread only\b/i)
    // o sha de todos os arquivos vem numa ida só
    expect(consultas.filter(q => q.includes('obs_archive_b2_file_info'))).toHaveLength(1)
  })

  it('unidade em duas partes: confere junta; com partes a menos ou a mais que o registro diz, recusa', async () => {
    const linhas = [linhaDe('competitor_video_daily', V1, '1', '05'), linhaDe('competitor_video_daily', V1, '2', '06')]
    const c = await cenario({ competitor_video_daily: { registro: linhas } })
    const uid = c.daily.id.slice(2)
    await prod.query(`update public.obs_archive_units set parts = 2 where id = $1`, [uid])
    for (const [i, l] of linhas.entries()) {
      const bytes = csv(COLUNAS.competitor_video_daily, [l])
      await prod.query(
        `insert into public.obs_archive_unit_parts (unit_id, part, sha256_bytes, csv_sha256, file_bytes, row_count, row_offset, received_at)
         values ($1, $2, $3, $3, 1, 1, $4, now() - interval '72 hours')`, [uid, i + 1, sha(bytes), i])
      b2.set(`serie/canais/${CANAL}/competitor_video_daily/${MES}.v1.p0${i + 1}.csv.gz`, bytes)
    }
    expect(diffs(await rodar())).toEqual([0, 0])
    await prod.query(`delete from public.obs_archive_unit_parts where unit_id = $1 and part = 2`, [uid])
    const naoFecha = (n: number, m: number) =>
      `o registro da cópia não fecha: competitor_video_daily, canal ${CANAL} tem ${n} arquivos e o registro diz ${m}. Nada foi gravado; avise o Claude.`
    expect(frase(await rodar())).toBe(naoFecha(1, 2))
    expect(ordem).not.toContain('baixar')
    await prod.query(
      `insert into public.obs_archive_unit_parts (unit_id, part, sha256_bytes, csv_sha256, file_bytes, row_count, row_offset, received_at)
       select $1, n, $2, $2, 1, 1, n - 1, now() - interval '72 hours' from generate_series(2, 3) n`, [uid, sha('x')])
    expect(frase(await rodar())).toBe(naoFecha(3, 2))
    expect(ordem).not.toContain('baixar')
  })
})

describe('ensaio: diferença vira vermelho', { timeout: 120_000 }, () => {
  async function esperaDivergente(o: Parameters<typeof cenario>[0]) {
    const c = await cenario(o)
    const r = await rodar()
    expect(item(r, c.daily.id)).toBe('divergente')
    expect(item(r, c.early.id)).toBe('ok')
    expect(veredito(r).problemas).toEqual([`não bate com o registro: competitor_video_daily, canal ${CANAL}`])
    // qualquer item ruim pinta todas as tabelas, no mínimo 1
    expect(diffs(r)).toEqual([1, 1])
  }
  const base = linhaDe('competitor_video_daily', V1, '10')

  it('linha a mais de outro mês (o hash e a contagem do mês batem)', async () => {
    await esperaDivergente({ competitor_video_daily: { arquivo: [base, [V1, '2026-11-05', '99']] } })
  })
  it('conteúdo trocado, com sha igual ao registro', async () => {
    await esperaDivergente({ competitor_video_daily: { arquivo: [linhaDe('competitor_video_daily', V1, '11')] } })
  })
  it('cabeçalho diferente do catálogo', async () => {
    await esperaDivergente({ competitor_video_daily: { cabecalho: ['video_id', 'snap_date', 'likes'] } })
  })
  it('valor que não cabe no tipo', async () => {
    await esperaDivergente({ competitor_video_daily: { arquivo: [[V1, '2026-10-05', 'muitas']] } })
  })
  it('chave repetida', async () => {
    await esperaDivergente({ competitor_video_daily: { arquivo: [base, base] } })
  })

  it('vídeo em outro canal: só a unidade recusada diverge e a seguinte é conferida', async () => {
    const a = await unidade('competitor_video_daily')
    const b = await unidade('competitor_video_daily', { canal: OUTRO, registro: [linhaDe('competitor_video_daily', V1, '7', '06')] })
    const early = await unidade('competitor_video_early')
    await selar()
    const r = await rodar()
    expect([item(r, a.id), item(r, b.id), item(r, early.id)]).toEqual(['ok', 'divergente', 'ok'])
    expect(diffs(r)).toEqual([1, 1])
  })

  it('erro do motor na carga aborta sem veredito', async () => {
    await cenario()
    const abrir: typeof abrirDescartavel = async e => {
      const b = await abrirDescartavel(e)
      return { ...b, carregar: async () => { throw Object.assign(new Error('relation does not exist'), { code: '42P01' }) } }
    }
    await expect(rodar({ deps: { abrir } })).rejects.toThrow('relation does not exist')
  })

  it('sha de um resumo trocado', async () => {
    const c = await cenario()
    b2.set(`serie/canais/${CANAL}/resumo/${MES}.v1.video.csv.gz`, Buffer.from('outro'))
    const r = await rodar()
    expect(item(r, c.resumo[1]!)).toBe('divergente')
    expect(item(r, c.daily.id)).toBe('ok')
    expect(diffs(r)).toEqual([1, 1])
  })

  it('arquivo ausente recebido há 72 h é `ausente`', async () => {
    const c = await cenario()
    b2.delete(c.early.caminho)
    const r = await rodar()
    expect(item(r, c.early.id)).toBe('ausente')
    expect(veredito(r).problemas).toEqual([`arquivo ausente: ${c.early.caminho}`])
    expect(diffs(r)).toEqual([1, 1])
  })

  it('arquivo estragado, ou só parte sem autenticar, é `divergente`', async () => {
    const c = await cenario()
    for (const falha of ['estragados', 'naoAutentica'] as const) {
      const r = await rodar({ falhar: a => (a.id === c.daily.id ? falha : null) })
      expect(item(r, c.daily.id), falha).toBe('divergente')
      expect(veredito(r).chaveNaoAutentica).toBe(false)
      expect(veredito(r).problemas, falha).toEqual([`arquivo estragado: ${c.daily.caminho}`])
    }
  })

  it('nenhum arquivo autentica: sem itens, vermelho com as linhas do mês e o schema_fp presente', async () => {
    const linhas = [linhaDe('competitor_video_daily', V1, '1', '05'), linhaDe('competitor_video_daily', V1, '2', '06')]
    await cenario({ competitor_video_daily: { registro: linhas } })
    const r = veredito(await rodar({ falhar: () => 'naoAutentica' }))
    expect(r.chaveNaoAutentica).toBe(true)
    expect(r.itens).toEqual([])
    expect(r.tabelas.map(t => [t.diff, t.schemaFp.length])).toEqual([[2, 64], [1, 64]])
  })

  it('chave errada com ausentes: sem itens, só os ausentes nomeados depois da frase da chave', async () => {
    const c = await cenario()
    b2.delete(c.early.caminho)
    const r = veredito(await rodar({ falhar: a => (a.id === c.early.id ? null : 'naoAutentica') }))
    expect(r.chaveNaoAutentica).toBe(true)
    expect(r.itens).toEqual([])
    expect(r.problemas).toEqual(['nenhum arquivo autentica: confira a senha e o sal do cofre', `arquivo ausente: ${c.early.caminho}`])
  })

  it('sem `ok`, mas com um estragado: não é a chave; os itens saem', async () => {
    const c = await cenario()
    const r = veredito(await rodar({ falhar: a => (a.id === c.daily.id ? 'estragados' : 'naoAutentica') }))
    expect(r.chaveNaoAutentica).toBe(false)
    expect(r.itens.map(i => i.resultado)).toEqual(Array(6).fill('divergente'))
    expect(r.problemas).toHaveLength(6)
    expect(r.problemas.every(p => p.startsWith('arquivo estragado: '))).toBe(true)
  })

  it('todos ausentes: vermelho em tudo, com item `ausente` por arquivo', async () => {
    await cenario()
    const r = veredito(await rodar({ falhar: () => 'ausentes' }))
    expect(r.itens.map(i => i.resultado)).toEqual(Array(6).fill('ausente'))
    expect(diffs(r)).toEqual([1, 1])
  })

  it('arquivo dado como baixado e que não está na pasta aborta; nunca vira `ausente`', async () => {
    await cenario()
    const baixar: DependenciasDoEnsaio['baixar'] = async (_r, _n, arquivos) =>
      ({ ok: arquivos.map(a => a.id), ausentes: [], estragados: [], naoAutentica: [] })
    await expect(rodar({ deps: { baixar } })).rejects.toThrow(/ENOENT/)
  })

  it('arquivo que o download não classificou aborta', async () => {
    await cenario()
    const baixar: DependenciasDoEnsaio['baixar'] = async () => ({ ok: [], ausentes: [], estragados: [], naoAutentica: [] })
    await expect(rodar({ deps: { baixar } })).rejects.toThrow(/classificou/)
  })
})

describe('ensaio: o que falta vira recusa', { timeout: 120_000 }, () => {
  const semDownload = async (esperada: RegExp | string, o: Opcoes = {}) => {
    expect(frase(await rodar(o))).toMatch(esperada)
    expect(ordem).not.toContain('baixar')
  }
  const mudar = (sql: string) => prod.exec(sql)

  it('classe sem ensaio', async () => { await semDownload(/não tem ensaio/, { classe: 'texto' }) })
  it('mês sem registro', async () => { await semDownload(/não tem registro/) })
  it.each([
    ['não selado', `sealed_at = null`, /não está selado/],
    ['reaberto', `unsealed_at = now()`, /reaberto/],
    ['sem linhas', `rows_total = 0`, /não tem linhas/],
    ['sem manifesto', `manifest_sha256 = null`, /meio de uma mudança/],
    ['manifesto sem recibo', `manifest_received_at = null`, /não registrou o recebimento de serie\/manifestos\//],
  ])('mês %s', async (_n, set, esperada) => {
    await cenario()
    await mudar(`update public.obs_archive_months set ${set}`)
    await semDownload(esperada)
  })

  it('unidade com schema_fp antigo: o formato mudou desde a cópia', async () => {
    await cenario({ competitor_video_early: { fp: sha('antigo') } })
    await semDownload('o formato mudou desde a cópia')
  })

  it('versão corrente diferente da listada', async () => {
    await cenario()
    await mudar(`insert into public.obs_archive_units (site_id, class, table_name, channel_ref, month, version, row_count, hash_conteudo, schema_fp, sha256_bytes)
      select site_id, class, table_name, channel_ref, month, 2, row_count, hash_conteudo, schema_fp, sha256_bytes
        from public.obs_archive_units where table_name = 'competitor_video_daily'`)
    await semDownload(/meio de uma mudança/)
  })

  it('arquivo listado de uma versão que o registro já trocou por uma vazia: o registro não fecha', async () => {
    const c = await cenario()
    await mudar(`insert into public.obs_archive_units (site_id, class, table_name, channel_ref, month, version, row_count, hash_conteudo, schema_fp, sha256_bytes)
      select site_id, class, table_name, channel_ref, month, 2, 0, hash_conteudo, schema_fp, null
        from public.obs_archive_units where table_name = 'competitor_video_early'`)
    await semDownload(`o registro da cópia não fecha: há arquivo sem unidade correspondente (${c.early.caminho}). Nada foi gravado; avise o Claude.`)
  })

  it('arquivo listado de unidade cuja versão corrente se perdeu: só o canal removido é sobra prevista', async () => {
    const c = await cenario()
    await mudar(`insert into public.obs_archive_units (site_id, class, table_name, channel_ref, month, version, row_count, hash_conteudo, schema_fp, sha256_bytes, lost_at, lost_by, lost_reason)
      select site_id, class, table_name, channel_ref, month, 2, row_count, hash_conteudo, schema_fp, sha256_bytes, now(), 'teste', 'nunca_recebida'
        from public.obs_archive_units where table_name = 'competitor_video_early'`)
    await semDownload(`há arquivo sem unidade correspondente (${c.early.caminho})`)
  })

  it('exp_sha ausente', async () => {
    await cenario()
    await mudar(`update public.obs_archive_summaries set video_sha256 = null; update public.obs_archive_months set manifest_list_sha256 = null`)
    await semDownload(/meio de uma mudança/)
  })

  it('conjunto esperado vazio: diz quantas e por quê', async () => {
    await cenario()
    await mudar(`delete from public.competitor_channels`)
    await semDownload(/2 unidade\(s\) de canal removido, 0 expurgada\(s\), 0 perdida\(s\)/)
  })

  it('canal removido numa tabela: pulada, só o sha conferido, e a tabela sai com units 0', async () => {
    const c = await cenario({ competitor_video_early: { canal: OUTRO, arquivo: [linhaDe('competitor_video_early', V2, '999')] } })
    await prod.query(`delete from public.competitor_channels where id = $1`, [OUTRO])
    const r = veredito(await rodar())
    expect(item(r, c.early.id)).toBe('ok')
    expect(r.puladas).toEqual([{ tabela: 'competitor_video_early', canal: OUTRO, motivo: 'canal_removido' }])
    expect(r.tabelas.map(t => [t.units, t.rows, t.diff])).toEqual([[1, 1, 0], [0, 0, 0]])
  })

  it.each([
    ['perdida', `lost_at = now(), lost_by = 'teste', lost_reason = 'ausente_nas_e_b2'`],
    ['expurgada', `purged_at = now(), purged_by = gen_random_uuid(), purge_ref = 'teste'`],
  ])('unidade %s: pulada, e a tabela sai com units 0', async (motivo, set) => {
    await cenario()
    await mudar(`update public.obs_archive_units set ${set} where table_name = 'competitor_video_early'`)
    const r = veredito(await rodar())
    expect(r.puladas).toEqual([{ tabela: 'competitor_video_early', canal: CANAL, motivo }])
    expect(r.tabelas.map(t => [t.units, t.rows, t.diff])).toEqual([[1, 1, 0], [0, 0, 0]])
  })

  it.each([
    ['não devolve', () => []],
    ['devolve com dois valores', (l: Record<string, unknown>) => [l, { ...l, sha: sha('outro') }]],
  ])('arquivo que a consulta do sha %s: recusa, não some do lote', async (_n, trocar) => {
    const c = await cenario()
    const conectar: DependenciasDoEnsaio['conectar'] = async () => ({
      query: async (t, v) => {
        const r = await prod.query<Record<string, unknown>>(t, v)
        return t.includes('obs_archive_b2_file_info') ? { ...r, rows: r.rows.flatMap(l => (l.id === c.daily.id ? trocar(l) : [l])) } : r
      },
      end: async () => { await prod.query('rollback') },
    })
    await semDownload(/meio de uma mudança/, { deps: { conectar } })
  })

  it('remoto que não é o B2: recusa; com semGravar segue; sem configuração recusa mesmo assim', async () => {
    await cenario()
    const conferirRemoto = (motivo: 'nao_e_b2' | 'sem_config') => ({ conferirRemoto: async () => ({ ok: false as const, motivo }) })
    await semDownload('este remoto não é o B2', { deps: conferirRemoto('nao_e_b2') })
    expect(veredito(await rodar({ deps: conferirRemoto('nao_e_b2'), semGravar: true })).naoEB2).toBe(true)
    expect(veredito(await rodar({ semGravar: true })).naoEB2).toBeUndefined()
    await semDownload(/^falha de acesso: não consegui ler a configuração do remoto\. Rode "rclone version" e "rclone listremotes"/,
      { deps: conferirRemoto('sem_config'), semGravar: true })
  })

  it('falha de acesso no download', async () => {
    await cenario()
    const falha = async (f: 'sem_acesso' | 'nada_no_remoto') => frase(await rodar({ deps: { baixar: async () => ({ falha: f }) } }))
    expect(await falha('sem_acesso')).toMatch(/^falha de acesso ao baixar\. Rode "rclone lsf arq: --max-depth 1"/)
    expect(await falha('nada_no_remoto')).toMatch(/^o remoto não mostra nenhuma pasta do arquivo.*Não apague nada do banco.*"rclone lsf arq: --max-depth 1"/)
  })

  it('arquivo fora do B2 recebido há 1 h: recusa o mês inteiro; há 49 h já é `ausente`', async () => {
    const c = await cenario()
    b2.delete(c.daily.caminho)
    await mudar(`update public.obs_archive_units set received_at = now() - interval '1 hour' where table_name = 'competitor_video_daily'`)
    expect(frase(await rodar())).toMatch(/ainda não chegou ao B2; rode depois de \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/)
    expect(pedidos).toHaveLength(6)
    await mudar(`update public.obs_archive_units set received_at = now() - interval '49 hours' where table_name = 'competitor_video_daily'`)
    expect(item(await rodar(), c.daily.id)).toBe('ausente')
  })
})

const temRclone = (() => {
  try { execFileSync('rclone', ['version'], { stdio: 'ignore' }); return true } catch { return false }
})()

/**
 * A junção T5 + T7: borda, núcleo, gravação e `baixar` de verdade, com o `rclone` de verdade sobre um `crypt` local
 * (config e senha temporários). Dublês: as duas funções SQL de escrita e, fora da recusa, o `conferirRemoto` (o real
 * recusa pasta local).
 */
describe.skipIf(!temRclone)('ensaio de ponta a ponta com o baixar por rclone', { timeout: 120_000 }, () => {
  let base: string
  let rclone: ReturnType<typeof rcloneReal>
  let chamadas: string[]
  let escritas: Array<{ t: string; v: unknown[] }>
  let pastaDoEnsaio: string

  beforeAll(async () => {
    base = mkdtempSync(join(tmpdir(), 'ensaio-junto-'))
    rclone = rcloneReal({ argumentos: ['--config', join(base, 'rclone.conf')] })
    const criar = await rclone.executar(['config', 'create', 't', 'crypt', `remote=${join(base, 'cofre')}`, 'filename_encryption=off',
      'directory_name_encryption=false', `password=${randomBytes(24).toString('hex')}`, `password2=${randomBytes(24).toString('hex')}`, '--obscure'])
    expect(criar.codigo).toBe(0)
  }, 60_000)
  afterAll(() => { rmSync(base, { recursive: true, force: true }) })

  /** O mês selado, cifrado no `crypt` local no desenho `<filho>/<caminho>`. */
  async function mes() {
    rmSync(join(base, 'cofre'), { recursive: true, force: true })
    rmSync(join(base, 'claro'), { recursive: true, force: true })
    const c = await cenario()
    await rodar() // só para saber o filho de cada caminho
    for (const a of pedidos) {
      mkdirSync(dirname(join(base, 'claro', a.filho, a.caminho)), { recursive: true })
      writeFileSync(join(base, 'claro', a.filho, a.caminho), b2.get(a.caminho)!)
    }
    expect((await rclone.executar(['copy', join(base, 'claro'), 't:'])).codigo).toBe(0)
    const cifrado = (id: string): string => {
      const a = pedidos.find(x => x.id === id)!
      return join(base, 'cofre', a.filho, `${a.caminho}.bin`)
    }
    return { ...c, cifrado, filhos: [...new Set(pedidos.map(a => a.filho))] }
  }

  type Executar = ReturnType<typeof rcloneReal>['executar']
  async function ensaiar(remoto = 't:', conferir: LigacaoB2['conferirRemoto'] = async () => ({ ok: true }), executar?: Executar) {
    chamadas = []
    escritas = []
    const cliente = (): ClientePg => ({
      connect: async () => undefined,
      query: async (t, v) => {
        if (/obs_archive_(attest_b2_dono|record_restore)/.test(t)) {
          escritas.push({ t, v: v! })
          if (t.includes('record_restore')) return { rows: [{ r: { status: 'ok' } }] }
          return { rows: [{ r: { ok: !/ausente|divergente/.test(String(v![4])), faltam: [] } }] }
        }
        return prod.query<Record<string, unknown>>(t, v)
      },
      end: async () => { await prod.query('rollback') },
      on: () => undefined,
    })
    const r = await rodarEnsaio({ classe: 'serie', mes: MES, por: 'a@b.co', remoto, semGravar: false }, {
      url: 'postgresql://ninguem@banco.invalid:5432/x', ehTerminal: true,
      b2: {
        rclone: { executar: args => { chamadas.push(args[0]!); return (executar ?? rclone.executar)(args) } },
        conferirRemoto: conferir, baixar, protegerDestino: p => { pastaDoEnsaio = p; return protegerDestino(p) },
      },
      perguntar: async () => FRASE_DO_COFRE, perguntarOculto: async () => '',
      criarCliente: cliente, lerSql: () => ({ policySql: policySql(), hashSql: hashSql() }),
    })
    return { ...r, texto: r.saida.join('\n') }
  }
  const itens = () => JSON.parse(String(escritas[0]!.v[4])) as Array<{ arquivo_id: string; resultado: string }>
  /** `[tabela, diferença]` de cada registro de ensaio pedido. */
  const restores = () => escritas.slice(1).map(e => [e.v[2], e.v[7]])

  it('verde: baixa, decifra, confere e grava; a pasta some', async () => {
    await mes()
    const r = await ensaiar()
    expect(r.texto).toContain(', gravado')
    expect(r.codigo).toBe(0)
    expect(itens().map(i => i.resultado)).toEqual(Array(6).fill('ok'))
    expect(restores()).toEqual([['competitor_video_daily', 0], ['competitor_video_early', 0]])
    expect(chamadas).toContain('copy')
    expect(existsSync(pastaDoEnsaio)).toBe(false)
  })

  it.each([
    ['estragado', 'divergente', 'arquivo estragado', (p: string) => writeFileSync(p, 'x'.repeat(64))],
    ['ausente', 'ausente', 'arquivo ausente', (p: string) => rmSync(p)],
  ] as const)('vermelho por arquivo %s: o item e a diferença vão para a gravação', async (_n, resultado, frase, mexer) => {
    const m = await mes()
    mexer(m.cifrado(m.daily.id))
    const r = await ensaiar()
    expect(r.texto).toContain(`${frase}: ${m.daily.caminho}`)
    expect(r.texto).toContain('falhou, registrado')
    expect(r.codigo).toBe(1)
    expect(itens().filter(i => i.resultado !== 'ok')).toEqual([{ arquivo_id: m.daily.id, resultado }])
    expect(restores()).toEqual([['competitor_video_daily', 1], ['competitor_video_early', 1]])
    expect(existsSync(pastaDoEnsaio)).toBe(false)
  })

  it('pastas existem, arquivos não: todos ausentes é vermelho, nunca verde', async () => {
    const m = await mes()
    for (const f of m.filhos) mkdirSync(join(base, 'cofre', 'errado', f), { recursive: true })
    const r = await ensaiar('t:errado')
    expect(r.codigo).toBe(1)
    expect(r.texto).not.toContain('conferido:')
    expect(itens().map(i => i.resultado)).toEqual(Array(6).fill('ausente'))
    expect(restores()).toEqual([['competitor_video_daily', 1], ['competitor_video_early', 1]])
  })

  /** Como num bucket: a listagem dos arquivos sai vazia com código 0; `raiz` responde pela listagem das pastas. */
  const bucket = (raiz: { codigo: number; saida: string }): Executar => async args =>
    (args.includes('--dirs-only') ? { ...raiz, erro: '' } : { codigo: 0, saida: '', erro: '' })

  it.each([
    ['sem as pastas pedidas', { codigo: 0, saida: '' }, /o remoto não mostra nenhuma pasta do arquivo/],
    ['que não se deixa listar', { codigo: 1, saida: '' }, /falha de acesso ao baixar/],
  ])('nenhum arquivo e uma raiz %s: recusa e não grava', async (_n, raiz, frase) => {
    await mes()
    const r = await ensaiar('t:', undefined, bucket(raiz))
    expect(r.codigo).toBe(1)
    expect(r.texto).toMatch(frase)
    expect(r.texto).toContain('nada gravado')
    expect(escritas).toEqual([])
  })

  it('nenhum arquivo e uma raiz com as pastas pedidas: grava o vermelho', async () => {
    await mes()
    const r = await ensaiar('t:', undefined, bucket({ codigo: 0, saida: 'numerico/\ntexto/\n' }))
    expect(r.codigo).toBe(1)
    expect(r.texto).toContain('falhou, registrado')
    expect(itens().map(i => i.resultado)).toEqual(Array(6).fill('ausente'))
    expect(restores()).toEqual([['competitor_video_daily', 1], ['competitor_video_early', 1]])
  })

  it('prefixo que não existe: falha de acesso e nada é gravado', async () => {
    await mes()
    const r = await ensaiar('t:nao-ha')
    expect(r.codigo).toBe(1)
    expect(r.texto).toMatch(/^falha de acesso ao baixar\. Rode "rclone lsf t:nao-ha --max-depth 1".*\nnada gravado$/)
    expect(escritas).toEqual([])
  })

  it('remoto que não é o B2: o conferirRemoto real recusa antes de baixar', async () => {
    await mes()
    const r = await ensaiar('t:', conferirRemoto)
    expect([r.codigo, r.texto]).toEqual([1, 'este remoto não é o B2\nnada gravado'])
    expect([...new Set(chamadas)]).toEqual(['config'])
    expect(escritas).toEqual([])
    expect(existsSync(pastaDoEnsaio)).toBe(false)
  })

  it.each([['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]] as const)(
    '%s durante o download, pela borda do comando: sai %i, apaga a pasta e não grava',
    async (sinal, codigo) => {
      const pasta = mkdtempSync(join(base, 'sinal-'))
      const tmp = join(pasta, 'tmp')
      mkdirSync(tmp)
      const marca = join(pasta, 'baixando')
      const gravou = join(pasta, 'gravou')
      // o `lsf` lista o pedido; o `copy` deixa um arquivo decifrado pela metade e não termina
      const binario = join(pasta, 'rclone-preso')
      writeFileSync(binario, `#!${process.execPath}
        const fs = require('node:fs'), a = process.argv.slice(2)
        if (a[0] === 'lsf') process.stdout.write(fs.readFileSync(a[a.indexOf('--files-from') + 1]))
        else { fs.mkdirSync(a[2], { recursive: true }); fs.writeFileSync(a[2] + '/metade', 'dado'); fs.writeFileSync(${JSON.stringify(marca)}, String(process.pid)); setInterval(() => {}, 1000) }`)
      chmodSync(binario, 0o755)
      const de = (m: string): string => JSON.stringify(pathToFileURL(resolve(__dirname, '../../../src/lib/youtube/observatorio/arquivo/ensaio', m)).href)
      const filho = join(pasta, 'comando.mjs')
      writeFileSync(filho, `
        import { writeFileSync } from 'node:fs'
        import { baixar, protegerDestino, rcloneReal } from ${de('b2.ts')}
        import { rodarEnsaio, FRASE_DO_COFRE } from ${de('cli.ts')}
        await rodarEnsaio({ classe: 'serie', mes: '2026-10', por: 'a@b.co', remoto: 'arq:', semGravar: false }, {
          url: 'postgresql://ninguem@banco.invalid:5432/x', ehTerminal: true,
          b2: { rclone: rcloneReal({ binario: ${JSON.stringify(binario)} }), conferirRemoto: async () => ({ ok: true }), baixar, protegerDestino },
          perguntar: async () => FRASE_DO_COFRE, perguntarOculto: async () => '', lerSql: () => ({ policySql: '', hashSql: '' }),
          criarCliente: () => ({
            connect: async () => {}, end: async () => {}, on: () => {},
            query: async t => {
              if (/distinct site_id/.test(t)) return { rows: [{ site_id: 's1' }] }
              writeFileSync(${JSON.stringify(gravou)}, t)
              return { rows: [] }
            },
          }),
          ensaiar: async d => { await d.baixar(d.rclone, d.remoto, [{ id: '1', filho: 'numerico', caminho: 'serie/a.csv.gz' }], d.destino) },
        })
        writeFileSync(${JSON.stringify(gravou)}, 'seguiu depois do sinal')
      `)
      const p = spawn(process.execPath, ['--import', 'tsx', filho], {
        cwd: resolve(__dirname, '../../..'), env: { ...process.env, TMPDIR: tmp }, stdio: 'ignore',
      })
      const saiu = new Promise<number | null>(r => p.on('close', r))
      try {
        await vi.waitFor(() => expect(existsSync(marca) && readFileSync(marca, 'utf8')).toBeTruthy(), { timeout: 30_000 })
        const doEnsaio = () => readdirSync(tmp).filter(n => n.startsWith('obs-ensaio-'))
        expect(doEnsaio()).toHaveLength(1)
        p.kill(sinal)
        expect(await saiu).toBe(codigo)
        expect(doEnsaio()).toEqual([])
        expect(existsSync(gravou)).toBe(false)
        await vi.waitFor(() => expect(() => process.kill(Number(readFileSync(marca, 'utf8')), 0)).toThrow(), { timeout: 5_000 })
      } finally {
        p.kill('SIGKILL')
      }
    }, 60_000)
})
