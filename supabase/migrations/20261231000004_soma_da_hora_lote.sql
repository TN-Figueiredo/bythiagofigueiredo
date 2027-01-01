-- =============================================================================
-- MIGRATION: soma da hora (E15, parte 2), T1b: `competitor_hour_fold_lote`, o que somar.
-- Plano docs/superpowers/plans/2026-12-31-soma-da-hora.md. Só lê: um mês de São Paulo por vez, para no primeiro com par
-- (vídeo, dia) pendente. Vem depois da 20261231000003 (coluna `fases` e `aplicar`). Idempotente.
-- =============================================================================

set lock_timeout = '5s';

create or replace function public.competitor_hour_fold_lote(p_limit integer, p_desde date default null,
                                                            p_pular jsonb default '[]'::jsonb)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_agora timestamptz := now();
  v_inicio timestamptz := clock_timestamp();
  v_corrente date := date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_max timestamptz;              -- até onde a coleta chegou, de qualquer vídeo
  v_mes date; v_visto date;
  v_de timestamptz; v_ate timestamptz;
  v_ontem integer; v_pendentes integer; v_aguardando integer; v_congelados integer;
  v_dias jsonb; v_vistos jsonb := '[]'::jsonb;
begin
  if p_limit is null or p_limit < 1 then raise exception 'parametro_invalido' using errcode = '22023'; end if;

  select max(h.hour_slot) into v_max from public.competitor_video_hourly h;
  select count(distinct h.video_id) into v_ontem from public.competitor_video_hourly h
   where h.hour_slot >= (v_hoje - 1)::timestamp at time zone 'America/Sao_Paulo'
     and h.hour_slot < v_hoje::timestamp at time zone 'America/Sao_Paulo';

  -- sem `p_desde`, começa no mês da leitura mais antiga; sem leitura nenhuma, v_mes fica nulo e o laço não roda
  select date_trunc('month', coalesce(p_desde::timestamp, min(h.hour_slot) at time zone 'America/Sao_Paulo'))::date
    into v_mes from public.competitor_video_hourly h;

  while v_mes <= v_corrente loop
    v_visto := v_mes;
    v_de := v_mes::timestamp at time zone 'America/Sao_Paulo';
    v_ate := (v_mes + interval '1 month') at time zone 'America/Sao_Paulo';

    with pares as (
      select h.video_id, (h.hour_slot at time zone 'America/Sao_Paulo')::date as day
        from public.competitor_video_hourly h
       where h.hour_slot >= v_de and h.hour_slot < v_ate
       group by 1, 2
    ), pular as (
      select x.video_id, x.day from jsonb_to_recordset(coalesce(p_pular, '[]'::jsonb)) x(video_id uuid, day date)
    ), abertos as (   -- fechados (03:00 SP do dia seguinte) e sem registro
      select p.video_id, p.day, f.fim, f.fechamento, v.is_short, v.published_at, v.archive_frozen_at,
             greatest(v.published_at, coalesce(v.live_actual_start_at, v.published_at)) as base_em
        from pares p
        join public.competitor_videos v on v.id = p.video_id
       cross join lateral (select (p.day + 1)::timestamp at time zone 'America/Sao_Paulo' as fim,
                                  ((p.day + 1)::timestamp + time '03:00') at time zone 'America/Sao_Paulo' as fechamento) f
       where v_agora >= f.fechamento
         and not exists (select 1 from public.competitor_hour_fold_log l where l.video_id = p.video_id and l.day = p.day)
    ), estados as materialized (
      select a.*, case
          when a.archive_frozen_at is not null then 'congelado'
          when (a.is_short is null or a.published_at is null) and v_agora < a.fechamento + interval '30 days' then 'aguardando'
          -- vídeo novo sem leitura depois do dia: espera a coleta passar 48 h do fechamento (teto de 30 dias)
          when a.fim - a.base_em < interval '14 days' and v_max < a.fechamento + interval '48 hours'
               and v_agora < a.fechamento + interval '30 days'
               and not exists (select 1 from public.competitor_video_hourly h
                                where h.video_id = a.video_id and h.hour_slot >= a.fim) then 'aguardando'
          when exists (select 1 from pular x where x.video_id = a.video_id and x.day = a.day) then 'pulado'
          else 'pendente'
        end as estado
        from abertos a
    ), escolhidos as (
      select * from estados where estado = 'pendente' order by day, video_id limit p_limit
    ), itens as (
      select e.day, e.video_id, jsonb_build_object(
               'video_id', e.video_id, 'day', e.day, 'is_short', e.is_short,
               'published_at', e.published_at, 'base_em', e.base_em,
               'leituras', d.leituras, 'proxima', n.proxima,
               'sem_proxima', n.proxima is null and coalesce(e.fim - e.base_em < interval '14 days', false)) as item
        from escolhidos e
       cross join lateral (
         select jsonb_agg(jsonb_build_object('taken_at', h.taken_at, 'views', h.views, 'likes', h.likes, 'comments', h.comments)
                          order by h.hour_slot) as leituras
           from public.competitor_video_hourly h
          where h.video_id = e.video_id and h.hour_slot < e.fim
            and h.hour_slot >= e.day::timestamp at time zone 'America/Sao_Paulo') d
        left join lateral (
         select jsonb_build_object('taken_at', h.taken_at, 'views', h.views, 'likes', h.likes, 'comments', h.comments) as proxima
           from public.competitor_video_hourly h
          where h.video_id = e.video_id and h.hour_slot >= e.fim
          order by h.hour_slot limit 1) n on true
    )
    select count(*) filter (where estado = 'pendente'), count(*) filter (where estado = 'aguardando'),
           count(*) filter (where estado = 'congelado'),
           (select coalesce(jsonb_agg(i.item order by i.day, i.video_id), '[]'::jsonb) from itens i)
      into v_pendentes, v_aguardando, v_congelados, v_dias
      from estados;

    v_vistos := v_vistos || jsonb_build_array(jsonb_build_object('mes', v_mes, 'aguardando', v_aguardando, 'congelados', v_congelados));

    if v_pendentes > 0 then
      return jsonb_build_object('mes', v_mes, 'pendentes', v_pendentes, 'continuar_de', v_mes,
                                'pares_de_ontem', v_ontem, 'vistos', v_vistos, 'dias', v_dias);
    end if;

    v_mes := (v_mes + interval '1 month')::date;
    -- corte por tempo: o cliente desiste em 5 s; o mês seguinte fica para a próxima chamada
    if v_mes <= v_corrente and clock_timestamp() - v_inicio >= interval '1500 milliseconds' then
      return jsonb_build_object('mes', v_visto, 'pendentes', 0, 'continuar_de', v_mes,
                                'pares_de_ontem', v_ontem, 'vistos', v_vistos, 'dias', '[]'::jsonb);
    end if;
  end loop;

  return jsonb_build_object('mes', v_visto, 'pendentes', 0, 'continuar_de', null,
                            'pares_de_ontem', v_ontem, 'vistos', v_vistos, 'dias', '[]'::jsonb);
end $$;
revoke all on function public.competitor_hour_fold_lote(integer, date, jsonb) from public, anon, authenticated;
grant execute on function public.competitor_hour_fold_lote(integer, date, jsonb) to service_role;

reset lock_timeout;
