// @vitest-environment node
// A ida que grava e não volta: a rodada seguinte manda o mesmo par e o mapa não soma duas vezes.
// A função é a da migration, rodando em PGlite sobre as tabelas mínimas que ela toca.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }))

import { somarPendentes } from '@/lib/youtube/horaria/somar'
import type { ItemDoLote } from '@/lib/youtube/horaria/soma'

const MIGRATIONS = join(__dirname, '../../../../../supabase/migrations')
const ler = (nome: string): string => readFileSync(join(MIGRATIONS, nome), 'utf8')
const tabela = (sql: string, nome: string): string => {
  const achada = sql.match(new RegExp(`create table if not exists public\\.${nome} \\([\\s\\S]*?\\n\\);`))
  if (!achada) throw new Error(`sem a tabela ${nome}`)
  return achada[0]
}

const SITE = '00000000-0000-4000-8000-000000000001'
const CANAL = '00000000-0000-4000-8000-000000000002'
const VIDEO = '00000000-0000-4000-8000-000000000003'

const item: ItemDoLote = {
  video_id: VIDEO,
  day: '2026-10-13',
  is_short: false,
  published_at: '2026-10-12T15:00:00.000Z',
  base_em: '2026-10-12T15:00:00.000Z',
  leituras: [{ taken_at: '2026-10-13T15:00:00.000Z', views: 10, likes: 1, comments: 0 }],
  proxima: { taken_at: '2026-10-13T16:00:00.000Z', views: 20, likes: 2, comments: 0 },
  sem_proxima: false,
}

let pg: PGlite

beforeAll(async () => {
  pg = new PGlite()
  const base = ler('20261013000002_observatorio_a5_e15_leitura_horaria.sql')
  await pg.exec(`
    create role anon; create role authenticated; create role service_role;
    create table public.sites (id uuid primary key);
    create table public.competitor_channels (id uuid primary key, site_id uuid not null);
    create table public.competitor_videos (id uuid primary key, competitor_channel_id uuid not null, is_short boolean, archive_frozen_at timestamptz);
    ${tabela(base, 'competitor_channel_hour_map')}
    ${tabela(base, 'competitor_hour_fold_log')}
    insert into public.sites values ('${SITE}');
    insert into public.competitor_channels values ('${CANAL}', '${SITE}');
    insert into public.competitor_videos values ('${VIDEO}', '${CANAL}', false, null);
  `)
  await pg.exec(ler('20261231000003_soma_da_hora_fases_aplicar.sql'))
}, 60_000)

afterAll(async () => {
  await pg.close()
})

const respostas: unknown[] = []

/** O `lote` devolve o mesmo par a cada rodada (o pior caso); o `aplicar` é o do banco. */
function banco(perderResposta: boolean): SupabaseClient {
  let pedidos = 0
  return {
    rpc: (nome: string, args: { p_dias?: unknown }) => ({
      abortSignal: async () => {
        if (nome === 'competitor_hour_fold_lote') {
          const dias = pedidos++ === 0 ? [item] : []
          return {
            data: { mes: '2026-10-01', pendentes: dias.length, continuar_de: dias.length ? '2026-10-01' : null, pares_de_ontem: 0, vistos: [], dias },
            error: null,
          }
        }
        const r = await pg.query<{ r: unknown }>('select public.competitor_hour_fold_aplicar($1::jsonb) as r', [JSON.stringify(args.p_dias)])
        respostas.push(r.rows[0]?.r)
        return perderResposta
          ? { data: null, error: { code: '', message: 'TimeoutError: The operation was aborted due to timeout' } }
          : { data: r.rows[0]?.r, error: null }
      },
    }),
  } as unknown as SupabaseClient
}

const mapa = async (): Promise<unknown[]> =>
  (await pg.query('select phase, views_sum, n_intervals, videos from public.competitor_channel_hour_map order by phase')).rows

describe('soma da hora: ida que grava e não volta', () => {
  it('a rodada seguinte conta o par como repetido e o mapa fica igual', async () => {
    const primeira = await somarPendentes({ sb: banco(true), temTempo: () => true })
    expect(primeira).toMatchObject({ estado: 'erro', motivo: 'gravacao_falhou', feitas: 0 })
    const depois = await mapa()
    expect(depois.length).toBeGreaterThan(0)

    const segunda = await somarPendentes({ sb: banco(false), temTempo: () => true })
    expect(segunda).toMatchObject({ estado: 'ok', feitas: 0 })
    expect(respostas[1]).toEqual({ somados: 0, repetidos: 1, ausentes: 0, congelados: 0 })
    expect(await mapa()).toEqual(depois)
  })
})
