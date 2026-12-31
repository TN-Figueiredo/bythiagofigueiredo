/**
 * L103 (ensaiar-restauracao), T3: o Postgres descartável em memória (PGlite) onde a cópia do B2 é recarregada e conferida.
 * O hash é o da PRODUÇÃO: o corpo vem de `supabase/sql/obs-archive-hash.sql`, que o chamador lê do arquivo (nada de cópia aqui).
 * Só `node:`/relativo (o `tsx` da raiz importa este módulo); a exceção única é o `await import` do PGlite, uma devDependency.
 * O vínculo vídeo-canal NÃO é conferido: ele é montado a partir do próprio arquivo (dívida declarada no plano).
 */

/** Uma coluna do catálogo da produção, no formato do `columns` de `obs_archive_read_unit`. */
export interface Coluna { nome: string; tipo: string; nulo: boolean }

export interface UnidadeCarregada { site: string; canal: string }

/** Os valores como TEXTO, na ordem das colunas (`coluna::text` na produção; `null` é nulo). */
export type LinhaDeTexto = ReadonlyArray<string | null>

export interface Conferencia { linhas: string; soma: string | null; hash: string; schemaFp: string }

/** A carga recusou pelo conteúdo das linhas (não por falha do motor). */
export class LinhaRecusada extends Error {}

export interface BancoDescartavel {
  carregar(unidade: UnidadeCarregada, linhas: ReadonlyArray<LinhaDeTexto>): Promise<void>
  /**
   * `mes` é o dia 1 do mês (AAAA-MM-01). `linhas` conta só o mês e o canal pedidos: linha a mais fora deles não aparece
   * aqui nem muda o hash, então quem chama compara com o número de linhas do arquivo.
   */
  conferir(site: string, classe: string, canal: string, mes: string): Promise<Conferencia>
  /** Calculado na abertura, sem carga: o ensaio vermelho precisa dele mesmo quando nenhum arquivo é lido. */
  schemaFp(): string
  fechar(): Promise<void>
}

export interface AberturaDoDescartavel {
  tabela: string
  /** Na ordem de `attnum`: o `schema_fp` depende dela. */
  colunas: Coluna[]
  pk: string[]
  policySql: string
  hashSql: string
}

const LINHAS_POR_BLOCO = 5000

const ident = (nome: string): string => '"' + nome.replace(/"/g, '""') + '"'

/** O hash só vale num Postgres 17 (o da produção). */
export function exigeVersao17(serverVersionNum: number): void {
  if (!(serverVersionNum >= 170000 && serverVersionNum <= 179999)) {
    throw new Error(`o banco descartável precisa ser Postgres 17; veio ${serverVersionNum}`)
  }
}

export async function abrirDescartavel(e: AberturaDoDescartavel): Promise<BancoDescartavel> {
  const iVideo = e.colunas.findIndex(c => c.nome === 'video_id')
  if (iVideo < 0) throw new Error(`a tabela ${e.tabela} não tem video_id`)
  const { PGlite } = await import('@electric-sql/pglite')
  const db = new PGlite()
  try {
    const um = async <T>(sql: string, params: unknown[] = []): Promise<T> => {
      const r = await db.query<T>(sql, params)
      if (r.rows.length !== 1) throw new Error(`o banco descartável esperava 1 linha, veio ${r.rows.length}`)
      return r.rows[0]!
    }
    exigeVersao17((await um<{ v: number }>(`select current_setting('server_version_num')::int as v`)).v)

    const tabela = `public.${ident(e.tabela)}`
    const definicoes = e.colunas.map(c => `${ident(c.nome)} ${c.tipo}${c.nulo ? '' : ' not null'}`)
    await db.exec(e.policySql)
    await db.exec(`
      create table public.competitor_channels (id uuid primary key, site_id uuid not null);
      create table public.competitor_videos (id uuid primary key, competitor_channel_id uuid not null, archive_frozen_at timestamptz);
      create table ${tabela} (${definicoes.join(', ')}, primary key (${e.pk.map(ident).join(', ')}));
    `)
    await db.exec(e.hashSql)
    const fp = (await um<{ fp: string }>(`select public.obs_archive_schema_fp($1::text::regclass) as fp`, [tabela])).fp

    const nomes = e.colunas.map(c => ident(c.nome)).join(', ')
    const valores = e.colunas.map((c, i) => `(r ->> ${i})::${c.tipo}`).join(', ')

    return {
      async carregar(unidade, linhas) {
        for (const linha of linhas) {
          if (linha.length !== e.colunas.length) {
            throw new LinhaRecusada(`linha com ${linha.length} campos; a tabela tem ${e.colunas.length}`)
          }
        }
        await db.transaction(async tx => {
          await tx.query(`insert into public.competitor_channels (id, site_id) values ($1, $2) on conflict (id) do nothing`, [unidade.canal, unidade.site])
          for (let i = 0; i < linhas.length; i += LINHAS_POR_BLOCO) {
            const bloco = JSON.stringify(linhas.slice(i, i + LINHAS_POR_BLOCO))
            await tx.query(
              `insert into public.competitor_videos (id, competitor_channel_id)
               select distinct (r ->> ${iVideo})::uuid, $2::uuid from jsonb_array_elements($1::text::jsonb) r on conflict (id) do nothing`,
              [bloco, unidade.canal])
            // o `do nothing` acima deixaria o vídeo no primeiro canal, calado: a recusa desfaz a unidade inteira
            const alheios = await tx.query<{ n: number }>(
              `select count(*)::int as n from jsonb_array_elements($1::text::jsonb) r
                 join public.competitor_videos v on v.id = (r ->> ${iVideo})::uuid
                where v.competitor_channel_id <> $2::uuid`, [bloco, unidade.canal])
            if (alheios.rows[0]!.n > 0) throw new LinhaRecusada('video_id já carregado em outro canal')
            await tx.query(`insert into ${tabela} (${nomes}) select ${valores} from jsonb_array_elements($1::text::jsonb) r`, [bloco])
          }
        })
      },
      async conferir(site, classe, canal, mes) {
        const r = await um<{ linhas: string; soma: string | null; hash: string }>(
          `select h.row_count::text as linhas, h.control_sum as soma, h.hash_conteudo as hash
             from public.obs_archive_content_hash($1, $2, $3, $4, $5::date) h`,
          [site, classe, e.tabela, canal, mes])
        return { ...r, schemaFp: fp }
      },
      schemaFp: () => fp,
      fechar: () => db.close(),
    }
  } catch (erro) {
    await db.close()
    throw erro
  }
}
