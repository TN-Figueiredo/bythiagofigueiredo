-- L105 (T3, migration A): as marcas de views passam de 3 idades (1, 7, 30) para 10 (1, 2, 3, 5, 7, 14, 21, 30, 60, 90).
-- R1: limite de vão de 8 h (idade 1), 36 h (2 a 59) e no mínimo 192 h (60 em diante); assinaturas iguais.
-- R4: canal pausado decide só o alvo até a pausa; com remoção pedida (ou export aberto), fica fora de pending, apply e health.
-- Os três corpos partem de 20261014000004 (a única definição anterior). Idempotente.

set local lock_timeout = '5s';

alter table public.competitor_video_marks drop constraint if exists competitor_video_marks_age_days_check;
alter table public.competitor_video_marks add constraint competitor_video_marks_age_days_check
  check (age_days in (1, 2, 3, 5, 7, 14, 21, 30, 60, 90));
alter table public.competitor_video_mark_misses drop constraint if exists competitor_video_mark_misses_age_days_check;
alter table public.competitor_video_mark_misses add constraint competitor_video_mark_misses_age_days_check
  check (age_days in (1, 2, 3, 5, 7, 14, 21, 30, 60, 90));
comment on table public.competitor_video_marks is 'A5 E4: views (e curtidas e comentários) de um vídeo de concorrente na idade de 1, 2, 3, 5, 7, 14, 21, 30, 60 ou 90 dias, por interpolação linear entre as duas leituras vizinhas. Gravada uma vez, quando a idade fecha; nunca regravada, salvo quando a base da idade do vídeo mudou depois (age_base_at diferente da base atual: a linha é apagada e o par é refeito). Sem linha = não medido (o motivo está em competitor_video_mark_misses).';

create or replace function public.competitor_marks_pending(
  p_now timestamptz, p_rule_version integer, p_limit integer, p_gap_hours_day1 numeric, p_gap_hours numeric
) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with a(age_days, gap) as (
    -- (R1) idade 1: limite do 1º dia; 2 a 59: o limite comum; 60 em diante: no mínimo 192 h (série semanal)
    select i.age_days, make_interval(secs => ((case when i.age_days = 1 then p_gap_hours_day1
             when i.age_days >= 60 then greatest(p_gap_hours, 192) else p_gap_hours end) * 3600)::double precision)
      from unnest(array[1, 2, 3, 5, 7, 14, 21, 30, 60, 90]) as i(age_days)
  ), cand as (
    select v.id as video_id, c.id as channel_id, c.site_id, c.collection_paused_at, c.removal_requested_at, v.discovered_at, v.views_hidden, v.likes_hidden,
           v.comments_disabled, v.missing_since, v.series_tier, a.age_days, a.gap, b.t0, b.t0 + make_interval(days => a.age_days) as t_alvo
      from public.competitor_videos v
      join public.competitor_channels c on c.id = v.competitor_channel_id
      cross join lateral (select greatest(v.published_at, coalesce(v.live_actual_start_at, v.published_at)) as t0) b
      cross join a
     where v.published_at is not null
       and coalesce(v.live_broadcast_content, 'none') not in ('upcoming', 'live')
       and p_now is not null and p_rule_version is not null and p_gap_hours_day1 > 0 and p_gap_hours > 0
       and b.t0 + make_interval(days => a.age_days) <= p_now - interval '30 minutes'
       and not exists (select 1 from public.competitor_video_marks m
                        where m.video_id = v.id and m.age_days = a.age_days and m.age_base_at = b.t0)
       and not exists (select 1 from public.competitor_video_mark_misses x
                        where x.video_id = v.id and x.age_days = a.age_days and x.rule_version >= p_rule_version and x.age_base_at = b.t0)
  ), todos as (
    -- (R4) canal pausado só decide o alvo até a pausa; com remoção pedida ou export aberto, nada
    select c.* from cand c
     where (c.collection_paused_at is null or (c.removal_requested_at is null and c.t_alvo <= c.collection_paused_at
            and not exists (select 1 from public.obs_archive_batches lote where lote.site_id = c.site_id and lote.channel_ref = c.channel_id::text
                              and lote.deleted_at is null and lote.closed_at is null)))
  ), pend as (
    -- decidíveis primeiro (o prazo do motivo já passou), antigos antes: quem só aguarda não trava o topo do lote
    select * from todos order by (t_alvo + gap + interval '1 hour' <= p_now) desc, t0 asc, video_id, age_days
     limit greatest(least(coalesce(p_limit, 500), 2000), 1)
  ), lim as materialized (
    -- o intervalo sem leitura em volta do alvo: da última leitura até o alvo (ou o próprio alvo) à primeira depois dele (ou p_now)
    select p.video_id, p.age_days,
           coalesce((select max(x.taken_at) from (
                       select e.taken_at from public.competitor_video_early e where e.video_id = p.video_id and e.taken_at <= p.t_alvo
                       union all
                       select d.taken_at from public.competitor_video_daily d where d.video_id = p.video_id and d.taken_at <= p.t_alvo) x), p.t_alvo) as ini,
           coalesce((select min(x.taken_at) from (
                       select e.taken_at from public.competitor_video_early e where e.video_id = p.video_id and e.taken_at >= p.t_alvo
                       union all
                       select d.taken_at from public.competitor_video_daily d where d.video_id = p.video_id and d.taken_at >= p.t_alvo) x), p_now) as fim
      from pend p
  ), pausas as materialized (
    -- as interseções do intervalo com as pausas do canal, unidas (pausas sobrepostas contam uma vez)
    select l.video_id, l.age_days, l.ini, l.fim, count(cp.id) as n_pausas,
           range_agg(tstzrange(greatest(cp.paused_at, l.ini), least(coalesce(cp.resumed_at, p_now), l.fim))) filter (where cp.id is not null) as mr
      from lim l
      join pend p on p.video_id = l.video_id and p.age_days = l.age_days
      left join public.competitor_collection_pauses cp
        on cp.competitor_channel_id = p.channel_id
       and cp.paused_at < l.fim and coalesce(cp.resumed_at, p_now) > l.ini
     group by l.video_id, l.age_days, l.ini, l.fim
  ), cruz as materialized (
    -- a pausa só explica o buraco se o MAIOR trecho NÃO pausado dele coubesse no limite do par (revisão Phil 14/10, I1: cada lado da pausa é limitado pela cadência da leitura; a soma dos trechos absolvia de menos)
    select q.video_id, q.age_days,
           (q.n_pausas > 0
            and coalesce((select max(upper(r) - lower(r)) from unnest(tstzmultirange(tstzrange(q.ini, q.fim)) - q.mr) r), interval '0') <= p.gap) as gap_crossed_pause
      from pausas q
      join pend p on p.video_id = q.video_id and p.age_days = q.age_days
  )
  select jsonb_build_object(
    'total_pendentes', (select count(*) from todos),
    'total_decidiveis', (select count(*) from todos where t_alvo + gap + interval '1 hour' <= p_now),
    'pares_em_pausa', (select count(*) from cand where t_alvo > collection_paused_at),
    'itens', coalesce((
      select jsonb_agg(jsonb_build_object(
        'video_id', p.video_id, 'site_id', p.site_id, 'age_days', p.age_days, 'base_at', p.t0, 'target_at', p.t_alvo,
        'discovered_at', p.discovered_at, 'views_hidden', p.views_hidden, 'likes_hidden', p.likes_hidden, 'comments_disabled', p.comments_disabled,
        'missing_since', p.missing_since, 'series_tier', p.series_tier,
        'gap_crossed_pause', coalesce(z.gap_crossed_pause, false),
        'pause_near_target', exists (select 1 from public.competitor_collection_pauses cp
                                      where cp.competitor_channel_id = p.channel_id and cp.paused_at < p.t_alvo
                                        and coalesce(cp.resumed_at, p_now) > p.t_alvo - p.gap),
        'prev_reason', (select x.reason from public.competitor_video_mark_misses x
                         where x.video_id = p.video_id and x.age_days = p.age_days and x.age_base_at = p.t0),
        'first_reading_at', least(
          (select min(e.taken_at) from public.competitor_video_early e where e.video_id = p.video_id),
          (select d.taken_at from public.competitor_video_daily d where d.video_id = p.video_id order by d.snap_date asc limit 1)),
        'last_reading_at', greatest(
          (select max(e.taken_at) from public.competitor_video_early e where e.video_id = p.video_id),
          (select d.taken_at from public.competitor_video_daily d where d.video_id = p.video_id order by d.snap_date desc limit 1)),
        'readings', coalesce((
          select jsonb_agg(jsonb_build_object('t', r.taken_at, 'views', r.views, 'likes', r.likes, 'comments', r.comments) order by r.taken_at)
            from (
              select e.taken_at, e.views, e.likes, e.comments
                from public.competitor_video_early e
               where e.video_id = p.video_id
                 and e.taken_at between p.t_alvo - p.gap - interval '1 hour' and p.t_alvo + p.gap + interval '1 hour'
              union all
              select d.taken_at, d.views, d.likes, d.comments
                from public.competitor_video_daily d
               where d.video_id = p.video_id
                 and d.snap_date between ((p.t_alvo - p.gap) at time zone 'UTC')::date - 2 and ((p.t_alvo + p.gap) at time zone 'UTC')::date + 2
                 and d.taken_at between p.t_alvo - p.gap - interval '1 hour' and p.t_alvo + p.gap + interval '1 hour'
            ) r), '[]'::jsonb)
      ) order by (p.t_alvo + p.gap + interval '1 hour' <= p_now) desc, p.t0 asc, p.video_id, p.age_days)
      from pend p
      left join cruz z on z.video_id = p.video_id and z.age_days = p.age_days), '[]'::jsonb)
  );
$$;
revoke all on function public.competitor_marks_pending(timestamptz, integer, integer, numeric, numeric) from public, anon, authenticated;
grant execute on function public.competitor_marks_pending(timestamptz, integer, integer, numeric, numeric) to service_role;

create or replace function public.competitor_marks_health(p_now timestamptz, p_gap_hours_day1 numeric, p_gap_hours numeric)
returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_now is null or p_gap_hours_day1 is null or p_gap_hours is null or p_gap_hours_day1 <= 0 or p_gap_hours <= 0 then
    raise exception 'competitor_marks_health: p_now, p_gap_hours_day1 e p_gap_hours são obrigatórios e os limites têm de ser positivos';
  end if;
  return (
    with a(age_days, gap) as (
      -- (R1) idade 1: limite do 1º dia; 2 a 59: o limite comum; 60 em diante: no mínimo 192 h (série semanal)
      select i.age_days, make_interval(secs => ((case when i.age_days = 1 then p_gap_hours_day1
               when i.age_days >= 60 then greatest(p_gap_hours, 192) else p_gap_hours end) * 3600)::double precision)
        from unnest(array[1, 2, 3, 5, 7, 14, 21, 30, 60, 90]) as i(age_days)
    )
    select jsonb_build_object(
      'atrasadas', (
        select count(*)
          from public.competitor_videos v
          join public.competitor_channels ch on ch.id = v.competitor_channel_id
          cross join a
         where v.published_at is not null
           and coalesce(v.live_broadcast_content, 'none') not in ('upcoming', 'live')
           and greatest(v.published_at, coalesce(v.live_actual_start_at, v.published_at)) + make_interval(days => a.age_days) + a.gap + interval '48 hours' <= p_now
           and (ch.collection_paused_at is null or (ch.removal_requested_at is null and greatest(v.published_at, coalesce(v.live_actual_start_at, v.published_at)) + make_interval(days => a.age_days) <= ch.collection_paused_at
               and not exists (select 1 from public.obs_archive_batches lote where lote.site_id = ch.site_id and lote.channel_ref = ch.id::text
                                 and lote.deleted_at is null and lote.closed_at is null)))
           and not exists (select 1 from public.competitor_video_marks m where m.video_id = v.id and m.age_days = a.age_days)
           and not exists (select 1 from public.competitor_video_mark_misses x where x.video_id = v.id and x.age_days = a.age_days)),
      'em_duas_tabelas', (
        select count(*) from public.competitor_video_marks m
          join public.competitor_video_mark_misses x on x.video_id = m.video_id and x.age_days = m.age_days),
      'site_divergente', (
        select count(*) from (
          select m.video_id, m.site_id from public.competitor_video_marks m
          union all
          select x.video_id, x.site_id from public.competitor_video_mark_misses x) t
          join public.competitor_videos v on v.id = t.video_id
          join public.competitor_channels c on c.id = v.competitor_channel_id
         where c.site_id <> t.site_id),
      'base_divergente', (
        select count(*) from (
          select m.video_id, m.age_base_at from public.competitor_video_marks m
          union all
          select x.video_id, x.age_base_at from public.competitor_video_mark_misses x) t
          join public.competitor_videos v on v.id = t.video_id
         where v.published_at is not null
           and t.age_base_at is distinct from greatest(v.published_at, coalesce(v.live_actual_start_at, v.published_at))),
      'marcas', (select count(*) from public.competitor_video_marks),
      'faltas', (select count(*) from public.competitor_video_mark_misses)
    )
  );
end $$;
revoke all on function public.competitor_marks_health(timestamptz, numeric, numeric) from public, anon, authenticated;
grant execute on function public.competitor_marks_health(timestamptz, numeric, numeric) to service_role;

create or replace function public.competitor_marks_apply(
  p_marks jsonb, p_misses jsonb, p_rule_version integer, p_now timestamptz, p_gap_hours_day1 numeric, p_gap_hours numeric
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_marks integer := 0;
  v_recusadas integer := 0;
  v_limpas integer := 0;
  v_faltas integer := 0;
  v_faltas_recusadas integer := 0;
  v_refeitas integer := 0;
  v_n integer := 0;
begin
  -- (portão 15/10) Uma execução por vez: duas execuções ao mesmo tempo poderiam deixar o par nas duas tabelas por uma rodada
  -- (READ COMMITTED não enxerga o insert ainda não confirmado da outra). Chave fixa: hashtext('competitor_marks_apply').
  perform pg_advisory_xact_lock(hashtext('competitor_marks_apply'));
  -- Espera o export em curso: obs_archive_register segura a linha do canal (for update) até confirmar o lote. Sem isto o
  -- filtro de canal pausado não enxerga o lote ainda não confirmado e grava depois da foto do arquivo. Mesma ordem da
  -- remoção (canal antes do vídeo); os comandos seguintes (read committed) já veem o lote.
  perform 1 from public.competitor_channels c where c.collection_paused_at is not null order by c.id for share;
  if p_marks is null or jsonb_typeof(p_marks) <> 'array' or p_misses is null or jsonb_typeof(p_misses) <> 'array' or p_rule_version is null then
    raise exception 'competitor_marks_apply: p_marks e p_misses têm de ser listas e p_rule_version é obrigatório';
  end if;

  -- (emenda 1: C-1) a base da idade andou depois da decisão (a transmissão começou, ou a releitura trouxe a estreia):
  -- a linha sai e o par volta a ser pendente. Vídeo sem data não é tocado (não teria como ser refeito).
  -- (emenda 2: m-6 de dados) Sai também a linha de vídeo que HOJE está agendado ou no ar (decidida quando o estado ainda era
  -- nulo): ele não tem idade, e se a transmissão nunca começar a base nunca anda e a linha ficaria para sempre.
  delete from public.competitor_video_marks m
   using public.competitor_videos v
   where v.id = m.video_id
     and ((v.published_at is not null and m.age_base_at <> greatest(v.published_at, coalesce(v.live_actual_start_at, v.published_at)))
          or coalesce(v.live_broadcast_content, 'none') in ('upcoming', 'live'));
  get diagnostics v_n = row_count;
  v_refeitas := v_n;
  delete from public.competitor_video_mark_misses x
   using public.competitor_videos v
   where v.id = x.video_id
     and ((v.published_at is not null and x.age_base_at <> greatest(v.published_at, coalesce(v.live_actual_start_at, v.published_at)))
          or coalesce(v.live_broadcast_content, 'none') in ('upcoming', 'live'));
  get diagnostics v_n = row_count;
  v_refeitas := v_refeitas + v_n;

  with src as (
    select x.* from jsonb_to_recordset(p_marks) as x(
      video_id uuid, age_days smallint, base_at timestamptz, views bigint, likes bigint, comments bigint, likes_hidden boolean,
      comments_disabled boolean, read_before_at timestamptz, read_after_at timestamptz)
  ), ok as (
    select s.*, c.site_id, b.t0
      from src s
      join public.competitor_videos v on v.id = s.video_id
      join public.competitor_channels c on c.id = v.competitor_channel_id
      cross join lateral (select greatest(v.published_at, coalesce(v.live_actual_start_at, v.published_at)) as t0) b
     where v.published_at is not null
       -- (R4, contrato da E10) canal pausado: só alvo até a pausa; com remoção pedida ou export aberto, nada
       and (c.collection_paused_at is null or (c.removal_requested_at is null and b.t0 + make_interval(days => s.age_days::integer) <= c.collection_paused_at
           and not exists (select 1 from public.obs_archive_batches lote where lote.site_id = c.site_id and lote.channel_ref = c.id::text
                             and lote.deleted_at is null and lote.closed_at is null)))
       and coalesce(v.live_broadcast_content, 'none') not in ('upcoming', 'live')
       and s.base_at = b.t0
       and s.read_before_at <= b.t0 + make_interval(days => s.age_days::integer)
       and s.read_after_at >= b.t0 + make_interval(days => s.age_days::integer)
       and s.read_after_at - s.read_before_at <= make_interval(secs => ((case when s.age_days = 1 then p_gap_hours_day1 when s.age_days >= 60 then greatest(p_gap_hours, 192) else p_gap_hours end) * 3600)::double precision)
  ), ins as (
    insert into public.competitor_video_marks
      (video_id, age_days, site_id, views, likes, comments, likes_hidden, comments_disabled, rule_version, gap_hours, age_base_at, read_before_at, read_after_at)
    select o.video_id, o.age_days, o.site_id, o.views, o.likes, o.comments, o.likes_hidden, o.comments_disabled, p_rule_version,
           round((extract(epoch from (o.read_after_at - o.read_before_at)) / 3600)::numeric, 3), o.t0, o.read_before_at, o.read_after_at
      from ok o
    on conflict (video_id, age_days) do nothing
    returning 1
  )
  select (select count(*) from ins), (select count(*) from src) - (select count(*) from ok) into v_marks, v_recusadas;

  delete from public.competitor_video_mark_misses x
   using public.competitor_video_marks m
   where m.video_id = x.video_id and m.age_days = x.age_days;
  get diagnostics v_limpas = row_count;

  with src as (
    select x.* from jsonb_to_recordset(p_misses) as x(video_id uuid, age_days smallint, base_at timestamptz, reason text, since_at timestamptz)
  ), ok as (
    select s.*, c.site_id, b.t0
      from src s
      join public.competitor_videos v on v.id = s.video_id
      join public.competitor_channels c on c.id = v.competitor_channel_id
      cross join lateral (select greatest(v.published_at, coalesce(v.live_actual_start_at, v.published_at)) as t0) b
     where v.published_at is not null
       -- (R4, contrato da E10) canal pausado: só alvo até a pausa; com remoção pedida ou export aberto, nada
       and (c.collection_paused_at is null or (c.removal_requested_at is null and b.t0 + make_interval(days => s.age_days::integer) <= c.collection_paused_at
           and not exists (select 1 from public.obs_archive_batches lote where lote.site_id = c.site_id and lote.channel_ref = c.id::text
                             and lote.deleted_at is null and lote.closed_at is null)))
       and coalesce(v.live_broadcast_content, 'none') not in ('upcoming', 'live')
       and s.base_at = b.t0
       and b.t0 + make_interval(days => s.age_days::integer)
           + make_interval(secs => ((case when s.age_days = 1 then p_gap_hours_day1 when s.age_days >= 60 then greatest(p_gap_hours, 192) else p_gap_hours end) * 3600)::double precision)
           + interval '1 hour' <= p_now
  ), up as (
    insert into public.competitor_video_mark_misses (video_id, age_days, site_id, reason, since_at, rule_version, age_base_at)
    select o.video_id, o.age_days, o.site_id, o.reason, o.since_at, p_rule_version, o.t0 from ok o
     where not exists (select 1 from public.competitor_video_marks m where m.video_id = o.video_id and m.age_days = o.age_days)
    on conflict (video_id, age_days) do update
      set reason = excluded.reason, since_at = excluded.since_at, rule_version = excluded.rule_version,
          age_base_at = excluded.age_base_at, site_id = excluded.site_id, decided_at = now()
      where public.competitor_video_mark_misses.rule_version < excluded.rule_version
    returning 1
  )
  select (select count(*) from up), (select count(*) from src) - (select count(*) from ok) into v_faltas, v_faltas_recusadas;

  return jsonb_build_object(
    'marcas', v_marks, 'marcas_recusadas', v_recusadas, 'faltas', v_faltas, 'faltas_limpas', v_limpas,
    'faltas_recusadas', v_faltas_recusadas, 'refeitas_por_base', v_refeitas,
    'saude', public.competitor_marks_health(p_now, p_gap_hours_day1, p_gap_hours));
end $$;
revoke all on function public.competitor_marks_apply(jsonb, jsonb, integer, timestamptz, numeric, numeric) from public, anon, authenticated;
grant execute on function public.competitor_marks_apply(jsonb, jsonb, integer, timestamptz, numeric, numeric) to service_role;
