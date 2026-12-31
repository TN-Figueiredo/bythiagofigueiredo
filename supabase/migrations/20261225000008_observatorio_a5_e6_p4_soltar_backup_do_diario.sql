-- =============================================================================
-- MIGRATION MG16: Observatório A5, E6 (dieta do diário do canal próprio), P4: solta o backup da MG15
-- Spec: docs/superpowers/specs/2026-10-12-observatorio-a5/05-canal-proprio.md, seção 7.1 (passo P4)
-- Plano: docs/superpowers/plans/2026-10-13-a5-e6-p4-e-e18-parte-2-dieta-final-plan.md
--
-- APAGA UMA TABELA. Vai sozinha, com o dono, 14 dias ou mais depois da MG15.
-- Não toca o diário (só grava o resultado no comentário dele) nem a cobertura. Nenhum código lê o backup.
--
-- O que faz:
--   1. Uma função auxiliar com as guardas e o drop, sem execute para ninguém.
--   2. UMA instrução: chama a função. Qualquer guarda que falhe desfaz tudo.
--   3. Apaga a função.
-- Backup ausente: não faz nada e avisa. Backup vazio e sem comentário (banco novo, CI): solta sem exigir nada.
-- Backup com linhas: exige o comentário da MG15, 14 dias, a marca do dia, e que os zeros continuem recriáveis.
-- =============================================================================
set lock_timeout = '5s';
set statement_timeout = '120s';

-- >>> MG16 função (início)
-- p_agora existe para o teste escolher a data; a migration passa now().
create or replace function public.yt_own_daily_bkp_soltar(p_agora timestamptz)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_nota text;
  v_m text[];
  v_instante timestamptz;
  v_json jsonb;
  v_linhas bigint;
  v_apagadas bigint;
  v_bytes bigint;
  v_hoje date;
  v_cita text;
  v_site uuid;
  v_sites integer := 0;
  v_orfas bigint := 0;
  v_n bigint;
  v_vazias bigint;
  v_ficaram bigint;
begin
  if p_agora is null then
    raise exception 'yt_own_daily_bkp_soltar: p_agora é obrigatório' using errcode = '22023';
  end if;
  if to_regclass('public.yt_own_video_daily_zeros_bkp') is null then
    return jsonb_build_object('estado', 'sem_tabela');
  end if;
  v_hoje := (p_agora at time zone 'utc')::date;

  -- (1) Nada no banco pode citar o backup.
  select string_agg(p.oid::regprocedure::text, ', ') into v_cita
    from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosrc ilike '%yt_own_video_daily_zeros_bkp%'
     and p.proname <> 'yt_own_daily_bkp_soltar';
  if v_cita is not null then
    raise exception 'MG16 recusada: ainda há função que cita o backup (%)', v_cita;
  end if;
  select string_agg(v.viewname::text, ', ') into v_cita
    from pg_catalog.pg_views v
   where v.schemaname = 'public' and v.definition ilike '%yt_own_video_daily_zeros_bkp%';
  if v_cita is not null then
    raise exception 'MG16 recusada: ainda há visão que cita o backup (%)', v_cita;
  end if;

  select count(*) into v_linhas from public.yt_own_video_daily_zeros_bkp;
  v_bytes := pg_catalog.pg_total_relation_size('public.yt_own_video_daily_zeros_bkp'::regclass);
  v_nota := pg_catalog.obj_description('public.yt_own_video_daily_zeros_bkp'::regclass, 'pg_class');

  -- (2) Banco novo, CI: a MG15 criou a tabela e não apagou nada.
  if v_linhas = 0 and v_nota is null then
    drop table public.yt_own_video_daily_zeros_bkp;
    return jsonb_build_object('estado', 'solto_vazio', 'linhas', 0);
  end if;

  -- (3) O comentário é o que a MG15 anota: "MG15 <instante em UTC> [<um objeto por site>]".
  v_m := regexp_match(coalesce(v_nota, ''), '^MG15 (\S+) (\[.*\])$');
  if v_m is null then
    raise exception 'MG16 recusada: o backup tem % linha(s) e o comentário dele não é o que a MG15 anota. Estado desconhecido: nada foi solto', v_linhas;
  end if;
  begin
    v_instante := v_m[1]::timestamptz;
    v_json := v_m[2]::jsonb;
  exception when others then
    raise exception 'MG16 recusada: não consegui ler o instante ou as contas no comentário do backup. Nada foi solto';
  end;
  select coalesce(sum((e->>'apagadas')::bigint), 0) into v_apagadas from jsonb_array_elements(v_json) as e;
  if v_linhas <> v_apagadas then
    raise exception 'MG16 recusada: o backup tem % linha(s) e a MG15 anotou % apagada(s). Estado desconhecido: nada foi solto', v_linhas, v_apagadas;
  end if;

  -- (4) 14 dias desde a MG15.
  if p_agora < v_instante + interval '14 days' then
    raise exception 'MG16 recusada: a MG15 foi aplicada em %; o backup só pode ser solto a partir de %',
      to_char(v_instante at time zone 'utc', 'YYYY-MM-DD HH24:MI "UTC"'),
      to_char((v_instante + interval '14 days') at time zone 'utc', 'YYYY-MM-DD HH24:MI "UTC"');
  end if;

  -- (5) O dono conferiu o CSV HOJE: ele grava a marca no comentário do diário (o do backup guarda as contas da MG15).
  if coalesce(pg_catalog.obj_description('public.yt_own_video_daily'::regclass, 'pg_class'), '')
       not like '%P4 armada em ' || to_char(v_hoje, 'YYYY-MM-DD') || '%' then
    raise exception 'MG16 recusada: o CSV não foi conferido hoje (o comentário de public.yt_own_video_daily não traz "P4 armada em %"). Conferir o CSV e gravar a marca antes de aplicar',
      to_char(v_hoje, 'YYYY-MM-DD');
  end if;

  -- (6) Por site: os zeros continuam recriáveis sem o backup, o diário não voltou a engordar, a cobertura está viva.
  for v_site in select distinct b.site_id from public.yt_own_video_daily_zeros_bkp b order by 1 loop
    if not exists (select 1 from public.sites s where s.id = v_site) then
      select count(*) into v_n from public.yt_own_video_daily_zeros_bkp b where b.site_id = v_site;
      v_orfas := v_orfas + v_n;
      continue;
    end if;
    v_sites := v_sites + 1;

    select count(*) into v_n
      from public.yt_own_video_daily_zeros_bkp b
     where b.site_id = v_site
       and not exists (select 1 from public.yt_own_video_coverage c
                        where c.site_id = b.site_id and c.youtube_video_id = b.youtube_video_id
                          and c.metric_set = 'base' and b.day_pt between c.covered_from and c.covered_to)
       and not exists (select 1 from public.yt_own_video_daily d
                        where d.youtube_video_id = b.youtube_video_id and d.day_pt = b.day_pt);
    if v_n > 0 then
      raise exception 'MG16 recusada: % dia(s) do backup do site % que a cobertura não recria (fora da cobertura base e sem linha no diário). Nada foi solto', v_n, v_site;
    end if;

    -- O mesmo critério "vazia" de yt_own_daily_apply (MG14) e da MG15.
    select count(*) into v_vazias
      from public.yt_own_video_daily d
     where d.site_id = v_site and d.views is not null and d.views = 0
       and coalesce(d.engaged_views, 0) = 0 and coalesce(d.watch_time_minutes, 0) = 0
       and coalesce(d.likes, 0) = 0 and coalesce(d.comments, 0) = 0 and coalesce(d.shares, 0) = 0
       and coalesce(d.subscribers_gained, 0) = 0 and coalesce(d.subscribers_lost, 0) = 0
       and coalesce(d.card_impressions, 0) = 0;
    select coalesce(sum(coalesce((e->>'vazias')::bigint, 0) - coalesce((e->>'apagadas')::bigint, 0)), 0) into v_ficaram
      from jsonb_array_elements(v_json) as e
     where e->>'site' = v_site::text;
    if v_vazias > v_ficaram then
      raise exception 'MG16 recusada: o diário voltou a ter linhas vazias (% agora; a MG15 tinha deixado %) no site %. O coletor antigo está no ar? Nada foi solto', v_vazias, v_ficaram, v_site;
    end if;

    if not exists (select 1 from public.yt_own_video_coverage c
                    where c.site_id = v_site and c.metric_set = 'base'
                      and c.covered_to >= v_hoje - 5 and c.collected_at > p_agora - interval '36 hours') then
      raise exception 'MG16 recusada: a cobertura do diário do site % não foi gravada nas últimas 36 horas. Nada foi solto', v_site;
    end if;
  end loop;

  drop table public.yt_own_video_daily_zeros_bkp;
  return jsonb_build_object('estado', 'solto', 'agora', p_agora, 'mg15_em', v_instante, 'linhas', v_linhas,
                            'bytes', v_bytes, 'sites', v_sites, 'orfas', v_orfas, 'mg15', v_json);
end $$;

revoke all on function public.yt_own_daily_bkp_soltar(timestamptz) from public, anon, authenticated, service_role;
-- <<< MG16 função (fim)

-- UMA instrução: solta ou recusa.
do $$
declare v jsonb;
begin
  v := public.yt_own_daily_bkp_soltar(now());
  if v->>'estado' = 'sem_tabela' then
    raise notice 'MG16: o backup não existe, nada a fazer';
  else
    raise notice 'MG16: %', v;
  end if;
  if v->>'estado' = 'solto' then
    execute format('comment on table public.yt_own_video_daily is %L',
      'MG16 ' || to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || ' ' || v::text);
  end if;
end $$;

drop function if exists public.yt_own_daily_bkp_soltar(timestamptz);
