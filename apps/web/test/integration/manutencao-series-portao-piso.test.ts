// @vitest-environment node
/**
 * L105 (séries), migration B: o portão das dez idades (R1, R3, R4) e o piso dos ausentes (`competitor_missing_baseline`) acompanhando
 * as linhas que saem e voltam. Portão, soma, travas, destaque, descarte e a prova dos ausentes são os de verdade. begin … rollback.
 * `L105_B_ARQUIVO` aplica por cima outra versão da B (é como se faz a mutação).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { Client } from 'pg'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { skipIfNoLocalDb, dbUrlDoTeste } from '../helpers/db-skip'
import { escalar, semearCanal, semearDiaria, SITE_TESTE } from '../helpers/m3b'
import { prepararM6, marcarTodas, relogio, liberarClasses, novoAdmin, selarMes, semearEarly, semearHoraria, IDADES } from '../helpers/m6'

const PG_URL = dbUrlDoTeste()
const MES = '2026-10-01'
const D = 'competitor_video_daily'
const OUTRO_SITE = '00000000-0000-0000-0000-00000000a3b1'
const HORA = 3_600_000
const INI = Date.parse('2026-10-01T03:00:00Z'), FIM = Date.parse('2026-11-01T03:00:00Z'), MEIO = Date.parse('2026-10-15T12:00:00Z')
type Falta = { codigo: string } & Record<string, unknown>
type Resp = { status: string; codigo?: string }
type Cena = { site: string; canal: string; videos: string[]; admin: string }

describe.skipIf(skipIfNoLocalDb())('L105 B: portão das dez marcas e piso dos ausentes', { timeout: 30_000 }, () => {
  let c: Client
  beforeAll(async () => { c = new Client({ connectionString: PG_URL }); await c.connect() })
  afterAll(async () => { await c?.end() })

  async function emTransacao(f: () => Promise<void>): Promise<void> {
    await c.query('begin'); await c.query('select pg_advisory_xact_lock(7339001)')
    try {
      await prepararM6(c, 5)
      const mutada = process.env.L105_B_ARQUIVO
      if (mutada) await c.query(readFileSync(mutada, 'utf8'))
      await c.query('delete from public.competitor_video_daily')
      await c.query('delete from public.competitor_video_early')
      await c.query('delete from public.competitor_video_hourly')
      await c.query(`update public.obs_archive_months set dropped_at = now() where detached_at is not null and dropped_at is null`)
      await relogio(c, '2027-05-02 12:00:00+00')
      await liberarClasses(c, ['serie', 'horaria', 'ensaio'])
      await f()
    } finally { await c.query('rollback') }
  }

  // ── portão ───────────────────────────────────────────────────────────────
  /** Outubro selado e verde, com um vídeo do canal base já decidido: o que sobrar de pendente é o que o caso criar. */
  async function cenario(): Promise<Cena> {
    const s = await semearCanal(c, { videos: 1 })
    await semearDiaria(c, s.videos, MES, 31)
    await selarMes(c, { site: s.site, classe: 'serie', tabela: D, mes: MES })
    await marcarTodas(c, s.site, s.videos)
    return { ...s, admin: await novoAdmin(c, s.site) }
  }
  async function canal(o: { site?: string; pausado?: number; remocao?: boolean } = {}): Promise<string> {
    const s = await semearCanal(c, { site: o.site ?? SITE_TESTE, videos: 0 })
    if (o.pausado !== undefined) await c.query(`update public.competitor_channels set collection_paused_at = $2 where id = $1`, [s.canal, new Date(o.pausado).toISOString()])
    if (o.remocao) await c.query(`update public.competitor_channels set removal_requested_at = now(), removal_requested_by = gen_random_uuid(),
      removal_was_paused = false, removal_reason = 'x', removal_reter_antes = '{}'::jsonb where id = $1`, [s.canal])
    return s.canal
  }
  /** Vídeo cujo alvo da idade `d` cai em `alvo`. */
  async function video(ch: string, d: number, alvo: number, o: { live?: string; semPublicacao?: boolean } = {}): Promise<string> {
    const t0 = new Date(alvo - d * 24 * HORA).toISOString()
    const r = await c.query(`insert into public.competitor_videos (competitor_channel_id, video_id, title, published_at, live_actual_start_at, live_broadcast_content)
      values ($1, $2, 'v', $3, $4, $5) returning id`, [ch, randomUUID().slice(0, 11), o.semPublicacao ? null : t0, o.semPublicacao ? t0 : null, o.live ?? null])
    return r.rows[0].id as string
  }
  const marca = (v: string, idades: readonly number[], deslocH = 0): Promise<unknown> =>
    c.query(`insert into public.competitor_video_marks (video_id, age_days, site_id, views, gap_hours, age_base_at, read_before_at, read_after_at)
      select v.id, i.age_days, $3, 1, 1, greatest(v.published_at, coalesce(v.live_actual_start_at, v.published_at)) + make_interval(hours => $4), now(), now()
        from public.competitor_videos v cross join unnest($2::int[]) i(age_days) where v.id = $1`, [v, idades, SITE_TESTE, deslocH])
  const falta = (v: string, idades: readonly number[], deslocH = 0): Promise<unknown> =>
    c.query(`insert into public.competitor_video_mark_misses (video_id, age_days, site_id, reason, rule_version, age_base_at)
      select v.id, i.age_days, $3, 'sem_leitura', 1, v.published_at + make_interval(hours => $4)
        from public.competitor_videos v cross join unnest($2::int[]) i(age_days) where v.id = $1`, [v, idades, SITE_TESTE, deslocH])
  const portao = (s: Cena): Promise<Falta[]> =>
    escalar<Falta[]>(c, `select public.obs_archive_gate($1, 'serie', $2, $3, $4, 'clique', public.obs_archive_part_rel($2, $3, false), array[9], true)`, [s.site, D, MES, s.admin])
  const pendente = (videos: number, parados = 0): Falta[] => [{ codigo: 'marca_pendente', videos, parados }]
  const menos = (d: number): number[] => IDADES.filter(x => x !== d)

  // mata: array de idades reduzido (ex.: só a 30)
  it.each(IDADES)('R1: faltando só a idade %i o portão recusa; com ela passa', async d => {
    await emTransacao(async () => {
      const s = await cenario()
      const v = await video(await canal(), d, MEIO)
      await marca(v, menos(d))
      expect(await portao(s)).toEqual(pendente(1))
      await marca(v, [d])
      expect(await portao(s)).toEqual([])
    })
  })

  // mata: tirar o `not exists` das faltas; contar linhas em vez de vídeos distintos
  it('falta vale como decisão; vídeo com várias idades pendentes conta uma vez', async () => {
    await emTransacao(async () => {
      const s = await cenario()
      const v = await video(await canal(), 7, MEIO)
      await marca(v, menos(7))
      await falta(v, [7])
      expect(await portao(s)).toEqual([])
      await video(await canal(), 1, INI + 24 * HORA)   // idades 1, 2, 3, 5... caem no mês, nenhuma decidida
      expect(await portao(s)).toEqual(pendente(1))
    })
  })

  // mata: tirar `k.age_base_at = b.t0` de marcas ou de faltas
  it.each(['marca', 'falta'] as const)('%s de outra base não vale', async tipo => {
    await emTransacao(async () => {
      const s = await cenario()
      const v = await video(await canal(), 7, MEIO)
      await marca(v, menos(7))
      await (tipo === 'marca' ? marca : falta)(v, [7], -1)
      expect(await portao(s)).toEqual(pendente(1))
    })
  })

  // mata: tirar `v.published_at is not null` ou o filtro de `upcoming`/`live`
  it('live sem published_at, ao vivo e agendado não travam', async () => {
    await emTransacao(async () => {
      const s = await cenario()
      const ch = await canal()
      await video(ch, 7, MEIO, { semPublicacao: true })
      await video(ch, 7, MEIO, { live: 'live' })
      await video(ch, 7, MEIO, { live: 'upcoming' })
      expect(await portao(s)).toEqual([])
    })
  })

  // mata: `b.t0 = v.published_at` (ignorar o início real da live)
  it('a base é o início real da live quando ele é posterior à publicação', async () => {
    await emTransacao(async () => {
      const s = await cenario()
      const v = await video(await canal(), 7, MEIO - 48 * HORA)
      await c.query(`update public.competitor_videos set live_actual_start_at = published_at + interval '48 hours' where id = $1`, [v])
      await marcarTodas(c, s.site, [v])
      expect(await portao(s)).toEqual([])
      await c.query(`delete from public.competitor_video_marks where video_id = $1 and age_days = 7`, [v])
      expect(await portao(s)).toEqual(pendente(1))
    })
  })

  // mata (R3): vão zero, ou um vão só para todas as idades (o de 168 h trava 60 d e não 30 d); `>=` por `>` no começo, `<` por `<=` no fim
  it.each([[1, 8], [2, 36], [30, 36], [60, 192], [90, 192]] as const)('R3: idade %i, alvo do mês vizinho a até %i h trava; além disso não', async (d, vao) => {
    for (const [alvo, trava] of [[INI - (vao - 1) * HORA, true], [INI - (vao + 1) * HORA, false], [FIM + (vao - 1) * HORA, true], [FIM + (vao + 1) * HORA, false], [INI - vao * HORA, true], [FIM + vao * HORA, false]] as const) {
      await emTransacao(async () => {
        const s = await cenario()
        const v = await video(await canal(), d, alvo)
        await marca(v, menos(d))
        expect(await portao(s), new Date(alvo).toISOString()).toEqual(trava ? pendente(1) : [])
      })
    }
  })

  // mata (R4): tirar o filtro da pausa; `<=` por `<`
  it.each([['antes da pausa trava', MEIO + HORA, pendente(1)], ['depois da pausa não trava', MEIO - HORA, []], ['na hora da pausa trava', MEIO, pendente(1)]] as const)('R4: canal pausado, alvo %s', async (_n, pausado, esperado) => {
    await emTransacao(async () => {
      const s = await cenario()
      const v = await video(await canal({ pausado }), 7, MEIO)
      await marca(v, menos(7))
      expect(await portao(s)).toEqual(esperado)
    })
  })

  // mata: tirar `removal_requested_at is not null`, `closed_at is null`, `deleted_at is null` ou o filtro de pausa do `parados`
  it('parados conta só os vídeos de canal pausado em remoção ou com export aberto', async () => {
    await emTransacao(async () => {
      const s = await cenario()
      const pausa = MEIO + HORA
      const exportar = (ch: string, fechado: boolean): Promise<unknown> =>
        c.query(`insert into public.obs_archive_batches (site_id, batch, table_name, channel_ref, period_start, period_end, row_count, file_sha256, csv_sha256, exported_at, closed_at, closed_reason)
          values ($1, $2, $3, $4, '2026-10-01', '2026-10-31', 1, repeat('a', 64), repeat('b', 64), now(), $5, $6)`,
          [s.site, `l105-${ch}`, D, ch, fechado ? new Date().toISOString() : null, fechado ? 'despausado' : null])
      const um = async (ch: string): Promise<void> => { await marca(await video(ch, 7, MEIO), menos(7)) }
      await um(await canal())
      const semPausa = await canal(); await um(semPausa); await exportar(semPausa, false)
      const fechado = await canal({ pausado: pausa }); await um(fechado); await exportar(fechado, true)
      const apagado = await canal({ pausado: pausa }); await um(apagado); await exportar(apagado, false)
      await c.query(`update public.obs_archive_batches set verified_at = now(), nas_confirmed_at = now(), deleted_at = now() where site_id = $1 and channel_ref = $2`, [s.site, apagado])
      expect(await portao(s)).toEqual(pendente(4, 0))
      await um(await canal({ pausado: pausa, remocao: true }))
      const aberto = await canal({ pausado: pausa }); await um(aberto); await um(aberto); await exportar(aberto, false)
      await marca(await video(await canal({ site: OUTRO_SITE }), 7, MEIO), menos(7))   // outro site não conta
      expect(await portao(s)).toEqual(pendente(7, 3))
    })
  })

  // ── piso ─────────────────────────────────────────────────────────────────
  /** Outubro (31 linhas por vídeo) selado e verde + 5 dias de novembro online; os vídeos ausentes e com o piso gravado pela prova. */
  async function ausentes(o: { site?: string; dias?: number } = {}): Promise<Cena> {
    const s = await semearCanal(c, { ...(o.site ? { site: o.site } : {}), videos: 2 })
    await semearDiaria(c, s.videos, MES, o.dias ?? 31)
    await semearDiaria(c, s.videos, '2026-11-01', 5)
    await selarMes(c, { site: s.site, classe: 'serie', tabela: D, mes: MES })
    await marcarTodas(c, s.site, s.videos)
    await sumir(s.videos)
    expect(await prova(s.site)).toMatchObject({ pisos_novos: 2, ausentes_com_queda: 0 })
    return { ...s, admin: await novoAdmin(c, s.site) }
  }
  const sumir = (videos: readonly string[]): Promise<unknown> => c.query(`update public.competitor_videos set missing_since = '2027-04-01' where id = any($1::uuid[])`, [videos])
  const prova = (site: string): Promise<{ pisos_novos: number; ausentes_com_queda: number }> =>
    escalar(c, `select public.competitor_missing_proof($1, public.obs_archive_agora())`, [site])
  const queda = async (site: string): Promise<number> => (await prova(site)).ausentes_com_queda
  const pisos = async (videos: readonly string[]): Promise<number[]> =>
    (await c.query(`select b.lines_floor from unnest($1::uuid[]) with ordinality v(id, n) join public.competitor_missing_baseline b on b.video_id = v.id order by v.n`, [videos])).rows.map(r => r.lines_floor as number)
  const destaca = (s: Cena, tabela = D): Promise<Resp> => escalar<Resp>(c, `select public.obs_archive_detach_month($1, $2, $3, $4, 'clique', false)`, [s.site, tabela, MES, s.admin])
  const religa = (s: Cena): Promise<Resp> => escalar<Resp>(c, `select public.obs_archive_reattach_month($1, $2, $3, $4, false)`, [s.site, D, MES, s.admin])
  const descartaDireto = (s: Cena): Promise<Resp> => escalar<Resp>(c, `select public.obs_archive_drop_month($1, $2, $3, $4, 'clique', false)`, [s.site, D, MES, s.admin])
  const tresDescartes = (s: Cena): Promise<unknown> =>
    c.query(`insert into public.obs_archive_months (site_id, class, table_name, month, dropped_at, rows_dropped)
      select $1, 'serie', $2, m, now(), 10 from unnest(array['2026-01-01', '2026-02-01', '2026-03-01']::date[]) m`, [s.site, D])
  /** Conferência fresca e depois uma coluna que não é a de controle muda: o portão passa e é a soma sob a trava que recusa. */
  const mudarDepoisDaConferencia = async (s: Cena): Promise<void> => {
    expect(await escalar(c, `select public.obs_archive_precheck_unit($1, $2, $3, $4)`, [s.site, D, MES, s.canal])).toEqual({ ok: true })
    await c.query(`update public.competitor_video_daily set likes = coalesce(likes, 0) + 7 where video_id = $1 and snap_date = '2026-10-05'`, [s.videos[0]])
  }

  // mata: tirar o desconto do destaque
  it('destacar desconta as linhas do mês, sem acender a queda; repetir não desconta de novo', async () => {
    await emTransacao(async () => {
      const s = await ausentes()
      expect(await pisos(s.videos)).toEqual([36, 36])
      expect((await destaca(s)).status).toBe('ok')
      expect(await pisos(s.videos)).toEqual([5, 5])
      expect(await queda(s.site)).toBe(0)
      expect(await destaca(s)).toMatchObject({ status: 'recusado', codigo: 'ja_destacado' })
      expect(await pisos(s.videos)).toEqual([5, 5])
    })
  })

  // mata: tirar a soma de volta
  it('religar soma de volta; destacar, religar e destacar mantém o piso certo', async () => {
    await emTransacao(async () => {
      const s = await ausentes()
      await destaca(s)
      expect((await religa(s)).status).toBe('ok')
      expect(await pisos(s.videos)).toEqual([36, 36])
      expect(await queda(s.site)).toBe(0)
      await selarMes(c, { site: s.site, classe: 'serie', tabela: D, mes: MES, versao: 2 })
      expect((await destaca(s)).status).toBe('ok')
      expect(await pisos(s.videos)).toEqual([5, 5])
      expect(await queda(s.site)).toBe(0)
    })
  })

  // caso conhecido: o corte em zero não é lembrado, a volta deixa o piso acima do anterior (as linhas voltaram, a queda não acende)
  it('piso menor que o mês: corta em zero e a volta deixa o piso acima do anterior', async () => {
    await emTransacao(async () => {
      const s = await ausentes()
      await c.query(`update public.competitor_missing_baseline set lines_floor = 3 where video_id = any($1::uuid[])`, [s.videos])
      await destaca(s)
      expect(await pisos(s.videos)).toEqual([0, 0])
      await religa(s)
      expect(await pisos(s.videos)).toEqual([31, 31])
      expect(await queda(s.site)).toBe(0)
    })
  })

  // mata: zerar o piso em vez de descontar o número de linhas do mês
  it('perda real anterior continua acesa depois do destaque', async () => {
    await emTransacao(async () => {
      const s = await ausentes()
      await c.query(`delete from public.competitor_video_daily where video_id = $1 and snap_date = '2026-11-03'`, [s.videos[0]])
      expect(await queda(s.site)).toBe(1)
      expect((await destaca(s)).status).toBe('ok')
      expect(await queda(s.site)).toBe(1)
    })
  })

  // mata: tirar o desconto do descarte direto
  it('descarte direto desconta e não acende a queda', async () => {
    await emTransacao(async () => {
      const s = await ausentes()
      await tresDescartes(s)
      expect((await descartaDireto(s)).status).toBe('ok')
      expect(await pisos(s.videos)).toEqual([5, 5])
      expect(await queda(s.site)).toBe(0)
    })
  })

  // mata: desconto antes da soma sob a trava (a recusa devolve json, a transação segue)
  it.each(['destaque', 'descarte'] as const)('recusa depois do portão (conteudo_mudou) no %s deixa o piso igual', async tipo => {
    await emTransacao(async () => {
      const s = await ausentes()
      await tresDescartes(s)
      await mudarDepoisDaConferencia(s)
      expect(await (tipo === 'destaque' ? destaca(s) : descartaDireto(s))).toMatchObject({ status: 'recusado', codigo: 'conteudo_mudou' })
      expect(await pisos(s.videos)).toEqual([36, 36])
    })
  })

  // mata: soma de volta antes da conferência das órfãs
  it('religar recusado (orfa_inesperada) não soma', async () => {
    await emTransacao(async () => {
      const s = await ausentes()
      await destaca(s)
      await c.query(`insert into obs_part.competitor_video_daily_202610_saida (video_id, snap_date, views, taken_at) values (gen_random_uuid(), '2026-10-09', 1, now())`)
      expect(await religa(s)).toMatchObject({ status: 'recusado', codigo: 'orfa_inesperada' })
      expect(await pisos(s.videos)).toEqual([5, 5])
    })
  })

  // mata: desconto ou soma só dos vídeos do site que pediu
  it('a partição é de todos: o piso do vídeo de um 2º site sai e volta junto', async () => {
    await emTransacao(async () => {
      const outro = await ausentes({ site: OUTRO_SITE, dias: 3 })
      const s = await ausentes()
      expect((await destaca(s)).status).toBe('ok')
      expect(await pisos(outro.videos)).toEqual([5, 5])
      expect(await queda(outro.site)).toBe(0)
      expect((await religa(s)).status).toBe('ok')
      expect(await pisos(outro.videos)).toEqual([8, 8])
    })
  })

  it('a tabela das primeiras horas também desconta', async () => {
    await emTransacao(async () => {
      const s = await semearCanal(c, { videos: 2 })
      await semearEarly(c, s.videos, MES, 4)
      await selarMes(c, { site: s.site, classe: 'serie', tabela: 'competitor_video_early', mes: MES })
      await marcarTodas(c, s.site, s.videos)
      await sumir(s.videos)
      await prova(s.site)
      expect(await pisos(s.videos)).toEqual([4, 4])
      expect((await destaca({ ...s, admin: await novoAdmin(c, s.site) }, 'competitor_video_early')).status).toBe('ok')
      expect(await pisos(s.videos)).toEqual([0, 0])
      expect(await queda(s.site)).toBe(0)
    })
  })

  // mata: tirar o `if p_table in (...)`
  it('mês da classe horaria não mexe no piso', async () => {
    await emTransacao(async () => {
      const s = await ausentes()
      const H = 'competitor_video_hourly'
      await semearHoraria(c, s.videos, MES, 3)
      await c.query(`insert into public.competitor_hour_fold_log (video_id, day, site_id, intervals_clean, intervals_long)
        select distinct h.video_id, (h.hour_slot at time zone 'America/Sao_Paulo')::date, h.site_id, 1, 0 from public.competitor_video_hourly h
         where h.video_id = any($1::uuid[])`, [s.videos])
      await selarMes(c, { site: s.site, classe: 'horaria', tabela: H, mes: MES })
      expect((await destaca(s, H)).status).toBe('ok')
      expect(await pisos(s.videos)).toEqual([36, 36])
    })
  })
})
