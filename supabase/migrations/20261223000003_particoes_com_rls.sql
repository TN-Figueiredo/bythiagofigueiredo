-- =============================================================================
-- MIGRATION: particoes_com_rls
-- public.link_clicks_2027_01 nasceu sem RLS e anon tem select/insert/delete nela (conferido em produção em 23/12).
-- As funções que criam partição de link_clicks e linktree_events não ligavam RLS. Aqui: (1) liga RLS em toda partição
-- que estiver sem; (2) as três funções passam a ligar no mesmo passo. Corpos copiados de produção
-- (pg_get_functiondef, 23/12); a única mudança é o ALTER TABLE ... ENABLE ROW LEVEL SECURITY depois do CREATE.
-- Partição não tem policy própria (nenhuma das existentes tem): o acesso é pela mãe, com as policies dela. Os grants
-- vêm do default privileges, iguais aos das partições existentes.
-- Quem lê e grava (rota /go, crons, webhook SES, CMS) usa a chave de serviço, pela tabela-mãe.
-- Idempotente. Nenhuma linha é alterada.
--
-- Volta atrás (só por nova migration): recriar as três funções sem a linha ENABLE ROW LEVEL SECURITY (corpo em
-- 20260520000002_linktree_analytics.sql; create_link_clicks_partition em 20260507000001_schema.sql). `create or
-- replace` mantém a ACL. Não desligar o RLS das partições: reabriria o acesso anônimo.
--
-- Conferência depois do envio (esperado: 0 linhas; e as três funções só com postgres e service_role):
--   select c.oid::regclass from pg_inherits i join pg_class c on c.oid = i.inhrelid
--    where i.inhparent in ('public.link_clicks'::regclass, 'public.linktree_events'::regclass) and not c.relrowsecurity;
--   select proname, proacl, prosrc ~* 'enable row level security' as liga_rls from pg_proc
--    where pronamespace = 'public'::regnamespace
--      and proname in ('create_link_clicks_partition', 'create_linktree_events_partition', 'create_monthly_partitions');
-- =============================================================================

set lock_timeout = '3s';

-- 1. Partições já criadas sem RLS (pelo catálogo, sem nome fixo).
do $$
declare
  r record;
begin
  for r in
    select n.nspname, c.relname
      from pg_catalog.pg_inherits i
      join pg_catalog.pg_class c on c.oid = i.inhrelid
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where i.inhparent in (pg_catalog.to_regclass('public.link_clicks'), pg_catalog.to_regclass('public.linktree_events'))
       and not c.relrowsecurity
  loop
    execute pg_catalog.format('alter table %I.%I enable row level security', r.nspname, r.relname);
  end loop;
end $$;

-- 2. Quem cria partição liga o RLS no mesmo passo.
CREATE OR REPLACE FUNCTION public.create_link_clicks_partition(p_partition_name text, p_start_date text, p_end_date text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS %I PARTITION OF link_clicks FOR VALUES FROM (%L) TO (%L)',
    p_partition_name,
    p_start_date,
    p_end_date
  );
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', p_partition_name);
  RETURN p_partition_name;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_linktree_events_partition(p_partition_name text, p_start_date text, p_end_date text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relname = p_partition_name AND n.nspname = 'public'
  ) THEN
    EXECUTE format(
      'CREATE TABLE public.%I PARTITION OF public.linktree_events FOR VALUES FROM (%L) TO (%L)',
      p_partition_name, p_start_date, p_end_date
    );
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', p_partition_name);
    RETURN 'created';
  END IF;
  RETURN 'exists';
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_monthly_partitions(p_months_ahead integer DEFAULT 3)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_month      date;
  v_start      date;
  v_end        date;
  v_suffix     text;
  v_tbl        text;
BEGIN
  FOR i IN 0..p_months_ahead LOOP
    v_month  := date_trunc('month', now()) + (i || ' months')::interval;
    v_start  := v_month;
    v_end    := v_month + interval '1 month';
    v_suffix := to_char(v_month, 'YYYY_MM');
    -- link_clicks partition (existing)
    v_tbl := 'link_clicks_' || v_suffix;
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relname = v_tbl AND n.nspname = 'public'
    ) THEN
      EXECUTE format(
        'CREATE TABLE public.%I PARTITION OF public.link_clicks
           FOR VALUES FROM (%L) TO (%L)',
        v_tbl, v_start, v_end
      );
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_tbl);
    END IF;
    -- linktree_events partition (NEW)
    v_tbl := 'linktree_events_' || v_suffix;
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relname = v_tbl AND n.nspname = 'public'
    ) THEN
      EXECUTE format(
        'CREATE TABLE public.%I PARTITION OF public.linktree_events
           FOR VALUES FROM (%L) TO (%L)',
        v_tbl, v_start, v_end
      );
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_tbl);
    END IF;
  END LOOP;
END;
$function$;

-- 3. Quem executa: já é assim em produção (20261012000004); `create or replace` preserva a ACL, fica dito aqui.
revoke all on function public.create_link_clicks_partition(text, text, text) from public, anon, authenticated;
revoke all on function public.create_linktree_events_partition(text, text, text) from public, anon, authenticated;
revoke all on function public.create_monthly_partitions(integer) from public, anon, authenticated;
grant execute on function public.create_link_clicks_partition(text, text, text) to service_role;
grant execute on function public.create_linktree_events_partition(text, text, text) to service_role;
grant execute on function public.create_monthly_partitions(integer) to service_role;

reset lock_timeout;
