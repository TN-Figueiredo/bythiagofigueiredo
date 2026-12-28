-- =============================================================================
-- MIGRATION: restaurar versão de playlist funciona
--
-- A função recusava o service client (can_edit_site com auth.uid() nulo) e citava
-- a tabela `pipelines`, que não existe. Quem pode editar é conferido na action
-- (requireEditScope + playlistBelongsToSite); aqui só o service_role executa.
--
-- Passa a retornar quanto da versão não voltou: no modo full, itens (conteúdo
-- apagado); no edges_only, ligações (item de uma das pontas já não existe). O tipo de retorno mudou de void, por isso o drop; a migration roda
-- em transação e o código que já está no ar só olha o erro.
-- =============================================================================

drop function if exists public.restore_playlist_snapshot(uuid, uuid, text);

create or replace function public.restore_playlist_snapshot(
  p_playlist_id uuid,
  p_snapshot_id uuid,
  p_mode text default 'full'
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_site_id uuid;
  v_snapshot record;
  v_item_dates jsonb;
  v_edge_dates jsonb;
  v_restored integer;
  v_skipped integer := 0;
begin
  if p_mode is null or p_mode not in ('full', 'edges_only', 'positions_only') then
    raise exception 'Invalid restore mode: %', p_mode;
  end if;

  -- Duas restaurações da mesma playlist esperam uma pela outra.
  select site_id into v_site_id
    from public.playlists
   where id = p_playlist_id
     for update;

  select * into v_snapshot
    from public.playlist_snapshots
   where id = p_snapshot_id
     and playlist_id = p_playlist_id;

  if not found then
    raise exception 'Snapshot not found or does not belong to playlist';
  end if;

  if v_snapshot.site_id is distinct from v_site_id then
    raise exception 'Snapshot site does not match playlist site';
  end if;

  -- Sem as duas listas o modo full apagaria tudo e não reporia nada.
  if jsonb_typeof(v_snapshot.graph_data->'items') is distinct from 'array'
     or jsonb_typeof(v_snapshot.graph_data->'edges') is distinct from 'array' then
    raise exception 'Invalid snapshot data';
  end if;

  -- Versão gravada antes de created_at entrar no graph_data: vale o da linha atual.
  select coalesce(jsonb_object_agg(id, created_at), '{}') into v_item_dates
    from public.playlist_items where playlist_id = p_playlist_id;
  select coalesce(jsonb_object_agg(id, created_at), '{}') into v_edge_dates
    from public.playlist_edges where playlist_id = p_playlist_id;

  if p_mode = 'full' then
    delete from public.playlist_edges where playlist_id = p_playlist_id;
    delete from public.playlist_items where playlist_id = p_playlist_id;

    insert into public.playlist_items (
      id, playlist_id, blog_post_id, newsletter_edition_id,
      pipeline_id, sort_order, position_x, position_y, created_at
    )
    select
      (item->>'id')::uuid,
      p_playlist_id,
      (item->>'blog_post_id')::uuid,
      (item->>'newsletter_edition_id')::uuid,
      (item->>'pipeline_id')::uuid,
      (item->>'sort_order')::int,
      (item->>'position_x')::real,
      (item->>'position_y')::real,
      coalesce((item->>'created_at')::timestamptz, (v_item_dates->>(item->>'id'))::timestamptz, now())
    from jsonb_array_elements(v_snapshot.graph_data->'items') as item
    where (item->>'blog_post_id' is null
             or exists (select 1 from public.blog_posts where id = (item->>'blog_post_id')::uuid))
      and (item->>'newsletter_edition_id' is null
             or exists (select 1 from public.newsletter_editions where id = (item->>'newsletter_edition_id')::uuid))
      and (item->>'pipeline_id' is null
             or exists (select 1 from public.content_pipeline where id = (item->>'pipeline_id')::uuid));

    get diagnostics v_restored = row_count;
    v_skipped := coalesce(jsonb_array_length(v_snapshot.graph_data->'items'), 0) - v_restored;
  elsif p_mode = 'edges_only' then
    delete from public.playlist_edges where playlist_id = p_playlist_id;
  end if;

  if p_mode in ('full', 'edges_only') then
    insert into public.playlist_edges (
      id, playlist_id, source_item_id, target_item_id, edge_type, label, created_at
    )
    select
      (edge->>'id')::uuid,
      p_playlist_id,
      (edge->>'source_item_id')::uuid,
      (edge->>'target_item_id')::uuid,
      edge->>'edge_type',
      edge->>'label',
      coalesce((edge->>'created_at')::timestamptz, (v_edge_dates->>(edge->>'id'))::timestamptz, now())
    from jsonb_array_elements(v_snapshot.graph_data->'edges') as edge
    where (edge->>'source_item_id')::uuid in (select id from public.playlist_items where playlist_id = p_playlist_id)
      and (edge->>'target_item_id')::uuid in (select id from public.playlist_items where playlist_id = p_playlist_id)
    on conflict do nothing;

    if p_mode = 'edges_only' then
      get diagnostics v_restored = row_count;
      v_skipped := jsonb_array_length(v_snapshot.graph_data->'edges') - v_restored;
    end if;
  else
    update public.playlist_items pi
       set position_x = (item->>'position_x')::real,
           position_y = (item->>'position_y')::real,
           sort_order = (item->>'sort_order')::int
      from jsonb_array_elements(v_snapshot.graph_data->'items') as item
     where pi.playlist_id = p_playlist_id
       and pi.id = (item->>'id')::uuid;
  end if;

  return v_skipped;
end;
$$;

revoke execute on function public.restore_playlist_snapshot(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.restore_playlist_snapshot(uuid, uuid, text) to service_role;
