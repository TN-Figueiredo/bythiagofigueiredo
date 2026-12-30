-- =============================================================================
-- MIGRATION: manutenção M2, sétimo dia: remove as três tabelas antigas (a volta atrás da conversão).
-- Guarda: recusa se alguma conversão COM LINHAS tem menos de 7 dias, ou se a antiga não tem exatamente as linhas copiadas
-- (alguém gravou nela depois). Sem a antiga: nada a fazer.
-- =============================================================================
set lock_timeout = '5s';
do $$
declare
  r record;
  v_n bigint;
begin
  for r in select c.table_name, c.old_table, c.converted_at, c.rows_copied from public.obs_partition_conversions c
            where c.table_name in ('public.competitor_video_daily', 'public.competitor_video_early', 'public.competitor_video_hourly') loop
    if pg_catalog.to_regclass(r.old_table) is null then continue; end if;
    -- antiga vazia não é volta atrás de nada: sai já (é o caso de todo banco novo: CI, db reset, e a early e a horária de hoje)
    if r.rows_copied > 0 and r.converted_at > pg_catalog.now() - interval '7 days' then
      raise exception 'M2:antes_do_setimo_dia: %', r.table_name using errcode = 'P0001', detail = 'convertida em ' || r.converted_at::text;
    end if;
    execute pg_catalog.format('select count(*) from %s', r.old_table) into v_n;
    if v_n <> r.rows_copied then
      raise exception 'M2:antiga_mudou: %', r.old_table using errcode = 'P0001', detail = pg_catalog.format('%s linhas; copiadas %s', v_n, r.rows_copied);
    end if;
    execute pg_catalog.format('drop table %s', pg_catalog.to_regclass(r.old_table)::text);
  end loop;
end $$;
notify pgrst, 'reload schema';
