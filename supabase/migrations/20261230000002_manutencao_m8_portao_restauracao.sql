-- =============================================================================
-- MIGRATION: Manutenção M8 (L103 / BD2): condição 7 do portão. Ensaio de restauração que falha bloqueia a saída.
-- Plano docs/superpowers/plans/2026-12-30-ensaiar-restauracao.md, T2. Cópia de obs_archive_gate da m6 (20261028000004);
-- só a condição 7 muda. Idempotente.
-- =============================================================================

create or replace function public.obs_archive_gate(p_site uuid, p_class text, p_table text, p_month date, p_by uuid, p_mode text,
                                                   p_rel regclass, p_conds integer[], p_dry_run boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' set timezone = 'UTC' as $$
declare
  f jsonb := '[]'::jsonb;
  pol record; m public.obs_archive_months; sw public.obs_archive_switch; u record; h record; v_rst record;
  v_agora timestamptz := public.obs_archive_agora();
  v_hoje date := public.obs_archive_hoje_sp();
  v_mae regclass := pg_catalog.to_regclass('public.' || pg_catalog.quote_ident(p_table));
  v_join text := 'join public.competitor_videos v on v.id = t.video_id join public.competitor_channels ch on ch.id = v.competitor_channel_id';
  v_ini timestamptz := (p_month::text || ' 00:00:00-03')::timestamptz;
  v_fim timestamptz := (((p_month + interval '1 month')::date)::text || ' 00:00:00-03')::timestamptz;
  v_lista text[]; v_sites uuid[]; v_mudou uuid[] := '{}'; v_canais text[] := '{}'; v_n bigint; v_pode date; pr record; v_tem boolean; v_pode_txt text;
begin
  select * into pol from public.obs_archive_policy() p where p.class = p_class and p.table_name = p_table;
  select * into m from public.obs_archive_months x where x.site_id = p_site and x.class = p_class and x.table_name = p_table and x.month = p_month;

  if 1 = any(p_conds) and not pol.released then
    f := f || jsonb_build_array(jsonb_build_object('codigo', 'classe_nao_liberada', 'classe', p_class));
  end if;

  if 2 = any(p_conds) then
    v_pode := public.obs_archive_pode_sair_em(p_month, pol.window_months);       -- Decisão 13 (M7 D15)
    if v_hoje < v_pode then f := f || jsonb_build_array(jsonb_build_object('codigo', 'ainda_na_janela', 'pode_sair_em', v_pode)); end if;
  end if;

  if 3 = any(p_conds) then
    if m.id is null or m.sealed_at is null or m.unsealed_at is not null then
      f := f || jsonb_build_array(jsonb_build_object('codigo', 'nao_selado'));
    elsif p_rel is not null then
      execute pg_catalog.format(
        'select array_agg(distinct v.competitor_channel_id::text order by v.competitor_channel_id::text) from %s t %s
          where ch.site_id = $1 and not exists (select 1 from public.obs_archive_current_units($1, $2, $3) cu
                                                 where cu.table_name = $4 and cu.channel_ref = v.competitor_channel_id::text)', p_rel, v_join)
        into v_lista using p_site, p_class, p_month, p_table;
      if v_lista is not null then f := f || jsonb_build_array(jsonb_build_object('codigo', 'canal_sem_unidade', 'canais', pg_catalog.to_jsonb(v_lista))); end if;
    end if;
  end if;

  if 4 = any(p_conds) and p_rel is not null and m.sealed_at is not null and m.unsealed_at is null then
    for u in select cu.id, cu.channel_ref, cu.row_count, cu.control_sum, cu.hash_conteudo
               from public.obs_archive_current_units(p_site, p_class, p_month) cu
              where cu.table_name = p_table and cu.purged_at is null and cu.lost_at is null
                and exists (select 1 from public.competitor_channels ch where ch.id::text = cu.channel_ref and ch.site_id = p_site)
                and not exists (select 1 from public.obs_archive_channel_removals r where r.site_id = p_site and r.channel_ref = cu.channel_ref)
    loop
      continue when exists (select 1 from public.obs_archive_prechecks pc
                             where pc.site_id = p_site and pc.class = p_class and pc.table_name = p_table and pc.month = p_month
                               and pc.channel_ref = u.channel_ref and pc.row_digest is not null and pc.checked_at >= v_agora - interval '10 minutes'
                               and pc.checked_at >= m.sealed_at and pc.checked_at >= coalesce(m.detached_at, '-infinity'::timestamptz));
      -- sem conferência fresca: hash, resumo antes e depois (C-1); fora da simulação a conferência é gravada para o tally da trava comparar
      if not public.obs_archive_conferir_canal(p_site, p_class, p_table, p_rel, u.channel_ref::uuid, p_month, u.row_count, u.control_sum, u.hash_conteudo, not p_dry_run) then
        v_mudou := v_mudou || u.id; v_canais := v_canais || u.channel_ref;
      end if;
    end loop;
    if cardinality(v_mudou) > 0 then
      f := f || jsonb_build_array(jsonb_build_object('codigo', 'conteudo_mudou', 'canais', pg_catalog.to_jsonb(v_canais)));
      if not p_dry_run then
        update public.obs_archive_units set redo_reason = 'conteudo_mudou' where id = any(v_mudou);
        update public.obs_archive_months set unsealed_at = v_agora, unsealed_reason = 'conteudo_mudou'
         where site_id = p_site and class = p_class and month = p_month and sealed_at is not null and unsealed_at is null;
      end if;
    end if;
  end if;

  if 5 = any(p_conds) and (m.nas_attested_at is null or m.nas_attested_at < v_agora - interval '24 hours') then
    select array_agg(distinct cu.channel_ref order by cu.channel_ref) into v_lista
      from public.obs_archive_current_units(p_site, p_class, p_month) cu
     where cu.table_name = p_table and cu.purged_at is null and cu.lost_at is null
       and not exists (select 1 from public.obs_archive_summaries s
                        where s.site_id = p_site and s.class = p_class and s.channel_ref = cu.channel_ref and s.month = p_month
                          and s.superseded_at is null and s.purged_at is null and s.lost_at is null and s.nas_attested_at >= v_agora - interval '24 hours');
    f := f || jsonb_build_array(jsonb_build_object('codigo', 'nas_sem_atestacao',
           'horas', case when m.nas_attested_at is null then null else floor(extract(epoch from (v_agora - m.nas_attested_at)) / 3600)::int end,
           'canais_sem_resumo', coalesce(pg_catalog.to_jsonb(v_lista), '[]'::jsonb)));
  end if;

  if 6 = any(p_conds) then
    if m.b2_withdrawn_at is not null then
      f := f || jsonb_build_array(jsonb_build_object('codigo', 'b2_sem_atestacao', 'motivo', 'retirada', 'em', m.b2_withdrawn_at, 'razao', m.b2_withdrawn_reason));
    elsif not coalesce((m.b2_forja_ok_at >= v_agora - interval '7 days' and m.b2_forja_manifest_sha256 = m.manifest_sha256)
                    or (m.b2_dono_ok_at >= v_agora - interval '35 days' and m.b2_dono_manifest_sha256 = m.manifest_sha256), false) then
      f := f || jsonb_build_array(jsonb_build_object('codigo', 'b2_sem_atestacao', 'motivo', 'prazo',
             'dias_forja', case when m.b2_forja_ok_at is null then null else floor(extract(epoch from (v_agora - m.b2_forja_ok_at)) / 86400)::int end,
             'dias_dono', case when m.b2_dono_ok_at is null then null else floor(extract(epoch from (v_agora - m.b2_dono_ok_at)) / 86400)::int end));
    end if;
  end if;

  if 7 = any(p_conds) then
    -- L103: o ensaio que falha anula o verde. Vermelho = diff_rows <> 0 ou nada restaurado; no empate de done_at o vermelho vence.
    -- Primeiro o mês pedido: vermelho dele sem verde posterior do MESMO mês (verde de outro mês não apaga).
    select r.done_at into v_rst from public.obs_archive_restores r
     where r.site_id = p_site and r.class = p_class and r.table_name = p_table and r.units_checked > 0 and (r.diff_rows <> 0 or r.rows_restored <= 0) and r.month = p_month
       and not exists (select 1 from public.obs_archive_restores g
                        where g.site_id = p_site and g.class = p_class and g.table_name = p_table and g.month = p_month
                          and g.units_checked > 0 and g.rows_restored > 0 and g.diff_rows = 0 and g.done_at > r.done_at)
     order by r.done_at desc limit 1;
    if found then
      f := f || jsonb_build_array(jsonb_build_object('codigo', 'restauracao_falhou', 'classe', p_class, 'tabela', p_table, 'ultima', v_rst.done_at, 'mes', p_month));
    else
      -- depois a linha mais recente, de qualquer mês
      select r.done_at, r.schema_fp, r.month, (r.diff_rows <> 0 or r.rows_restored <= 0) as vermelha into v_rst from public.obs_archive_restores r
       where r.site_id = p_site and r.class = p_class and r.table_name = p_table and r.units_checked > 0
       order by r.done_at desc, (r.diff_rows <> 0 or r.rows_restored <= 0) desc limit 1;
      if not found then
        f := f || jsonb_build_array(jsonb_build_object('codigo', 'restauracao_vencida', 'classe', p_class, 'tabela', p_table, 'ultima', null));
      elsif v_rst.vermelha then
        f := f || jsonb_build_array(jsonb_build_object('codigo', 'restauracao_falhou', 'classe', p_class, 'tabela', p_table, 'ultima', v_rst.done_at, 'mes', v_rst.month));
      elsif v_rst.done_at < v_agora - interval '180 days' then
        f := f || jsonb_build_array(jsonb_build_object('codigo', 'restauracao_vencida', 'classe', p_class, 'tabela', p_table, 'ultima', v_rst.done_at));
      elsif v_rst.schema_fp <> public.obs_archive_schema_fp(v_mae) then
        f := f || jsonb_build_array(jsonb_build_object('codigo', 'esquema_mudou', 'tabela', p_table));
      end if;
    end if;
  end if;

  if 8 = any(p_conds) and p_class = 'horaria' and p_rel is not null then
    execute pg_catalog.format(
      'select count(*) from (select distinct t.video_id, (t.hour_slot at time zone ''America/Sao_Paulo'')::date as d from %s t %s where ch.site_id = $1) x
        where not exists (select 1 from public.competitor_hour_fold_log l where l.video_id = x.video_id and l.day = x.d)', p_rel, v_join)
      into v_n using p_site;
    if v_n > 0 then f := f || jsonb_build_array(jsonb_build_object('codigo', 'dia_nao_somado', 'pares', v_n)); end if;
  end if;

  if 9 = any(p_conds) and p_class = 'serie' then
    if pg_catalog.to_regclass('public.competitor_video_marks') is null or pg_catalog.to_regclass('public.competitor_video_mark_misses') is null then
      f := f || jsonb_build_array(jsonb_build_object('codigo', 'marcas_ausentes'));
    else
      execute 'select count(*) from public.competitor_videos v join public.competitor_channels ch on ch.id = v.competitor_channel_id
                where ch.site_id = $1
                  and greatest(v.published_at, v.live_actual_start_at) + interval ''30 days'' >= $2
                  and greatest(v.published_at, v.live_actual_start_at) + interval ''30 days'' < $3
                  and not exists (select 1 from public.competitor_video_marks k where k.video_id = v.id and k.age_days = 30)
                  and not exists (select 1 from public.competitor_video_mark_misses k where k.video_id = v.id and k.age_days = 30)'
        into v_n using p_site, v_ini, v_fim;
      if v_n > 0 then f := f || jsonb_build_array(jsonb_build_object('codigo', 'marca_pendente', 'videos', v_n)); end if;
    end if;
  end if;

  if 10 = any(p_conds) then
    select count(*) into v_n from public.competitor_removed_items i
     where i.site_id = p_site and i.archive_pending and i.kind = 'video'
       and exists (select 1 from public.obs_archive_current_units(p_site, p_class, p_month) cu
                    where cu.table_name = p_table and cu.channel_ref = i.competitor_channel_id::text and cu.purged_at is null);
    if v_n > 0 then f := f || jsonb_build_array(jsonb_build_object('codigo', 'expurgo_pendente', 'itens', v_n)); end if;
  end if;

  if 11 = any(p_conds) then
    if p_mode = 'automatico' then
      select * into sw from public.obs_archive_switch s where s.site_id = p_site and s.class = p_class;
      if p_class not in ('horaria', 'serie') or sw.armed_at is null or sw.disarmed_at is not null or sw.expires_at <= v_agora then
        f := f || jsonb_build_array(jsonb_build_object('codigo', 'interruptor_desligado'));
      end if;
    elsif p_by is null or not public.obs_archive_is_site_admin(p_site, p_by) then
      f := f || jsonb_build_array(jsonb_build_object('codigo', 'sem_direito'));
    end if;
  end if;

  if 13 = any(p_conds) and p_rel is not null then
    execute pg_catalog.format('select array_agg(distinct ch.site_id) from %s t %s where ch.site_id <> $1', p_rel, v_join) into v_sites using p_site;
    if exists (select 1 from unnest(coalesce(v_sites, '{}'::uuid[])) o(s) where not public.obs_archive_month_green(o.s, p_class, p_table, p_month)) then
      f := f || jsonb_build_array(jsonb_build_object('codigo', 'outro_site_na_particao'));
    end if;
  end if;

  if 20 = any(p_conds) then
    -- R27 + I7 (Phil): mês anterior com linha ainda online, pelo registro OU por partição anexada com linha (mesmo sem registro de mês: defeito, não "vazio")
    select array_agg(pg_catalog.to_char(x.month, 'YYYY-MM-DD') order by x.month) into v_lista from public.obs_archive_months x
     where x.site_id = p_site and x.class = p_class and x.table_name = p_table and x.month < p_month
       and coalesce(x.rows_total, 0) > 0 and x.detached_at is null and x.dropped_at is null;
    -- r1 I-2: o catálogo manda. Partição anexada com linha é dado online, diga o registro o que disser; se o registro diz que o mês saiu, o registro mente: registro_diverge.
    for pr in select pg_catalog.to_char(pg_catalog.to_date(pg_catalog.right(c.relname::text, 6), 'YYYYMM'), 'YYYY-MM-DD') as mes, c.oid::regclass as rel
                from pg_catalog.pg_inherits i join pg_catalog.pg_class c on c.oid = i.inhrelid join pg_catalog.pg_namespace n on n.oid = c.relnamespace
               where i.inhparent = v_mae and n.nspname = 'obs_part' and c.relname::text ~ ('^' || p_table || '_[0-9]{6}$')
                 and pg_catalog.to_date(pg_catalog.right(c.relname::text, 6), 'YYYYMM') < p_month loop
      execute pg_catalog.format('select exists (select 1 from %s limit 1)', pr.rel) into v_tem;
      if v_tem then
        if exists (select 1 from public.obs_archive_months x where x.site_id = p_site and x.class = p_class and x.table_name = p_table
                      and x.month = pr.mes::date and (x.detached_at is not null or x.dropped_at is not null)) then
          f := f || jsonb_build_array(jsonb_build_object('codigo', 'registro_diverge', 'mes', pr.mes));
        else
          v_lista := coalesce(v_lista, '{}'::text[]) || pr.mes;
        end if;
      end if;
    end loop;
    if v_lista is not null then
      select min(z) into v_pode_txt from unnest(v_lista) z;
      f := f || jsonb_build_array(jsonb_build_object('codigo', 'saida_fora_de_ordem', 'antes', v_pode_txt));
    end if;
  end if;

  return f;
end $$;
revoke all on function public.obs_archive_gate(uuid, text, text, date, uuid, text, regclass, integer[], boolean) from public, anon, authenticated, service_role;
