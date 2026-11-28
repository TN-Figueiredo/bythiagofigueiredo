-- =============================================================================
-- MIGRATION: home_vitrine_por_idioma_e_privacidade (parte de schema)
-- Spec: docs/superpowers/specs/2026-11-26-home-canal-por-idioma-design.md (2, 4.2, 4.9)
-- Plano: docs/superpowers/plans/2026-11-27-home-canal-por-idioma.md (Task 1)
--
-- Ordem: colunas de youtube_channels -> backfill da vitrine -> indice unico
-- parcial -> funcoes e triggers a_/b_ -> colunas, check e backfill de
-- privacidade -> indice parcial de videos. (Backfill da vitrine antes dos
-- triggers e do indice: o trigger b_ so libera postgres/service_role.)
-- As RPCs vem na Task 2.
--
-- LIMITE: reaplicar esta migration depois de o dono escolher "Nenhum" religa o
-- canal mais antigo (o `not exists` so protege quando ja ha vitrine). Em prod
-- ela nao reaplica.
-- =============================================================================

set local lock_timeout = '5s';

-- 1. Colunas de youtube_channels ---------------------------------------------
alter table public.youtube_channels
  add column if not exists showcase boolean not null default false;
alter table public.youtube_channels
  add column if not exists privacy_anomaly_since timestamptz null;

-- 2. Backfill da vitrine: o canal mais antigo por site e idioma ---------------
update public.youtube_channels
   set showcase = true
 where id in (
   select id from (
     select id, site_id, locale,
            row_number() over (
              partition by site_id, locale
              order by date_trunc('milliseconds', created_at) nulls last, id
            ) rn
       from public.youtube_channels
   ) x
   where rn = 1
 )
   and not exists (
     select 1 from public.youtube_channels c2
      where c2.site_id = youtube_channels.site_id
        and c2.locale = youtube_channels.locale
        and c2.showcase
   );

-- 3. Indice unico parcial ------------------------------------------------------
create unique index if not exists youtube_channels_showcase_per_locale
  on public.youtube_channels (site_id, locale)
  where showcase;

-- 4. Funcoes e triggers (security invoker, o padrao) ---------------------------
create or replace function public.youtube_channels_locale_zera_showcase()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.locale is distinct from old.locale then
    new.showcase := false;
  end if;
  return new;
end;
$$;

drop trigger if exists a_youtube_channels_locale_zera_showcase on public.youtube_channels;
create trigger a_youtube_channels_locale_zera_showcase
  before update of locale on public.youtube_channels
  for each row execute function public.youtube_channels_locale_zera_showcase();

create or replace function public.youtube_channels_showcase_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('postgres', 'service_role') then
    if tg_op = 'UPDATE' and new.showcase is distinct from old.showcase then
      raise exception 'showcase so muda pela RPC youtube_showcase_set'
        using errcode = '42501';
    elsif tg_op = 'INSERT' and new.showcase then
      raise exception 'showcase so muda pela RPC youtube_showcase_set'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists b_youtube_channels_showcase_guard on public.youtube_channels;
create trigger b_youtube_channels_showcase_guard
  before insert or update of showcase on public.youtube_channels
  for each row execute function public.youtube_channels_showcase_guard();

-- 5. Colunas e check de privacidade em youtube_videos --------------------------
alter table public.youtube_videos add column if not exists privacy_status text null;
alter table public.youtube_videos add column if not exists privacy_checked_at timestamptz null;
alter table public.youtube_videos add column if not exists embeddable boolean null;
alter table public.youtube_videos add column if not exists upload_status text null;
alter table public.youtube_videos add column if not exists live_broadcast_content text null;

alter table public.youtube_videos drop constraint if exists youtube_videos_privacy_status_check;
alter table public.youtube_videos add constraint youtube_videos_privacy_status_check
  check (privacy_status is null or privacy_status in ('public', 'unlisted', 'private'));

-- 6. Backfill de privacidade (a ultima linha da coleta vence; filtro no update)
with ult as (
  select distinct on (site_id, youtube_video_id)
         site_id, youtube_video_id, privacy_status, captured_at
    from public.yt_own_video_meta_daily
   order by site_id, youtube_video_id, day_pt desc, captured_at desc
)
update public.youtube_videos v
   set privacy_status = ult.privacy_status,
       privacy_checked_at = ult.captured_at
  from ult
 where v.site_id = ult.site_id
   and v.youtube_video_id = ult.youtube_video_id
   and ult.privacy_status in ('public', 'unlisted')
   and (v.privacy_checked_at is null or ult.captured_at > v.privacy_checked_at);

-- 7. Indice parcial de videos publicos -----------------------------------------
create index if not exists youtube_videos_public_by_channel
  on public.youtube_videos (channel_id, published_at desc)
  where privacy_status = 'public' and not is_hidden;

-- 8. RPCs (so service_role) -----------------------------------------------------
create or replace function public.youtube_showcase_set(
  p_site_id uuid, p_locale text, p_channel_id uuid, p_actor uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old uuid;
  v_new uuid;
  v_org uuid;
begin
  if p_locale is null or p_locale not in ('pt', 'en') then
    raise exception using errcode = 'P0001', message = 'showcase_locale_invalid';
  end if;

  select org_id into v_org from public.sites where id = p_site_id;

  -- serializa trocas simultaneas e troca de idioma concorrente
  perform 1 from public.youtube_channels
   where site_id = p_site_id and locale = p_locale for update;

  select id into v_old from public.youtube_channels
   where site_id = p_site_id and locale = p_locale and showcase;

  update public.youtube_channels set showcase = false
   where site_id = p_site_id and locale = p_locale and showcase;

  if p_channel_id is not null then
    update public.youtube_channels set showcase = true
     where id = p_channel_id and site_id = p_site_id and locale = p_locale
    returning id into v_new;
    if v_new is null then
      raise exception using errcode = 'P0001', message = 'showcase_channel_mismatch';
    end if;
  end if;

  insert into public.audit_log (actor_user_id, action, resource_type, resource_id, org_id, site_id, before_data, after_data)
  values (p_actor, 'youtube_showcase_set', 'youtube_channel', coalesce(p_channel_id, v_old), v_org, p_site_id,
          jsonb_build_object('channel_id', v_old),
          jsonb_build_object('channel_id', p_channel_id));
end;
$$;

revoke all on function public.youtube_showcase_set(uuid, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.youtube_showcase_set(uuid, text, uuid, uuid) to service_role;

create or replace function public.youtube_videos_privacy_apply(p_site_id uuid, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  with t as (
    select distinct on (youtube_video_id)
           youtube_video_id, privacy_status, embeddable, upload_status, live_broadcast_content
      from rows from (jsonb_to_recordset(p_rows) as (
             youtube_video_id text, privacy_status text, embeddable boolean,
             upload_status text, live_broadcast_content text)) with ordinality
           as r(youtube_video_id, privacy_status, embeddable, upload_status, live_broadcast_content, ord)
     order by youtube_video_id, ord desc
  )
  update public.youtube_videos v
     set privacy_status = t.privacy_status,
         privacy_checked_at = now(),
         embeddable = t.embeddable,
         upload_status = t.upload_status,
         live_broadcast_content = t.live_broadcast_content
    from t
   where v.site_id = p_site_id
     and v.youtube_video_id = t.youtube_video_id;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.youtube_videos_privacy_apply(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.youtube_videos_privacy_apply(uuid, jsonb) to service_role;
