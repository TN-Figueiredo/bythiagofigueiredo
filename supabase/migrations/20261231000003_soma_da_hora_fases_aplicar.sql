-- =============================================================================
-- MIGRATION: soma da hora (E15, parte 2), T1a: coluna `fases` e `competitor_hour_fold_aplicar`.
-- Plano docs/superpowers/plans/2026-12-31-soma-da-hora.md. O TS calcula as parcelas por (vídeo, dia); aqui elas entram
-- uma vez no mapa: só soma o par que o registro aceitou nesta transação. Idempotente.
-- =============================================================================

set lock_timeout = '5s';

-- Como o par foi somado: 1 = lançamento, 2 = depois, 4 = somado como short, 8 = fora por idade, 16 = fora por falta de data ou formato.
alter table public.competitor_hour_fold_log add column if not exists fases smallint not null default 0;
alter table public.competitor_hour_fold_log drop constraint if exists competitor_hour_fold_log_fases_check;
alter table public.competitor_hour_fold_log add constraint competitor_hour_fold_log_fases_check check (fases between 0 and 31);

create or replace function public.competitor_hour_fold_aplicar(p_dias jsonb)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_somados integer := 0; v_validos integer := 0; v_ausentes integer := 0; v_congelados integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('competitor_hour_fold'));  -- duas execuções entram em fila

  -- o lote inteiro é recusado antes de qualquer gravação
  if jsonb_typeof(p_dias) is distinct from 'array' then raise exception 'lote_invalido'; end if;
  if exists (select 1 from jsonb_array_elements(p_dias) d(x)
              where jsonb_typeof(d.x->'video_id') is distinct from 'string' or jsonb_typeof(d.x->'day') is distinct from 'string'
                 or jsonb_typeof(d.x->'parcelas') is distinct from 'array' or jsonb_typeof(d.x->'fases') is distinct from 'number') then
    raise exception 'lote_invalido';
  end if;
  if exists (select 1 from jsonb_array_elements(p_dias) d(x)
              where (d.x->>'fases')::numeric not between 0 and 31 or (d.x->>'fases')::numeric % 1 <> 0) then
    raise exception 'lote_invalido';
  end if;
  if exists (select 1 from jsonb_array_elements(p_dias) d(x)
              group by (d.x->>'video_id')::uuid, (d.x->>'day')::date having count(*) > 1) then
    raise exception 'lote_invalido';
  end if;
  if exists (select 1 from jsonb_array_elements(p_dias) d(x), jsonb_array_elements(d.x->'parcelas') p(x)
              where coalesce(p.x->>'phase', '') not in ('lancamento', 'depois') or jsonb_typeof(p.x->'casas') is distinct from 'array') then
    raise exception 'lote_invalido';
  end if;
  -- fase repetida no item, ou bits 1 e 2 que não batem com as parcelas
  if exists (select 1 from jsonb_array_elements(p_dias) d(x),
                  lateral (select count(*) as n, count(distinct p.x->>'phase') as distintas,
                                  coalesce(bool_or(p.x->>'phase' = 'lancamento'), false) as tem_l,
                                  coalesce(bool_or(p.x->>'phase' = 'depois'), false) as tem_d
                             from jsonb_array_elements(d.x->'parcelas') p(x)) s
              where s.n <> s.distintas
                 or s.tem_l <> (((d.x->>'fases')::numeric::integer & 1) <> 0)
                 or s.tem_d <> (((d.x->>'fases')::numeric::integer & 2) <> 0)) then
    raise exception 'lote_invalido';
  end if;
  if exists (select 1 from jsonb_array_elements(p_dias) d(x), jsonb_array_elements(d.x->'parcelas') p(x),
                  jsonb_array_elements(p.x->'casas') c(x)
              where jsonb_typeof(c.x->'i') is distinct from 'number' or (c.x->'n') is distinct from '1'::jsonb) then
    raise exception 'lote_invalido';
  end if;
  if exists (select 1 from jsonb_array_elements(p_dias) d(x), jsonb_array_elements(d.x->'parcelas') p(x),
                  jsonb_array_elements(p.x->'casas') c(x)
              where (c.x->>'i')::numeric not between 0 and 167 or (c.x->>'i')::numeric % 1 <> 0) then
    raise exception 'lote_invalido';
  end if;
  if exists (select 1 from jsonb_array_elements(p_dias) d(x), jsonb_array_elements(d.x->'parcelas') p(x),
                  jsonb_array_elements(p.x->'casas') c(x)
              group by (d.x->>'video_id')::uuid, (d.x->>'day')::date, p.x->>'phase', (c.x->>'i')::numeric having count(*) > 1) then
    raise exception 'lote_invalido';
  end if;

  -- campo que não veio não vira zero: a soma é a única cópia depois que a hora sai
  if exists (select 1 from jsonb_array_elements(p_dias) d(x), jsonb_array_elements(d.x->'parcelas') p(x),
                  unnest(array['video_days_views', 'video_days_likes', 'video_days_comments',
                               'long_intervals', 'long_views', 'long_likes', 'long_comments',
                               'neg_views_n', 'neg_views_sum', 'neg_likes_n', 'neg_likes_sum', 'neg_comments_n', 'neg_comments_sum']) k(campo)
              where jsonb_typeof(p.x->k.campo) is distinct from 'number')
     or exists (select 1 from jsonb_array_elements(p_dias) d(x), jsonb_array_elements(d.x->'parcelas') p(x),
                     jsonb_array_elements(p.x->'casas') c(x)
                 where not (c.x ?& array['v', 'l', 'c', 'sv', 'sl', 'sc'])) then
    raise exception 'lote_invalido';
  end if;
  -- o registro tem de dizer o mesmo que as parcelas (é o que a conferência 3.2b compara)
  if exists (select 1 from jsonb_array_elements(p_dias) d(x),
                  lateral (select coalesce(sum(jsonb_array_length(p.x->'casas')), 0) as limpos,
                                  coalesce(sum((p.x->>'long_intervals')::numeric), 0) as longos
                             from jsonb_array_elements(d.x->'parcelas') p(x)) s
              where d.x->'intervals_clean' is distinct from to_jsonb(s.limpos)
                 or d.x->'intervals_long' is distinct from to_jsonb(s.longos)) then
    raise exception 'lote_invalido';
  end if;

  -- mesma ordem de travas da remoção de canal (canal, depois vídeo): sem impasse, e ninguém apaga o vídeo no meio
  perform 1 from public.competitor_channels ch
   where ch.id in (select v.competitor_channel_id from jsonb_array_elements(p_dias) d(x)
                     join public.competitor_videos v on v.id = (d.x->>'video_id')::uuid)
   order by ch.id for key share;
  perform 1 from public.competitor_videos v
   where v.id in (select (d.x->>'video_id')::uuid from jsonb_array_elements(p_dias) d(x))
   order by v.id for key share;

  -- vídeo que não existe e vídeo congelado ficam de fora (o gatilho da guarda desfaria o lote inteiro)
  select count(*) filter (where v.id is null), count(*) filter (where v.archive_frozen_at is not null),
         count(*) filter (where v.id is not null and v.archive_frozen_at is null)
    into v_ausentes, v_congelados, v_validos
    from jsonb_array_elements(p_dias) d(x)
    left join public.competitor_videos v on v.id = (d.x->>'video_id')::uuid;

  if exists (
    select 1
      from jsonb_array_elements(p_dias) d(x)
      cross join lateral jsonb_array_elements(d.x->'parcelas') p(x)
      join public.competitor_videos v on v.id = (d.x->>'video_id')::uuid and v.archive_frozen_at is null
      join public.competitor_channel_hour_map m
        on m.competitor_channel_id = v.competitor_channel_id and m.month = date_trunc('month', (d.x->>'day')::date::timestamp)::date
       and m.format = case when v.is_short then 'short' else 'longo' end and m.phase = p.x->>'phase'
     where m.rule_version <> 1
       and not exists (select 1 from public.competitor_hour_fold_log l where l.video_id = v.id and l.day = (d.x->>'day')::date)
  ) then
    raise exception 'versao_misturada';
  end if;

  -- um comando só: o "outro dia no registro" enxerga o banco de antes do insert, isto é, sem os pares aceitos agora
  with itens as materialized (
    select v.id as video_id, (d.x->>'day')::date as day, ch.id as canal, ch.site_id, v.is_short,
           (d.x->>'intervals_clean')::smallint as limpos, (d.x->>'intervals_long')::smallint as longos,
           (((d.x->>'fases')::numeric::integer & 27) | case when v.is_short then 4 else 0 end)::smallint as fases,
           d.x->'parcelas' as parcelas
      from jsonb_array_elements(p_dias) d(x)
      join public.competitor_videos v on v.id = (d.x->>'video_id')::uuid and v.archive_frozen_at is null
      join public.competitor_channels ch on ch.id = v.competitor_channel_id
  ), aceitos as (
    insert into public.competitor_hour_fold_log (video_id, day, site_id, intervals_clean, intervals_long, fases)
    select i.video_id, i.day, i.site_id, i.limpos, i.longos, i.fases from itens i
    on conflict (video_id, day) do nothing
    returning video_id, day
  ), parc as materialized (
    -- `is_short` nulo não vira formato: a parcela é recusada pelo not null do mapa em vez de cair em "longo"
    select i.canal, i.site_id, date_trunc('month', i.day::timestamp)::date as month,
           case i.is_short when true then 'short' when false then 'longo' end as format,
           p.x->>'phase' as phase, i.video_id, i.fases, p.x as parcela
      from itens i
      join aceitos a on a.video_id = i.video_id and a.day = i.day
      cross join lateral jsonb_array_elements(i.parcelas) p(x)
  ), novos as (
    select q.canal, q.month, q.format, q.phase, q.video_id,
           not exists (select 1 from public.competitor_hour_fold_log l
                        where l.video_id = q.video_id and l.day >= q.month and l.day < (q.month + interval '1 month')::date
                          and (l.fases & case q.phase when 'lancamento' then 1 else 2 end) <> 0
                          and (l.fases & 4) = (q.fases & 4)) as novo
      from parc q
  ), videos as (
    select canal, month, format, phase, (count(distinct video_id) filter (where novo))::integer as videos
      from novos group by canal, month, format, phase
  ), grupos as (
    select canal, site_id, month, format, phase,
           coalesce(sum((parcela->>'video_days_views')::integer), 0)::integer as video_days_views,
           coalesce(sum((parcela->>'video_days_likes')::integer), 0)::integer as video_days_likes,
           coalesce(sum((parcela->>'video_days_comments')::integer), 0)::integer as video_days_comments,
           coalesce(sum((parcela->>'long_intervals')::integer), 0)::integer as long_intervals,
           coalesce(sum((parcela->>'long_views')::bigint), 0)::bigint as long_views,
           coalesce(sum((parcela->>'long_likes')::bigint), 0)::bigint as long_likes,
           coalesce(sum((parcela->>'long_comments')::bigint), 0)::bigint as long_comments,
           coalesce(sum((parcela->>'neg_views_n')::integer), 0)::integer as neg_views_n,
           coalesce(sum((parcela->>'neg_views_sum')::bigint), 0)::bigint as neg_views_sum,
           coalesce(sum((parcela->>'neg_likes_n')::integer), 0)::integer as neg_likes_n,
           coalesce(sum((parcela->>'neg_likes_sum')::bigint), 0)::bigint as neg_likes_sum,
           coalesce(sum((parcela->>'neg_comments_n')::integer), 0)::integer as neg_comments_n,
           coalesce(sum((parcela->>'neg_comments_sum')::bigint), 0)::bigint as neg_comments_sum
      from parc group by canal, site_id, month, format, phase
  ), casas as (
    select q.canal, q.month, q.format, q.phase, (c.x->>'i')::numeric::integer as i,
           sum((c.x->>'v')::bigint) as v, sum((c.x->>'l')::integer) as l, sum((c.x->>'c')::integer) as c,
           sum((c.x->>'sv')::double precision) as sv, sum((c.x->>'sl')::double precision) as sl,
           sum((c.x->>'sc')::double precision) as sc, count(*) as n
      from parc q cross join lateral jsonb_array_elements(q.parcela->'casas') c(x)
     group by q.canal, q.month, q.format, q.phase, 5
  ), vetores as (
    select g.canal, g.month, g.format, g.phase,
           array_agg(coalesce(c.v, 0)::bigint order by s.i) as views_sum,
           array_agg(coalesce(c.l, 0)::integer order by s.i) as likes_sum,
           array_agg(coalesce(c.c, 0)::integer order by s.i) as comments_sum,
           array_agg(coalesce(c.sv, 0)::real order by s.i) as views_share,
           array_agg(coalesce(c.sl, 0)::real order by s.i) as likes_share,
           array_agg(coalesce(c.sc, 0)::real order by s.i) as comments_share,
           array_agg(coalesce(c.n, 0)::integer order by s.i) as n_intervals
      from grupos g
      cross join generate_series(0, 167) s(i)
      left join casas c on c.canal = g.canal and c.month = g.month and c.format is not distinct from g.format and c.phase = g.phase and c.i = s.i
     group by g.canal, g.month, g.format, g.phase
  ), gravados as (
    insert into public.competitor_channel_hour_map as m (
      competitor_channel_id, month, format, phase, site_id,
      views_sum, likes_sum, comments_sum, views_share, likes_share, comments_share, n_intervals,
      video_days_views, video_days_likes, video_days_comments, videos,
      long_intervals, long_views, long_likes, long_comments,
      neg_views_n, neg_views_sum, neg_likes_n, neg_likes_sum, neg_comments_n, neg_comments_sum, rule_version)
    select g.canal, g.month, g.format, g.phase, g.site_id,
           t.views_sum, t.likes_sum, t.comments_sum, t.views_share, t.likes_share, t.comments_share, t.n_intervals,
           g.video_days_views, g.video_days_likes, g.video_days_comments, n.videos,
           g.long_intervals, g.long_views, g.long_likes, g.long_comments,
           g.neg_views_n, g.neg_views_sum, g.neg_likes_n, g.neg_likes_sum, g.neg_comments_n, g.neg_comments_sum, 1
      from grupos g
      join vetores t on t.canal = g.canal and t.month = g.month and t.format is not distinct from g.format and t.phase = g.phase
      join videos n on n.canal = g.canal and n.month = g.month and n.format is not distinct from g.format and n.phase = g.phase
    on conflict (competitor_channel_id, month, format, phase) do update set
      views_sum      = (select array_agg(u.a + u.b order by u.o) from unnest(m.views_sum, excluded.views_sum) with ordinality u(a, b, o)),
      likes_sum      = (select array_agg(u.a + u.b order by u.o) from unnest(m.likes_sum, excluded.likes_sum) with ordinality u(a, b, o)),
      comments_sum   = (select array_agg(u.a + u.b order by u.o) from unnest(m.comments_sum, excluded.comments_sum) with ordinality u(a, b, o)),
      views_share    = (select array_agg(u.a + u.b order by u.o) from unnest(m.views_share, excluded.views_share) with ordinality u(a, b, o)),
      likes_share    = (select array_agg(u.a + u.b order by u.o) from unnest(m.likes_share, excluded.likes_share) with ordinality u(a, b, o)),
      comments_share = (select array_agg(u.a + u.b order by u.o) from unnest(m.comments_share, excluded.comments_share) with ordinality u(a, b, o)),
      n_intervals    = (select array_agg(u.a + u.b order by u.o) from unnest(m.n_intervals, excluded.n_intervals) with ordinality u(a, b, o)),
      video_days_views = m.video_days_views + excluded.video_days_views,
      video_days_likes = m.video_days_likes + excluded.video_days_likes,
      video_days_comments = m.video_days_comments + excluded.video_days_comments,
      videos = m.videos + excluded.videos,
      long_intervals = m.long_intervals + excluded.long_intervals,
      long_views = m.long_views + excluded.long_views,
      long_likes = m.long_likes + excluded.long_likes,
      long_comments = m.long_comments + excluded.long_comments,
      neg_views_n = m.neg_views_n + excluded.neg_views_n,
      neg_views_sum = m.neg_views_sum + excluded.neg_views_sum,
      neg_likes_n = m.neg_likes_n + excluded.neg_likes_n,
      neg_likes_sum = m.neg_likes_sum + excluded.neg_likes_sum,
      neg_comments_n = m.neg_comments_n + excluded.neg_comments_n,
      neg_comments_sum = m.neg_comments_sum + excluded.neg_comments_sum,
      rule_version = 1,
      updated_at = now()
    returning 1
  )
  select count(*) into v_somados from aceitos;

  return jsonb_build_object('somados', v_somados, 'repetidos', v_validos - v_somados, 'ausentes', v_ausentes, 'congelados', v_congelados);
end $$;
revoke all on function public.competitor_hour_fold_aplicar(jsonb) from public, anon, authenticated;
grant execute on function public.competitor_hour_fold_aplicar(jsonb) to service_role;

reset lock_timeout;
