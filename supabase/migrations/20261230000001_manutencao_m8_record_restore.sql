-- =============================================================================
-- MIGRATION: Manutenção M8 (L103 / BD2): o registro do ensaio de restauração (comando ensaiar-restauracao).
-- Plano docs/superpowers/plans/2026-12-30-ensaiar-restauracao.md, decisão 2 e T1. Idempotente.
-- =============================================================================

alter table public.obs_archive_restores
  add column if not exists month date,
  add column if not exists manifest_sha256 text;

-- Uma linha por tabela e ensaio. Verde (p_diff = 0) só com o mês selado e números iguais aos do conjunto esperado; vermelho
-- (p_diff > 0) grava mesmo com o mês reaberto, para anular o verde anterior. Sem grant: a chave do app não grava a prova que
-- libera apagar (o comando conecta como postgres).
create or replace function public.obs_archive_record_restore(
  p_site uuid, p_class text, p_table text, p_month date, p_schema_fp text, p_units int, p_rows bigint, p_diff bigint, p_by text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_mes record;
  v_units bigint;
  v_rows numeric;
  v_formato bigint;
  v_id uuid;
begin
  if not exists (select 1 from public.obs_archive_policy() p where p.class = p_class and p.table_name = p_table) then
    return jsonb_build_object('status', 'recusado', 'codigo', 'par_invalido');
  end if;
  -- nulo não passa por comparação: cada parâmetro é exigido aqui
  if p_site is null or p_month is null or p_units is null or p_units <= 0 or p_rows is null or p_rows < 0
     or p_diff is null or p_diff < 0 or coalesce(btrim(p_by), '') = '' then
    return jsonb_build_object('status', 'recusado', 'codigo', 'parametro_invalido');
  end if;
  if p_schema_fp is null
     or p_schema_fp is distinct from public.obs_archive_schema_fp(pg_catalog.to_regclass('public.' || pg_catalog.quote_ident(p_table))) then
    return jsonb_build_object('status', 'recusado', 'codigo', 'esquema_diferente');
  end if;
  select m.sealed_at, m.unsealed_at, m.manifest_sha256 into v_mes from public.obs_archive_months m
   where m.site_id = p_site and m.class = p_class and m.table_name = p_table and m.month = p_month
     for share;
  if not found then
    return jsonb_build_object('status', 'recusado', 'codigo', 'mes_sem_registro');
  end if;
  if p_diff = 0 then
    if p_rows = 0 then
      return jsonb_build_object('status', 'recusado', 'codigo', 'sem_linhas');
    end if;
    if v_mes.sealed_at is null or v_mes.unsealed_at is not null then
      return jsonb_build_object('status', 'recusado', 'codigo', 'nao_selado');
    end if;
    -- o conjunto esperado (decisão 4, passo 2): versão corrente com linha, sem expurgo, sem perda, de canal não removido
    select count(*), coalesce(sum(u.row_count), 0), count(*) filter (where u.schema_fp is distinct from p_schema_fp)
      into v_units, v_rows, v_formato
      from public.obs_archive_current_units(p_site, p_class, p_month) u
     where u.table_name = p_table and u.row_count > 0 and u.purged_at is null and u.lost_at is null
       and not (public.obs_archive_channel_is_removed(p_site, u.channel_ref) ->> 'removido')::boolean;
    if v_formato > 0 then
      return jsonb_build_object('status', 'recusado', 'codigo', 'esquema_diferente');
    end if;
    if p_units <> v_units or p_rows <> v_rows then
      return jsonb_build_object('status', 'recusado', 'codigo', 'contagem_divergente');
    end if;
  end if;
  insert into public.obs_archive_restores (site_id, class, table_name, schema_fp, origem, chave, units_checked, rows_restored, diff_rows,
                                           done_by, month, manifest_sha256)
  values (p_site, p_class, p_table, p_schema_fp, 'b2', 'cofre', p_units, p_rows, p_diff, p_by, p_month, v_mes.manifest_sha256)
  returning id into v_id;
  return jsonb_build_object('status', 'ok', 'id', v_id);
end $$;
revoke all on function public.obs_archive_record_restore(uuid, text, text, date, text, int, bigint, bigint, text)
  from public, anon, authenticated, service_role;
