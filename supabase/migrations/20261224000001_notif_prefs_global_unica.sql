-- =============================================================================
-- MIGRATION: notif_prefs_global_unica (O1, Task 1)
-- =============================================================================
-- Por que: no Postgres NULL e distinto de NULL em UNIQUE; o upsert da preferencia global (category null) nunca
-- achava conflito e inseria uma linha nova a cada save. Com 2+ linhas globais o maybeSingle() de resolveChannels
-- falha e valem os defaults do emissor. Esta migration deduplica (fica a mais recente por (updated_at, id)),
-- troca a constraint por `unique nulls not distinct` e acerta os indices da fila de entregas.
--
-- ENSAIO (rodar antes e guardar a saida): linhas globais que serao apagadas
--   select id, user_id, site_id, updated_at from notification_preferences p
--    where category is null and exists (select 1 from notification_preferences q
--     where q.category is null and q.user_id = p.user_id and q.site_id = p.site_id
--       and (q.updated_at, q.id) > (p.updated_at, p.id));
--
-- Q1 (antes e depois; depois tem de voltar vazia):
--   select user_id, site_id, count(*) from notification_preferences where category is null group by 1,2 having count(*) > 1;
--
-- Caminho de volta: notification_preferences_bkp_o1 (copia das globais pre-dedupe), com RLS e sem acesso de
-- anon/authenticated. DROP 30 dias apos o db:push:prod (check no ACOMPANHAMENTO):
--   delete from public.notification_preferences_bkp_o1 b where not exists (select 1 from auth.users u where u.id = b.user_id);  -- antes (LGPD: a copia nao segue a exclusao)
--   drop table public.notification_preferences_bkp_o1;
--
-- DESFAZER (antes do drop da _bkp_o1):
--   alter table public.notification_preferences drop constraint notification_preferences_user_site_cat_key;
--   alter table public.notification_preferences add constraint notification_preferences_user_id_site_id_category_key unique (user_id, site_id, category);
--   insert into public.notification_preferences select b.* from public.notification_preferences_bkp_o1 b
--    where not exists (select 1 from public.notification_preferences p where p.id = b.id)
--      and exists (select 1 from auth.users u where u.id = b.user_id)
--      and exists (select 1 from public.sites s where s.id = b.site_id);
--   create index idx_deliveries_pending on public.notification_deliveries (next_retry_at) where status = 'pending';
-- =============================================================================

-- Lock, copia, dedupe e troca da constraint no MESMO bloco: o `db push` manda o arquivo sem BEGIN, e
-- `lock table` solto e recusado (25P01). Assim o lock vale ate a troca.
do $$
begin
  set local lock_timeout = '5s';

  -- Um save no meio faria o add constraint falhar.
  lock table public.notification_preferences in share row exclusive mode;

  -- Copia pre-dedupe (se ja existir, nao acrescenta dado novo).
  create table if not exists public.notification_preferences_bkp_o1 as
    select * from public.notification_preferences where category is null;

  alter table public.notification_preferences_bkp_o1 enable row level security;
  revoke all on public.notification_preferences_bkp_o1 from anon, authenticated;
  comment on table public.notification_preferences_bkp_o1 is
    'O1: copia pre-dedupe; DROP 30 dias apos o db:push:prod (check no ACOMPANHAMENTO)';

  -- Fica a mais recente por (updated_at, id).
  delete from public.notification_preferences p
    using public.notification_preferences q
   where p.category is null and q.category is null
     and p.user_id = q.user_id and p.site_id = q.site_id
     and (p.updated_at, p.id) < (q.updated_at, q.id);

  alter table public.notification_preferences
    drop constraint if exists notification_preferences_user_id_site_id_category_key;

  if not exists (select 1 from pg_constraint where conname = 'notification_preferences_user_site_cat_key') then
    alter table public.notification_preferences
      add constraint notification_preferences_user_site_cat_key
      unique nulls not distinct (user_id, site_id, category);
  end if;
end $$;

-- Fila de entregas: cobre pending e failed; indice parcial das mortas (health, janela por created_at).
create index if not exists idx_deliveries_due
  on public.notification_deliveries (next_retry_at) where status in ('pending', 'failed');
drop index if exists public.idx_deliveries_pending;
create index if not exists idx_deliveries_dead
  on public.notification_deliveries (created_at) where status = 'dead';
