-- =============================================================================
-- MIGRATION: Manutenção M8 (L103 / BD2): a página do Arquivo diz o mesmo que o portão sobre o ensaio de restauração.
-- Cópia de obs_archive_pagina da M5 (20261027000003); só o bloco `recuperacao` muda. Depende da coluna `month` (20261230000001).
-- Idempotente.
-- =============================================================================

create or replace function public.obs_archive_pagina(p_site uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_hoje date := public.obs_archive_hoje_sp();
  v_agora timestamptz := public.obs_archive_agora();
  v_teto date := pg_catalog.date_trunc('month', public.obs_archive_hoje_sp())::date;
  v_meses jsonb; v_prog jsonb := '[]'::jsonb;
  g record; v_esp integer; v_pro integer; v_per integer;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
      'class', x.cl, 'table_name', x.tb, 'month', x.mes, 'devido_em', public.obs_archive_due_on(x.mes, x.mg), 'tem_linha', m.id is not null,
      'sealed_at', m.sealed_at, 'sealed_kind', m.sealed_kind, 'unsealed_at', m.unsealed_at, 'unsealed_reason', m.unsealed_reason,
      'nas_attested_at', m.nas_attested_at, 'manifest_nas_withdrawn_at', m.manifest_nas_withdrawn_at,
      'b2_attested_at', m.b2_attested_at, 'b2_attested_via', m.b2_attested_via, 'b2_forja_ok_at', m.b2_forja_ok_at, 'b2_dono_ok_at', m.b2_dono_ok_at,
      'b2_forja_diverged_at', m.b2_forja_diverged_at, 'b2_withdrawn_at', m.b2_withdrawn_at, 'b2_withdrawn_reason', m.b2_withdrawn_reason,
      'b2_last_attempt_at', m.b2_last_attempt_at, 'b2_last_attempt_result', m.b2_last_attempt_result,
      'detached_at', m.detached_at, 'dropped_at', m.dropped_at, 'closed_at', m.closed_at,
      'rows_total', m.rows_total, 'units_total', m.units_total, 'units_empty', m.units_empty, 'days_measured', m.days_measured, 'days_in_month', m.days_in_month,
      'rows_dropped', m.rows_dropped, 'bytes_freed', m.bytes_freed,
      -- a coluna é da M6: lida pelo jsonb da linha, então existe ou não sem quebrar esta função nem a ordem do deploy
      'reattach_out_of_order', coalesce((pg_catalog.to_jsonb(m) ->> 'reattach_out_of_order')::boolean, false),
      -- lista fechada de chaves, SEM `por` (uuid de pessoa; Phil r3 N5): nunca o jsonb inteiro de obs_archive_b2_month_state
      'b2', (select coalesce(pg_catalog.jsonb_object_agg(e.key, e.value), '{}'::jsonb)
               from pg_catalog.jsonb_each(public.obs_archive_b2_month_state(p_site, x.cl, x.mes)) e
              where e.key in ('atestada_em', 'via', 'forja_ok_at', 'dono_ok_at', 'forja_divergiu_em', 'retirada', 'ultima_tentativa', 'idade_dias'))
    ) order by x.cl, x.tb, x.mes desc), '[]'::jsonb)
    into v_meses
    from (select p.class as cl, p.table_name as tb, p.seal_margin_days as mg, gs.mes
            from public.obs_archive_policy() p
            cross join lateral (select greatest(coalesce((select sw.first_month from public.obs_archive_switch sw where sw.site_id = p_site and sw.class = p.class), date '2026-10-01'), date '2026-10-01') as ini) i
            cross join lateral (select s::date as mes from generate_series(greatest(i.ini, (v_teto - interval '239 months')::date), v_teto, interval '1 month') s) gs
           where p.class in ('horaria', 'serie', 'texto')) x
    left join public.obs_archive_months m on m.site_id = p_site and m.class = x.cl and m.table_name = x.tb and m.month = x.mes;

  -- o progresso de cópia, só dos (classe, mês) SEM selo: o devido de verdade contra o conjunto corrente; canal pronto = todas as suas tabelas terminadas
  for g in
    select distinct p.class as cl, gs.mes
      from public.obs_archive_policy() p
      cross join lateral (select greatest(coalesce((select sw.first_month from public.obs_archive_switch sw where sw.site_id = p_site and sw.class = p.class), date '2026-10-01'), date '2026-10-01') as ini) i
      cross join lateral (select s::date as mes from generate_series(greatest(i.ini, (v_teto - interval '239 months')::date), v_teto, interval '1 month') s) gs
     where p.class in ('horaria', 'serie', 'texto')
       and not exists (select 1 from public.obs_archive_months m where m.site_id = p_site and m.class = p.class and m.month = gs.mes and m.sealed_at is not null and m.unsealed_at is null)
     order by 1, 2
  loop
    with cu as (select * from public.obs_archive_current_units(p_site, g.cl, g.mes)),
         por_canal as (
           select e.channel_ref,
                  bool_and(exists (select 1 from cu where cu.table_name = e.table_name and cu.channel_ref = e.channel_ref
                                      and public.obs_archive_is_terminal(cu.received_at, cu.redo_reason, cu.row_count, cu.lost_at, cu.purged_at))) as pronto,
                  bool_or(exists (select 1 from cu where cu.table_name = e.table_name and cu.channel_ref = e.channel_ref and cu.lost_at is not null)) as perdido
             from public.obs_archive_expected_units(p_site, g.cl, g.mes) e group by e.channel_ref)
    select count(*), count(*) filter (where pronto), count(*) filter (where perdido) into v_esp, v_pro, v_per from por_canal;
    v_prog := v_prog || jsonb_build_object('class', g.cl, 'month', g.mes, 'canais_esperados', v_esp, 'canais_prontos', v_pro, 'canais_perdidos', v_per);
  end loop;

  return jsonb_build_object(
    'versao', 1, 'lido_em', v_agora, 'hoje', v_hoje,
    'casa', coalesce((select jsonb_agg(jsonb_build_object('worker', h.worker, 'last_poll_at', h.last_poll_at, 'updated_at', h.updated_at, 'version', h.version,
              'machine_time', h.machine_time, 'stopped_at_cap', h.stopped_at_cap, 'nas_ok', h.nas_ok, 'nas_checked_at', h.nas_checked_at, 'last_error', h.last_error,
              'livre_bytes', h.free_bytes, 'total_bytes', h.total_bytes, 'sentinel_ok', h.sentinel_ok, 'mounts_ok', h.mounts_ok) order by h.worker)
              from public.obs_archive_heartbeat h where h.site_id = p_site), '[]'::jsonb),
    'classes', coalesce((select jsonb_agg(jsonb_build_object('class', k.class, 'first_month', s.first_month, 'released', k.released,
              'window_months', k.window_months, 'seal_margin_days', k.seal_margin_days, 'wait_days', k.wait_days) order by k.class)
              from (select distinct on (p.class) p.class, p.released, p.window_months, p.seal_margin_days, p.wait_days
                      from public.obs_archive_policy() p where p.class in ('horaria', 'serie', 'texto') order by p.class, p.table_name) k
              left join public.obs_archive_switch s on s.site_id = p_site and s.class = k.class), '[]'::jsonb),
    'online_since', coalesce((select jsonb_agg(jsonb_build_object('class', o.class, 'table_name', o.table_name, 'online_since', o.online_since, 'divergencia', o.divergencia)
              order by o.table_name) from public.obs_archive_online_since(p_site) o), '[]'::jsonb),
    'meses', v_meses, 'progresso', v_prog,
    'recuperacao', coalesce((select jsonb_agg(jsonb_build_object('class', t.class, 'table_name', t.table_name, 'done_at', r.done_at, 'schema_fp', r.schema_fp,
              'schema_fp_atual', public.obs_archive_schema_fp(pg_catalog.to_regclass('public.' || pg_catalog.quote_ident(t.table_name))), 'diff_rows', r.diff_rows,
              -- a mesma regra do mês da condição 7 do portão: vermelho sem verde posterior do MESMO mês; no empate o vermelho vence
              'meses_vermelhos', coalesce((select jsonb_agg(distinct v.month order by v.month) from public.obs_archive_restores v
                    where v.site_id = p_site and v.class = t.class and v.table_name = t.table_name and v.month is not null
                      and v.units_checked > 0 and (v.diff_rows <> 0 or v.rows_restored <= 0)
                      and not exists (select 1 from public.obs_archive_restores verde
                                       where verde.site_id = p_site and verde.class = t.class and verde.table_name = t.table_name and verde.month = v.month
                                         and verde.units_checked > 0 and verde.rows_restored > 0 and verde.diff_rows = 0 and verde.done_at > v.done_at)), '[]'::jsonb))
              order by t.class, t.table_name)
              from (select distinct p.class, p.table_name from public.obs_archive_policy() p where p.class in ('horaria', 'serie', 'texto')) t
              left join lateral (select x.done_at, x.schema_fp, x.diff_rows from public.obs_archive_restores x
                                  where x.site_id = p_site and x.class = t.class and x.table_name = t.table_name and x.units_checked > 0
                                  order by x.done_at desc, (x.diff_rows <> 0 or x.rows_restored <= 0) desc limit 1) r on true), '[]'::jsonb),
    'meses_a_frente', coalesce((select jsonb_agg(jsonb_build_object('table_name', a.table_name, 'months_ahead', a.months_ahead, 'last_month', a.last_month,
              'converted_at', a.converted_at) order by a.table_name) from public.obs_partitions_months_ahead() a), '[]'::jsonb),
    'teste', jsonb_build_object(
              'aberto', exists (select 1 from public.obs_archive_months t where t.site_id = p_site and t.class = 'ensaio' and t.closed_at is null),
              'meses', coalesce((select jsonb_agg(jsonb_build_object('month', t.month, 'sealed_at', t.sealed_at, 'nas_attested_at', t.nas_attested_at,
                        'b2_attested_at', t.b2_attested_at, 'detached_at', t.detached_at, 'dropped_at', t.dropped_at, 'closed_at', t.closed_at) order by t.month)
                        from public.obs_archive_months t where t.site_id = p_site and t.class = 'ensaio' and t.closed_at is null), '[]'::jsonb),
              'encerrado_em', (select max(t.closed_at) from public.obs_archive_months t where t.site_id = p_site and t.class = 'ensaio')),
    -- o que o pulso já mostra, para a página e o pulso não dizerem coisas diferentes do mesmo fato (paridade; Phil I1)
    'vermelhos', to_jsonb(public.obs_archive_vermelhos(p_site)),
    'atraso', public.obs_archive_atraso(p_site),
    'teto_b2', public.obs_archive_b2_teto_cor(p_site));
end $$;
revoke all on function public.obs_archive_pagina(uuid) from public, anon, authenticated;
grant execute on function public.obs_archive_pagina(uuid) to service_role;
