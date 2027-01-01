// @vitest-environment node
/**
 * Soma da hora (E15, parte 2): EXECUTA as consultas do runbook (docs/ops/observatorio-arquivo-runbook.md, seções 13 e 14),
 * lidas do próprio arquivo. São elas que liberam retirar o bruto. Banco: SÓ o `bythiago_int`. Rodar com:
 *   HAS_LOCAL_DB=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54421 SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54422/postgres \
 *   npx vitest run test/integration/soma-da-hora-conferencias.test.ts --no-file-parallelism
 * Cada teste é uma transação que esvazia leitura, registro e mapa e desfaz no fim. As consultas trazem outubro a dezembro de 2026.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { Client } from 'pg'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { skipIfNoLocalDb, dbUrlDoTeste } from '../helpers/db-skip'
import { parcelasDoDia, type ItemDoLote } from '@/lib/youtube/horaria/soma'

const RUNBOOK = readFileSync(path.resolve(__dirname, '../../../../docs/ops/observatorio-arquivo-runbook.md'), 'utf8')

/** O primeiro bloco depois do marcador. Marcador ausente estoura. */
function depoisDe(marcador: string, abre = '```sql\n', fecha = '```'): string {
  const i = RUNBOOK.indexOf(marcador)
  const j = i < 0 ? -1 : RUNBOOK.indexOf(abre, i)
  const k = j < 0 ? -1 : RUNBOOK.indexOf(fecha, j + abre.length)
  if (k < 0) throw new Error(`consulta não encontrada no runbook: ${marcador}`)
  return RUNBOOK.slice(j + abre.length, k).trim()
}

type Nome = 's1' | 's2' | 's3' | 's4' | 's5' | 's6' | 'registro' | 'particoes' | 'apagados'
type Linha = Record<string, unknown> & { situacao?: string }

describe.skipIf(skipIfNoLocalDb())('soma da hora: as consultas do runbook', () => {
  let c: Client
  let sql: Record<Nome, string>

  beforeAll(async () => {
    sql = {
      s1: depoisDe('### S1.'), s2: depoisDe('### S2.'), s3: depoisDe('### S3.'), s4: depoisDe('### S4.'),
      s5: depoisDe('### S5.'), s6: depoisDe('### S6.'),
      registro: depoisDe('Registro contra bruto:'),
      particoes: depoisDe('**Soma errada:**'),
      apagados: depoisDe('Vídeos e canais apagados:', '\n`', '`'),
    }
    c = new Client({ connectionString: dbUrlDoTeste() })
    await c.connect()
  })
  afterAll(async () => { await c.end() })
  beforeEach(async () => {
    await c.query('begin')
    for (const t of ['competitor_video_hourly', 'competitor_hour_fold_log', 'competitor_channel_hour_map']) await c.query(`delete from public.${t}`)
    for (const mes of ['2026-10-01', '2026-11-01']) {
      await c.query(`select obs_part.criar_particao('public.competitor_video_hourly'::regclass, $1::date)`, [mes])
    }
  })
  afterEach(async () => { await c.query('rollback') })

  const rodar = async (nome: Nome): Promise<Linha[]> => (await c.query(sql[nome])).rows as Linha[]
  const situacoes = async (nome: Nome): Promise<(string | undefined)[]> => (await rodar(nome)).map(l => l.situacao)

  interface Cena { site: string; canal: string; fica: string; some: string }

  /** Dois vídeos do mesmo canal, publicados em 13/10 10:00 de São Paulo, com leituras de hora em hora e uma em novembro. */
  async function cena(): Promise<Cena> {
    const slug = 'conf-' + Math.random().toString(36).slice(2, 10)
    const org = (await c.query(`insert into public.organizations (name, slug, parent_org_id) values ($1, $1, (select id from public.organizations order by created_at limit 1)) returning id`, [slug])).rows[0].id as string
    const site = (await c.query(`insert into public.sites (org_id, name, slug, primary_domain) values ($1, $2, $2, $3) returning id`, [org, slug, slug + '.invalid'])).rows[0].id as string
    const canal = (await c.query(`insert into public.competitor_channels (site_id, channel_id, channel_name, video_limit) values ($1, $2, $2, 50) returning id`, [site, 'UC' + slug])).rows[0].id as string
    const video = async (n: number): Promise<string> => (await c.query(`insert into public.competitor_videos (competitor_channel_id, video_id, title, published_at, is_short)
      values ($1, $2, 'v', '2026-10-13 10:00-03', false) returning id`, [canal, `${slug}-${n}`])).rows[0].id as string
    const s: Cena = { site, canal, fica: await video(1), some: await video(2) }
    const horas = ['2026-10-13 12', '2026-10-13 13', '2026-10-13 14', '2026-10-13 15', '2026-10-14 12', '2026-11-02 12']
    for (const v of [s.fica, s.some]) {
      for (const [i, h] of horas.entries()) {
        await c.query(`insert into public.competitor_video_hourly (video_id, hour_slot, taken_at, site_id, views, likes, comments)
          values ($1, $2::timestamptz, $2::timestamptz + interval '1 minute', $3, $4, $5, $6)`, [v, `${h}:00-03`, site, 100 + 10 * i, 20 + 3 * i, 5 + i])
      }
    }
    return s
  }

  /** A soma de verdade: o `lote`, o cálculo e o `aplicar`, até não sobrar par. */
  async function somar(): Promise<void> {
    let desde: string | null = null
    for (let ida = 0; ida < 10; ida++) {
      const r = (await c.query('select public.competitor_hour_fold_lote(500, $1::date, $2::jsonb) as r', [desde, '[]'])).rows[0].r as { dias: ItemDoLote[]; continuar_de: string | null }
      if (r.dias.length > 0) await c.query('select public.competitor_hour_fold_aplicar($1::jsonb)', [JSON.stringify(r.dias.map(parcelasDoDia))])
      if (r.continuar_de === null) return
      desde = r.continuar_de
    }
    throw new Error('a soma não terminou em 10 idas')
  }

  const somada = async (): Promise<Cena> => { const s = await cena(); await somar(); return s }

  it('sem dado nenhum, nada sai ok', async () => {
    for (const nome of ['s1', 's4'] as const) expect(await situacoes(nome)).toEqual(['nao_conferido', 'nao_conferido', 'nao_conferido'])
    for (const nome of ['s2', 's3', 's5', 's6', 'registro'] as const) expect(await situacoes(nome)).toEqual(['nao_conferido'])
  })

  it('leitura sem registro é falhou na S1; depois de somar, tudo bate', async () => {
    await cena()
    expect(await situacoes('s1')).toEqual(['falhou', 'falhou', 'nao_conferido'])
    await somar()
    expect(await situacoes('s1')).toEqual(['ok', 'ok', 'nao_conferido'])
    for (const nome of ['s2', 's3', 's5', 's6', 'registro', 'particoes'] as const) expect(await situacoes(nome)).toEqual(['ok'])
    // valores fixos de produção: com os dados do teste não batem
    expect(await situacoes('s4')).toEqual(['falhou', 'nao_conferido', 'nao_conferido'])
  })

  it('sem o mês seguinte, a S2 não confere', async () => {
    await somada()
    await c.query(`delete from public.competitor_video_hourly where hour_slot >= '2026-11-01 00:00-03'`)
    expect(await situacoes('s2')).toEqual(['nao_conferido'])
  })

  it('curtida trocada por comentário no mapa é falhou na S2', async () => {
    await somada()
    await c.query(`update public.competitor_channel_hour_map set likes_sum = comments_sum, comments_sum = likes_sum`)
    expect((await situacoes('s2'))).toContain('falhou')
  })

  it('casa deslocada de uma posição passa na S2 e na S3 e é falhou na S6', async () => {
    const s = await somada()
    await c.query(`update public.competitor_channel_hour_map set n_intervals = n_intervals[168:168] || n_intervals[1:167],
      views_sum = views_sum[168:168] || views_sum[1:167], likes_sum = likes_sum[168:168] || likes_sum[1:167],
      comments_sum = comments_sum[168:168] || comments_sum[1:167]`)
    expect(await situacoes('s2')).toEqual(['ok'])
    expect(await situacoes('s3')).toEqual(['ok'])
    expect(await rodar('s6')).toMatchObject([{ situacao: 'falhou', canal: s.canal, formato: 'longo' }])
  })

  it('vídeo apagado: mapa_maior na S2, mapa_n maior na S3, o mesmo canal na S6 e o registro contra bruto ok', async () => {
    const s = await somada()
    await c.query(`delete from public.competitor_videos where id = $1`, [s.some])
    await c.query(`insert into public.competitor_removed_items (site_id, kind, youtube_id, competitor_channel_id, decided_by, rows_deleted)
      values ($1, 'video', 'x', $2, gen_random_uuid(), '{}')`, [s.site, s.canal])
    expect(await rodar('s2')).toMatchObject([{ situacao: 'falhou', canal: s.canal, lado: 'mapa_maior' }])
    const [s3] = await rodar('s3')
    expect(s3).toMatchObject({ situacao: 'falhou', canal: s.canal })
    expect(Number(s3!.mapa_n)).toBeGreaterThan(Number(s3!.registro_n))
    expect(await rodar('s6')).toMatchObject([{ situacao: 'falhou', canal: s.canal }])
    expect(await situacoes('registro')).toEqual(['ok'])
    const apagados = (await rodar('apagados')).filter(l => l.competitor_channel_id === s.canal)
    expect(apagados).toMatchObject([{ kind: 'video' }])
    expect(apagados[0]!.soma_comecou).not.toBeNull()
  })

  it('leitura perdida de um vídeo vivo não se esconde atrás do vídeo apagado', async () => {
    const s = await somada()
    await c.query(`delete from public.competitor_videos where id = $1`, [s.some])
    await c.query(`delete from public.competitor_video_hourly where video_id = $1 and hour_slot = '2026-10-13 13:00-03'`, [s.fica])
    // a S2 e a S3 mostram o mesmo desenho do vídeo apagado: só o registro contra bruto separa
    expect(await rodar('s2')).toMatchObject([{ lado: 'mapa_maior' }])
    expect(await rodar('registro')).toMatchObject([{ situacao: 'falhou', video_id: s.fica }])
  })

  it('depois de 72 h, short e queda de views também batem', async () => {
    const s = await cena()
    const v = (await c.query(`insert into public.competitor_videos (competitor_channel_id, video_id, title, published_at, is_short)
      values ($1, $2, 'v', '2026-10-01 10:00-03', true) returning id`, [s.canal, `${s.canal}-velho`])).rows[0].id as string
    for (const [h, n] of [['2026-10-13 12', 500], ['2026-10-13 13', 480], ['2026-10-13 14', 530], ['2026-11-02 12', 900]] as const) {
      await c.query(`insert into public.competitor_video_hourly (video_id, hour_slot, taken_at, site_id, views, likes, comments)
        values ($1, $2::timestamptz, $2::timestamptz + interval '1 minute', $3, $4, 30, 7)`, [v, `${h}:00-03`, s.site, n])
    }
    await somar()
    for (const nome of ['s2', 's3', 's6', 'registro'] as const) expect(await situacoes(nome)).toEqual(['ok'])
  })

  it('S4 sai ok quando os dias de vídeo batem com o valor esperado', async () => {
    await somada()
    await c.query(`update public.competitor_channel_hour_map set video_days_views = 0, video_days_likes = 0, video_days_comments = 0`)
    await c.query(`update public.competitor_channel_hour_map set video_days_views = 402, video_days_likes = 302, video_days_comments = 125
      where ctid = (select ctid from public.competitor_channel_hour_map where month = '2026-10-01' limit 1)`)
    expect(await situacoes('s4')).toEqual(['ok', 'nao_conferido', 'nao_conferido'])
  })

  it('curtida oculta é falhou na S5', async () => {
    const s = await cena()
    await c.query(`update public.competitor_video_hourly set likes = null where video_id = $1`, [s.fica])
    expect(await situacoes('s5')).toEqual(['falhou'])
  })

  it('comentário oculto é falhou na S5', async () => {
    const s = await cena()
    await c.query(`update public.competitor_video_hourly set comments = null where video_id = $1`, [s.fica])
    expect(await situacoes('s5')).toEqual(['falhou'])
  })
})
