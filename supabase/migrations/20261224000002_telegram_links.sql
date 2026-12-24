-- O1 Task 3: vinculo Telegram por usuario + pareamento e desvinculo atomicos.
-- Sem policy: so o service role acessa (as funcoes sao security definer, so service_role executa).
--
-- Caminho de volta (a tabela nasce vazia em producao; nada a migrar):
--   drop function public.telegram_pair(text,text,bigint,text);
--   drop function public.telegram_unlink(text,uuid,text);
--   drop table public.telegram_links;
--   (se quiser, recriar a policy telegram_tokens_select_own e devolver o select a authenticated)

set local lock_timeout = '5s';

create table if not exists public.telegram_links (
  user_id           uuid primary key references auth.users(id) on delete cascade,
  chat_id           text not null unique check (chat_id ~ '^[0-9]{1,20}$'),
  telegram_user_id  bigint not null,
  telegram_username text null,
  linked_at         timestamptz not null default now(),
  blocked_at        timestamptz null
);

alter table public.telegram_links enable row level security;
revoke all on public.telegram_links from anon, authenticated;
revoke all on public.telegram_connection_tokens from anon, authenticated;
drop policy if exists telegram_tokens_select_own on public.telegram_connection_tokens;

create index if not exists idx_telegram_links_blocked on public.telegram_links (blocked_at) where blocked_at is not null;

create or replace function public.telegram_pair(
  p_hash text, p_chat_id text, p_tg_user_id bigint, p_username text default null
) returns table(out_user_id uuid, out_site_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_site uuid;
begin
  update public.telegram_connection_tokens t
     set used_at = now()
   where t.token = p_hash and t.used_at is null and t.expires_at > now()
  returning t.user_id, t.site_id into v_user, v_site;

  if v_user is null then
    return;
  end if;

  -- Quem perde o chat para outro usuario tambem fica com o Telegram desligado (mesma regra do telegram_unlink).
  with gone as (
    delete from public.telegram_links l
     where l.chat_id = p_chat_id and l.user_id <> v_user
    returning l.user_id
  )
  update public.notification_preferences np
     set channel_telegram = false
   where np.user_id in (select g.user_id from gone g);

  insert into public.telegram_links as l (user_id, chat_id, telegram_user_id, telegram_username, linked_at, blocked_at)
  values (v_user, p_chat_id, p_tg_user_id, p_username, now(), null)
  on conflict (user_id) do update
    set chat_id = excluded.chat_id,
        telegram_user_id = excluded.telegram_user_id,
        telegram_username = excluded.telegram_username,
        linked_at = now(),
        blocked_at = null;

  return query select v_user, v_site;
end;
$$;

drop function if exists public.telegram_unlink(uuid, text, text);

create or replace function public.telegram_unlink(p_reason text, p_user uuid default null, p_chat_id text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
begin
  if p_reason is null or p_reason not in ('blocked', 'stop', 'manual') then
    raise exception 'telegram_unlink: motivo invalido %', p_reason;
  end if;

  select l.user_id into v_user
    from public.telegram_links l
   where (p_user is null or l.user_id = p_user)
     and (p_chat_id is null or l.chat_id = p_chat_id)
     and (p_user is not null or p_chat_id is not null);

  if v_user is null then
    return;
  end if;

  if p_reason = 'blocked' then
    update public.telegram_links set blocked_at = coalesce(blocked_at, now()) where user_id = v_user;
  else
    delete from public.telegram_links where user_id = v_user;
  end if;

  update public.notification_preferences set channel_telegram = false where user_id = v_user;
end;
$$;

revoke all on function public.telegram_pair(text, text, bigint, text) from public, anon, authenticated;
revoke all on function public.telegram_unlink(text, uuid, text) from public, anon, authenticated;
grant execute on function public.telegram_pair(text, text, bigint, text) to service_role;
grant execute on function public.telegram_unlink(text, uuid, text) to service_role;
