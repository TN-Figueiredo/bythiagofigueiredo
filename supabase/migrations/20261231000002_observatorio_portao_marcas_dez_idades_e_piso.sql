-- =============================================================================
-- MIGRATION: séries (L105, etapa 2), migration B: portão e destaque. Plano
-- docs/superpowers/plans/2026-12-30-encurtar-series-do-site.md, "Migration B".
-- O mês de série só sai com marca ou falta das dez idades de cada vídeo; o piso dos ausentes acompanha
-- as linhas que saem e voltam. Cópias da m6 (20261028000004) e do portão da M8 (20261230000002). Idempotente.
-- =============================================================================

set local lock_timeout = '5s';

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
  v_lista text[]; v_sites uuid[]; v_mudou uuid[] := '{}'; v_canais text[] := '{}'; v_n bigint; v_pode date; pr record; v_tem boolean; v_pode_txt text; v_parados bigint;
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
      -- L105: as dez idades (R1), o alvo do mês vizinho (R3) e a pausa (R4). Marca e falta só valem na base atual do vídeo.
      -- parados = vídeos presos por canal em remoção ou com exportação aberta.
      execute 'select count(distinct v.id),
                      count(distinct v.id) filter (where ch.collection_paused_at is not null and (ch.removal_requested_at is not null
                        or exists (select 1 from public.obs_archive_batches lote where lote.site_id = ch.site_id and lote.channel_ref = ch.id::text
                                     and lote.deleted_at is null and lote.closed_at is null)))
                 from public.competitor_videos v
                 join public.competitor_channels ch on ch.id = v.competitor_channel_id
                cross join lateral (select greatest(v.published_at, coalesce(v.live_actual_start_at, v.published_at)) as t0) b
                cross join (select i.age_days, make_interval(hours => case when i.age_days = 1 then 8 when i.age_days >= 60 then 192 else 36 end) as gap
                              from unnest(array[1, 2, 3, 5, 7, 14, 21, 30, 60, 90]) as i(age_days)) a
                cross join lateral (select b.t0 + make_interval(days => a.age_days) as t_alvo) q
                where ch.site_id = $1
                  and v.published_at is not null
                  and coalesce(v.live_broadcast_content, ''none'') not in (''upcoming'', ''live'')
                  and q.t_alvo >= $2 - a.gap and q.t_alvo < $3 + a.gap
                  and (ch.collection_paused_at is null or q.t_alvo <= ch.collection_paused_at)
                  and not exists (select 1 from public.competitor_video_marks k where k.video_id = v.id and k.age_days = a.age_days and k.age_base_at = b.t0)
                  and not exists (select 1 from public.competitor_video_mark_misses k where k.video_id = v.id and k.age_days = a.age_days and k.age_base_at = b.t0)'
        into v_n, v_parados using p_site, v_ini, v_fim;
      if v_n > 0 then f := f || jsonb_build_array(jsonb_build_object('codigo', 'marca_pendente', 'videos', v_n, 'parados', v_parados)); end if;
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

create or replace function public.obs_archive_detach_month(p_site uuid, p_table text, p_month date, p_by uuid,
                                                           p_mode text default 'clique', p_dry_run boolean default true)
returns jsonb language plpgsql volatile security definer set search_path = '' set timezone = 'UTC' set statement_timeout = '30s' as $$
declare
  v_class text := public.obs_archive_exit_class(p_table);
  v_mae regclass := pg_catalog.to_regclass('public.' || pg_catalog.quote_ident(p_table));
  v_rel regclass; v_nome text; m public.obs_archive_months; f jsonb; t jsonb; v_fk record; v_sites uuid[]; v_total numeric; v_t0 timestamptz;
begin
  if v_class is null or v_mae is null then return jsonb_build_object('status', 'recusado', 'codigo', 'tabela_invalida'); end if;
  if p_mode not in ('clique', 'automatico') then return jsonb_build_object('status', 'recusado', 'codigo', 'tabela_invalida'); end if;
  -- r1 I-1: a trava consultiva do mês antes de qualquer leitura (só na ação; a simulação não trava, decisão 7)
  if not p_dry_run and not public.obs_archive_saida_trava(p_table, p_month) then return jsonb_build_object('status', 'recusado', 'codigo', 'ocupado'); end if;

  -- (1) leituras e o portão completo, SEM trava (o recálculo do hash é a parte cara; CP13).
  begin   -- r1 R-1: a simulação pode ler uma relação que a ação de outra aba está renomeando
  select * into m from public.obs_archive_months x where x.site_id = p_site and x.class = v_class and x.table_name = p_table and x.month = p_month;
  if m.dropped_at is not null then return jsonb_build_object('status', 'recusado', 'codigo', 'ja_descartado'); end if;
  if m.detached_at is not null then return jsonb_build_object('status', 'recusado', 'codigo', 'ja_destacado'); end if;
  v_nome := obs_part.nome_da_particao(p_table, p_month);
  v_rel := public.obs_archive_part_rel(p_table, p_month, false);
  if v_rel is null then return jsonb_build_object('status', 'recusado', 'codigo', 'particao_ausente'); end if;
  if cardinality(public.obs_archive_invariante_faltam()) > 0 then
    return jsonb_build_object('status', 'recusado', 'codigo', 'gatilho_ausente', 'protecao_faltam', pg_catalog.to_jsonb(public.obs_archive_invariante_faltam()));
  end if;
  f := public.obs_archive_gate(p_site, v_class, p_table, p_month, p_by, p_mode, v_rel, array[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 20], p_dry_run);
  if jsonb_array_length(f) > 0 then return jsonb_build_object('status', 'recusado', 'faltam', f); end if;

  if p_dry_run then   -- decisão 7: simulação não trava
    t := public.obs_archive_tally(p_site, v_class, p_table, p_month, v_rel, true);
    select coalesce(sum(x.rows_total), 0) into v_total from public.obs_archive_months x
     where x.class = v_class and x.table_name = p_table and x.detached_at is null and x.dropped_at is null;   -- m-4: sem count(*) da mãe
    return jsonb_build_object('status', 'simulado', 'linhas', t->'linhas', 'soma', t->'soma',
      'canais', (select count(*) from public.obs_archive_precheck_channels(p_site, p_table, p_month) x),
      'fracao_da_classe', case when v_total > 0 then round(least((t->>'linhas')::numeric / v_total, 1), 4) else 0 end,
      'codigo', t->'codigo');
  end if;
exception
  when undefined_table or syntax_error then   -- r1 R-1: a ação de outra aba renomeou ou apagou a relação no meio da leitura
    if not p_dry_run or not public.obs_archive_saida_era_corrida(p_table, p_month, false, v_rel) then raise; end if;   -- r2 I-1: defeito sobe, só corrida vira resposta
    return public.obs_archive_saida_mudou(p_site, v_class, p_table, p_month, 'detach');
  when deadlock_detected or lock_not_available then   -- T14 (Yannis I-1, Phil I-1): a simulação perdeu a ordem de trava para a ação; só a ação (não simulada) deixa subir
    if not p_dry_run then raise; end if;
    return jsonb_build_object('status', 'recusado', 'codigo', 'ocupado');
end;

  -- (2) o registro primeiro, na mesma ordem de toda função da M3b (site_id); (3) depois as tabelas: vídeos, mãe, partição.
  perform pg_catalog.set_config('lock_timeout', '3s', true);
  begin
    perform 1 from public.obs_archive_months x where x.class = v_class and x.table_name = p_table and x.month = p_month order by x.site_id for update;
    lock table public.competitor_videos in share row exclusive mode;
    execute pg_catalog.format('lock table %s in access exclusive mode', v_mae);
    v_t0 := pg_catalog.clock_timestamp();   -- r1 I-3: a mãe fica travada daqui até o fim da função (o tally e o detach)
    execute pg_catalog.format('lock table %s in access exclusive mode', v_rel);
  exception
    when undefined_table then   -- a partição mudou de nome ou sumiu enquanto esperava: outra chamada chegou antes (a conexão que perde a corrida)
      select * into m from public.obs_archive_months x where x.site_id = p_site and x.class = v_class and x.table_name = p_table and x.month = p_month;
      return jsonb_build_object('status', 'recusado', 'codigo', case when m.dropped_at is not null then 'ja_descartado' when m.detached_at is not null then 'ja_destacado' else 'particao_ausente' end);
    when lock_not_available or deadlock_detected then return jsonb_build_object('status', 'recusado', 'codigo', 'ocupado');
  end;

  -- (4) sob a trava: relê o registro e reavalia estado, partição e as condições baratas (C-2). Duas chamadas simultâneas: a segunda acha ja_destacado.
  select * into m from public.obs_archive_months x where x.site_id = p_site and x.class = v_class and x.table_name = p_table and x.month = p_month;
  if m.dropped_at is not null then return jsonb_build_object('status', 'recusado', 'codigo', 'ja_descartado'); end if;
  if m.detached_at is not null then return jsonb_build_object('status', 'recusado', 'codigo', 'ja_destacado'); end if;
  if not exists (select 1 from pg_catalog.pg_inherits i where i.inhparent = v_mae and i.inhrelid = v_rel) then
    return jsonb_build_object('status', 'recusado', 'codigo', 'ja_destacado');
  end if;
  f := public.obs_archive_gate(p_site, v_class, p_table, p_month, p_by, p_mode, null, array[1, 2, 3, 5, 6, 7, 10, 11, 20], false);
  if jsonb_array_length(f) > 0 then return jsonb_build_object('status', 'recusado', 'faltam', f); end if;

  -- Uma varredura, com o resumo da linha inteira (C-1): o que foi conferido tem de ser o que está na partição agora.
  t := public.obs_archive_tally(p_site, v_class, p_table, p_month, v_rel, true);
  if t->>'codigo' is not null then
    if t->>'codigo' = 'conteudo_mudou' then
      update public.obs_archive_months set unsealed_at = public.obs_archive_agora(), unsealed_reason = 'conteudo_mudou'
       where site_id = p_site and class = v_class and table_name = p_table and month = p_month and unsealed_at is null;
    end if;
    return jsonb_build_object('status', 'recusado', 'codigo', t->>'codigo');
  end if;
  if not public.obs_archive_outros_sites_ok(v_class, p_table, p_month, t) then
    return jsonb_build_object('status', 'recusado', 'codigo', 'outro_site_na_particao');
  end if;
  v_sites := array[p_site] || coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(t->'sites') x), '{}'::uuid[]);

  -- L105: o piso dos ausentes perde as linhas do mês (todos os sites: a partição é de todos).
  if p_table in ('competitor_video_daily', 'competitor_video_early') then
    execute pg_catalog.format('update public.competitor_missing_baseline b set lines_floor = greatest(0, b.lines_floor - x.n) from (select video_id, count(*) n from %s group by 1) x where b.video_id = x.video_id', v_rel);
  end if;
  execute pg_catalog.format('alter table %s detach partition %s', v_mae, v_rel);
  for v_fk in select c.conname from pg_catalog.pg_constraint c where c.conrelid = v_rel and c.contype = 'f' loop
    execute pg_catalog.format('alter table %s drop constraint %I', v_rel, v_fk.conname);
  end loop;
  execute pg_catalog.format('alter table %s rename to %I', v_rel, v_nome || '_saida');

  -- Decisão 6: todo site com linha na partição ganha o destaque na mesma transação (os sites vêm do tally: sem segunda varredura, m-5).
  update public.obs_archive_months set detached_at = public.obs_archive_agora(), detached_by = p_by, reattached_at = null, reattach_out_of_order = false
   where class = v_class and table_name = p_table and month = p_month and site_id = any(v_sites);
  return jsonb_build_object('status', 'ok', 'linhas', t->'linhas', 'soma', t->'soma', 'sites', pg_catalog.to_jsonb(v_sites),
                            'mae_travada_ms', round(extract(epoch from pg_catalog.clock_timestamp() - v_t0) * 1000));
end $$;
revoke all on function public.obs_archive_detach_month(uuid, text, date, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.obs_archive_detach_month(uuid, text, date, uuid, text, boolean) to service_role;

create or replace function public.obs_archive_drop_month(p_site uuid, p_table text, p_month date, p_by uuid,
                                                         p_mode text default 'clique', p_dry_run boolean default true)
returns jsonb language plpgsql volatile security definer set search_path = '' set timezone = 'UTC' set statement_timeout = '30s' as $$
declare
  v_class text := public.obs_archive_exit_class(p_table);
  v_mae regclass := pg_catalog.to_regclass('public.' || pg_catalog.quote_ident(p_table));
  m public.obs_archive_months; v_rel regclass; v_nome text; f jsonb; t jsonb; r jsonb; v_desc integer; v_fk record; v_sites uuid[];
begin
  if v_class is null or v_mae is null or p_mode not in ('clique', 'automatico') then
    return public.obs_archive_after_auto(p_site, coalesce(v_class, ''), p_month, jsonb_build_object('status', 'recusado', 'codigo', 'tabela_invalida'), p_mode, p_dry_run);
  end if;
  -- r1 I-1: a trava consultiva do mês antes de qualquer leitura (só na ação)
  if not p_dry_run and not public.obs_archive_saida_trava(p_table, p_month) then return jsonb_build_object('status', 'recusado', 'codigo', 'ocupado'); end if;
  -- (1) leituras e portão completo SEM trava de relação
  begin   -- r1 R-1
  select * into m from public.obs_archive_months x where x.site_id = p_site and x.class = v_class and x.table_name = p_table and x.month = p_month;
  if m.dropped_at is not null then return jsonb_build_object('status', 'recusado', 'codigo', 'ja_descartado', 'descartado_em', m.dropped_at); end if;
  if m.detached_at is not null then return jsonb_build_object('status', 'recusado', 'codigo', 'ja_destacado'); end if;
  select count(*) into v_desc from public.obs_archive_months x
   where x.site_id = p_site and x.class = v_class and x.table_name = p_table and x.dropped_at is not null and coalesce(x.rows_dropped, 0) > 0;
  if v_desc < 3 then return jsonb_build_object('status', 'recusado', 'codigo', 'dois_passos_obrigatorios', 'descartes', v_desc); end if;
  v_nome := obs_part.nome_da_particao(p_table, p_month);
  v_rel := public.obs_archive_part_rel(p_table, p_month, false);
  if v_rel is null then return public.obs_archive_after_auto(p_site, v_class, p_month, jsonb_build_object('status', 'recusado', 'codigo', 'particao_ausente'), p_mode, p_dry_run); end if;
  if cardinality(public.obs_archive_invariante_faltam()) > 0 then
    return public.obs_archive_after_auto(p_site, v_class, p_month, jsonb_build_object('status', 'recusado', 'codigo', 'gatilho_ausente'), p_mode, p_dry_run);
  end if;
  f := public.obs_archive_gate(p_site, v_class, p_table, p_month, p_by, p_mode, v_rel, array[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 20], p_dry_run);
  if jsonb_array_length(f) > 0 then
    return public.obs_archive_after_auto(p_site, v_class, p_month, jsonb_build_object('status', 'recusado', 'faltam', f), p_mode, p_dry_run);
  end if;
  if p_dry_run then
    return jsonb_build_object('status', 'simulado', 'linhas', (public.obs_archive_tally(p_site, v_class, p_table, p_month, v_rel, true))->'linhas',
                              'bytes', pg_catalog.pg_total_relation_size(v_rel));
  end if;
exception
  when undefined_table or syntax_error then   -- r1 R-1: a ação de outra aba renomeou ou apagou a relação no meio da leitura
    if not p_dry_run or not public.obs_archive_saida_era_corrida(p_table, p_month, false, v_rel) then raise; end if;   -- r2 I-1: defeito sobe, só corrida vira resposta
    return public.obs_archive_saida_mudou(p_site, v_class, p_table, p_month, 'drop');
  when deadlock_detected or lock_not_available then   -- T14 (Yannis I-1, Phil I-1): a simulação perdeu a ordem de trava para a ação; só a ação (não simulada) deixa subir
    if not p_dry_run then raise; end if;
    return jsonb_build_object('status', 'recusado', 'codigo', 'ocupado');
end;

  -- (2) o registro, (3) vídeos, mãe, partição
  perform pg_catalog.set_config('lock_timeout', '3s', true);
  begin
    perform 1 from public.obs_archive_months x where x.class = v_class and x.table_name = p_table and x.month = p_month order by x.site_id for update;
    lock table public.competitor_videos in share row exclusive mode;
    execute pg_catalog.format('lock table %s in access exclusive mode', v_mae);
    execute pg_catalog.format('lock table %s in access exclusive mode', v_rel);
  exception
    when undefined_table then
      select * into m from public.obs_archive_months x where x.site_id = p_site and x.class = v_class and x.table_name = p_table and x.month = p_month;
      return jsonb_build_object('status', 'recusado', 'codigo', case when m.dropped_at is not null then 'ja_descartado' when m.detached_at is not null then 'ja_destacado' else 'particao_ausente' end);
    when lock_not_available or deadlock_detected then
      return jsonb_build_object('status', 'recusado', 'codigo', 'ocupado');   -- ocupado não desarma (Tarefa 7b)
  end;

  -- (4) sob a trava: relê e reavalia (C-2): estado, 3 descartes, partição ainda filha da mãe, condições baratas (b2_withdrawn_at gravado por outra conexão, etc.)
  select * into m from public.obs_archive_months x where x.site_id = p_site and x.class = v_class and x.table_name = p_table and x.month = p_month;
  if m.dropped_at is not null then return jsonb_build_object('status', 'recusado', 'codigo', 'ja_descartado', 'descartado_em', m.dropped_at); end if;
  if m.detached_at is not null then return jsonb_build_object('status', 'recusado', 'codigo', 'ja_destacado'); end if;
  if not exists (select 1 from pg_catalog.pg_inherits i where i.inhparent = v_mae and i.inhrelid = v_rel) then
    return jsonb_build_object('status', 'recusado', 'codigo', 'ja_destacado');
  end if;
  f := public.obs_archive_gate(p_site, v_class, p_table, p_month, p_by, p_mode, null, array[1, 2, 3, 5, 6, 7, 10, 11, 20], false);
  if jsonb_array_length(f) > 0 then
    return public.obs_archive_after_auto(p_site, v_class, p_month, jsonb_build_object('status', 'recusado', 'faltam', f), p_mode, false);
  end if;
  -- C-1: UMA varredura com o resumo da linha inteira contra o que a conferência guardou; sites vêm dela (m-5)
  t := public.obs_archive_tally(p_site, v_class, p_table, p_month, v_rel, true);
  if t->>'codigo' is not null then
    return public.obs_archive_after_auto(p_site, v_class, p_month, jsonb_build_object('status', 'recusado', 'codigo', t->>'codigo'), p_mode, false);
  end if;
  if not public.obs_archive_outros_sites_ok(v_class, p_table, p_month, t) then
    return public.obs_archive_after_auto(p_site, v_class, p_month, jsonb_build_object('status', 'recusado', 'codigo', 'outro_site_na_particao'), p_mode, false);
  end if;
  v_sites := array[p_site] || coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(t->'sites') x), '{}'::uuid[]);

  -- L105: o piso dos ausentes perde as linhas do mês (todos os sites: a partição é de todos).
  if p_table in ('competitor_video_daily', 'competitor_video_early') then
    execute pg_catalog.format('update public.competitor_missing_baseline b set lines_floor = greatest(0, b.lines_floor - x.n) from (select video_id, count(*) n from %s group by 1) x where b.video_id = x.video_id', v_rel);
  end if;
  execute pg_catalog.format('alter table %s detach partition %s', v_mae, v_rel);
  for v_fk in select c.conname from pg_catalog.pg_constraint c where c.conrelid = v_rel and c.contype = 'f' loop
    execute pg_catalog.format('alter table %s drop constraint %I', v_rel, v_fk.conname);
  end loop;
  -- m-2: o destaque em todos os sites da partição, como no detach (o descarte já grava dropped_at em todos)
  update public.obs_archive_months set detached_at = public.obs_archive_agora(), detached_by = p_by
   where class = v_class and table_name = p_table and month = p_month and site_id = any(v_sites);
  if not found then
    raise exception 'registro_ausente' using errcode = 'P0001';   -- o portão exige selo; sem linha no registro é defeito (aborta tudo)
  end if;
  t := public.obs_archive_discard_core(p_site, v_class, p_table, p_month, v_rel, p_by, p_mode);
  r := jsonb_build_object('status', 'ok', 'linhas', t->'linhas', 'bytes', t->'bytes', 'descartado_em', public.obs_archive_agora());
  return public.obs_archive_after_auto(p_site, v_class, p_month, r, p_mode, false);
end $$;
revoke all on function public.obs_archive_drop_month(uuid, text, date, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.obs_archive_drop_month(uuid, text, date, uuid, text, boolean) to service_role;

create or replace function public.obs_archive_reattach_month(p_site uuid, p_table text, p_month date, p_by uuid, p_dry_run boolean default true)
returns jsonb language plpgsql volatile security definer set search_path = '' set timezone = 'UTC' set statement_timeout = '30s' as $$
declare
  v_class text := public.obs_archive_exit_class(p_table);
  v_mae regclass := pg_catalog.to_regclass('public.' || pg_catalog.quote_ident(p_table));
  v_rel regclass; v_nome text; m public.obs_archive_months; u record; h record; v_fk record; v_col record;
  v_mudou boolean := false; v_fora boolean; v_faltam_col text[] := '{}'; v_t0 timestamptz;
begin
  if v_class is null or v_mae is null then return jsonb_build_object('status', 'recusado', 'codigo', 'tabela_invalida'); end if;
  if p_by is null or not public.obs_archive_is_site_admin(p_site, p_by) then return jsonb_build_object('status', 'recusado', 'codigo', 'sem_direito'); end if;
  -- r1 I-1: a trava consultiva do mês antes de qualquer leitura (só na ação)
  if not p_dry_run and not public.obs_archive_saida_trava(p_table, p_month) then return jsonb_build_object('status', 'recusado', 'codigo', 'ocupado'); end if;

  -- (1) leituras e conferência, SEM trava (a tabela destacada ninguém escreve).
  begin   -- r1 R-1
  select * into m from public.obs_archive_months x where x.site_id = p_site and x.class = v_class and x.table_name = p_table and x.month = p_month;
  if m.dropped_at is not null then return jsonb_build_object('status', 'recusado', 'codigo', 'ja_descartado', 'descartado_em', m.dropped_at); end if;
  if m.detached_at is null then return jsonb_build_object('status', 'recusado', 'codigo', 'nao_destacado'); end if;
  v_nome := obs_part.nome_da_particao(p_table, p_month);
  v_rel := public.obs_archive_part_rel(p_table, p_month, true);
  if v_rel is null then return jsonb_build_object('status', 'recusado', 'codigo', 'particao_ausente'); end if;

  -- I3: a mãe pode ter ganhado coluna enquanto o mês estava fora. Coluna que só a mãe tem: a volta acrescenta (tipo e default da mãe) e marca
  -- conteudo_mudou. NOT NULL sem default, ou coluna a mais só na _saida, ou tipo diferente: esquema_divergente (o dono decide).
  if public.obs_archive_schema_fp(v_rel) is distinct from public.obs_archive_schema_fp(v_mae) then
    for v_col in select a.attname::text as nome, pg_catalog.format_type(a.atttypid, a.atttypmod) as tipo, a.attnotnull as nn,
                        pg_catalog.pg_get_expr(d.adbin, d.adrelid) as def
                   from pg_catalog.pg_attribute a left join pg_catalog.pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
                  where a.attrelid = v_mae and a.attnum > 0 and not a.attisdropped
                    and not exists (select 1 from pg_catalog.pg_attribute b where b.attrelid = v_rel and b.attname = a.attname and not b.attisdropped) loop
      if v_col.nn and v_col.def is null then return jsonb_build_object('status', 'recusado', 'codigo', 'esquema_divergente', 'coluna', v_col.nome); end if;
      v_faltam_col := v_faltam_col || pg_catalog.format('%I %s%s%s', v_col.nome, v_col.tipo, coalesce(' default ' || v_col.def, ''), case when v_col.nn then ' not null' else '' end);
    end loop;
    v_mudou := true;
    -- depois de acrescentar, as colunas têm de ser as mesmas: coluna a mais na _saida ou tipo diferente não se conserta aqui
    if exists (select 1 from pg_catalog.pg_attribute b where b.attrelid = v_rel and b.attnum > 0 and not b.attisdropped
                  and not exists (select 1 from pg_catalog.pg_attribute a where a.attrelid = v_mae and a.attname = b.attname and not a.attisdropped
                                     and a.atttypid = b.atttypid and a.atttypmod = b.atttypmod)) then
      return jsonb_build_object('status', 'recusado', 'codigo', 'esquema_divergente');
    end if;
  else
    -- O mês volta igual ou diferente? Recalcula as unidades correntes de canal que existe sobre a tabela destacada.
    for u in select cu.channel_ref, cu.row_count, cu.control_sum, cu.hash_conteudo from public.obs_archive_current_units(p_site, v_class, p_month) cu
              where cu.table_name = p_table and cu.purged_at is null and cu.lost_at is null
                and exists (select 1 from public.competitor_channels ch where ch.id::text = cu.channel_ref and ch.site_id = p_site) loop
      select * into h from public.obs_archive_content_hash_rel(p_site, v_class, p_table, v_rel, u.channel_ref::uuid, p_month);
      if not (h.row_count = u.row_count and h.control_sum::numeric is not distinct from u.control_sum and h.hash_conteudo = u.hash_conteudo) then v_mudou := true; end if;
    end loop;
  end if;
  v_fora := exists (select 1 from public.obs_archive_months x where x.site_id = p_site and x.class = v_class and x.table_name = p_table
                       and x.month > p_month and (x.detached_at is not null or x.dropped_at is not null));
  if p_dry_run then
    return jsonb_build_object('status', 'simulado', 'conteudo_mudou', v_mudou, 'volta_fora_de_ordem', v_fora);
  end if;
exception
  when undefined_table or syntax_error then   -- r1 R-1: a ação de outra aba renomeou ou apagou a relação no meio da leitura
    if not p_dry_run or not public.obs_archive_saida_era_corrida(p_table, p_month, true, v_rel) then raise; end if;   -- r2 I-1: defeito sobe, só corrida vira resposta
    return public.obs_archive_saida_mudou(p_site, v_class, p_table, p_month, 'reattach');
  when deadlock_detected or lock_not_available then   -- T14 (Yannis I-1, Phil I-1): a simulação perdeu a ordem de trava para a ação; só a ação (não simulada) deixa subir
    if not p_dry_run then raise; end if;
    return jsonb_build_object('status', 'recusado', 'codigo', 'ocupado');
end;

  -- (2) o registro primeiro (mesma ordem da M3b); (3) vídeos e a tabela destacada. A mãe só DEPOIS de FK e CHECK validados (I-7): a trava
  -- exclusiva da mãe dura o rename e o attach, não a varredura.
  perform pg_catalog.set_config('lock_timeout', '3s', true);
  begin
    perform 1 from public.obs_archive_months x where x.class = v_class and x.table_name = p_table and x.month = p_month order by x.site_id for update;
    lock table public.competitor_videos in share row exclusive mode;
    execute pg_catalog.format('lock table %s in access exclusive mode', v_rel);
  exception
    when undefined_table then   -- a tabela destacada já voltou (outra chamada chegou antes) ou sumiu
      select * into m from public.obs_archive_months x where x.site_id = p_site and x.class = v_class and x.table_name = p_table and x.month = p_month;
      return jsonb_build_object('status', 'recusado', 'codigo', case when m.dropped_at is not null then 'ja_descartado' when m.detached_at is null then 'nao_destacado' else 'particao_ausente' end);
    when lock_not_available or deadlock_detected then return jsonb_build_object('status', 'recusado', 'codigo', 'ocupado');
  end;

  -- (4) sob a trava, reavalia.
  select * into m from public.obs_archive_months x where x.site_id = p_site and x.class = v_class and x.table_name = p_table and x.month = p_month;
  if m.dropped_at is not null then return jsonb_build_object('status', 'recusado', 'codigo', 'ja_descartado', 'descartado_em', m.dropped_at); end if;
  if m.detached_at is null then return jsonb_build_object('status', 'recusado', 'codigo', 'nao_destacado'); end if;

  begin
    for v_col in select unnest(v_faltam_col) as def loop
      execute pg_catalog.format('alter table %s add column %s', v_rel, v_col.def);
    end loop;
    -- As FK da mãe, copiadas como NOT VALID e validadas (a varredura é da tabela destacada, que ninguém lê: sem a mãe travada).
    for v_fk in select c.conname, pg_catalog.pg_get_constraintdef(c.oid) as def from pg_catalog.pg_constraint c where c.conrelid = v_mae and c.contype = 'f' loop
      execute pg_catalog.format('alter table %s add constraint %I %s not valid', v_rel, v_fk.conname, v_fk.def);
      execute pg_catalog.format('alter table %s validate constraint %I', v_rel, v_fk.conname);
    end loop;
    -- O CHECK dos limites do mês: validado agora, dispensa a varredura do attach.
    execute pg_catalog.format('alter table %s add constraint m6_limites check (%s) not valid', v_rel, public.obs_archive_part_check(v_mae, p_month));
    execute pg_catalog.format('alter table %s validate constraint m6_limites', v_rel);
    -- Só agora a mãe (ACCESS EXCLUSIVE): rename e attach, que adota as FK iguais (PG17) e pula a varredura.
    execute pg_catalog.format('lock table %s in access exclusive mode', v_mae);
    v_t0 := pg_catalog.clock_timestamp();   -- r1 I-3: a mãe fica travada daqui até o attach
    execute pg_catalog.format('alter table %s rename to %I', v_rel, v_nome);
    execute pg_catalog.format('alter table %s attach partition obs_part.%I for values %s', v_mae, v_nome, public.obs_archive_part_bounds(v_mae, p_month));
    execute pg_catalog.format('alter table obs_part.%I drop constraint m6_limites', v_nome);
  exception
    when foreign_key_violation then return jsonb_build_object('status', 'recusado', 'codigo', 'orfa_inesperada');
    when check_violation then return jsonb_build_object('status', 'recusado', 'codigo', 'fora_do_mes');
    when invalid_table_definition or datatype_mismatch then return jsonb_build_object('status', 'recusado', 'codigo', 'esquema_divergente');
    when lock_not_available or deadlock_detected then return jsonb_build_object('status', 'recusado', 'codigo', 'ocupado');
  end;

  -- L105: o piso dos ausentes recebe de volta as linhas do mês (todos os sites: a partição é de todos).
  if p_table in ('competitor_video_daily', 'competitor_video_early') then
    execute pg_catalog.format('update public.competitor_missing_baseline b set lines_floor = b.lines_floor + x.n from (select video_id, count(*) n from %s group by 1) x where b.video_id = x.video_id', v_rel);
  end if;

  update public.obs_archive_months
     set detached_at = null, detached_by = null, reattached_at = public.obs_archive_agora(), reattach_out_of_order = v_fora,
         unsealed_at = case when v_mudou then public.obs_archive_agora() else unsealed_at end,
         unsealed_reason = case when v_mudou then 'mudou_no_destaque' else unsealed_reason end
   where class = v_class and table_name = p_table and month = p_month and detached_at is not null and dropped_at is null;
  return jsonb_build_object('status', 'ok', 'conteudo_mudou', v_mudou, 'volta_fora_de_ordem', v_fora,
                            'protecao_faltam', pg_catalog.to_jsonb(public.obs_archive_invariante_faltam()),
                            'mae_travada_ms', round(extract(epoch from pg_catalog.clock_timestamp() - v_t0) * 1000));
end $$;
revoke all on function public.obs_archive_reattach_month(uuid, text, date, uuid, boolean) from public, anon, authenticated;
grant execute on function public.obs_archive_reattach_month(uuid, text, date, uuid, boolean) to service_role;
