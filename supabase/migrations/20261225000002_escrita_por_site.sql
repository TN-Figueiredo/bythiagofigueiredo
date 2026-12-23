-- =============================================================================
-- MIGRATION: escrita amarrada ao site
--
-- 1. social_posts: a chave de idempotência passa a ser única por (site_id, idempotency_key).
--    O índice novo entra antes de o antigo sair: não há instante sem unicidade.
-- 2. Policies de escrita de newsletter_types, authors, social_templates, blog_translations e
--    campaign_translations passam a olhar o site da linha (nas traduções, o site do pai).
--    Só aperta: em authors, social_templates e nas traduções a condição de antes (is_staff())
--    continua e soma-se can_edit_site(site). newsletter_types usa só can_edit_site, que já é
--    subconjunto de is_member_staff(). Linha sem site (modelo global): só super_admin.
--    Repórter não escreve em nenhuma delas. A leitura não muda.
--    Os gatilhos de slug de tradução seguem SECURITY INVOKER: quem passa nas policies tem
--    papel staff no JWT e can_edit_site, logo lê todas as traduções e os posts do site.
--    Dar escrita a quem não lê rascunho exige mudar os gatilhos junto.
--    As escritas do código usam o cliente de serviço, que não passa por RLS.
--
-- VOLTA ATRÁS (migration nova). Antes, conferir que não há chave repetida entre sites:
--   select idempotency_key from public.social_posts group by 1 having count(*) > 1;
--   alter table public.social_posts add constraint social_posts_idempotency_key_key unique (idempotency_key);
--   drop index if exists public.social_posts_site_idempotency_key;
--
--   drop policy if exists staff_read_types on public.newsletter_types;
--   drop policy if exists newsletter_types_insert on public.newsletter_types;
--   drop policy if exists newsletter_types_update on public.newsletter_types;
--   drop policy if exists newsletter_types_delete on public.newsletter_types;
--   drop policy if exists staff_manage_types on public.newsletter_types;
--   create policy staff_manage_types on public.newsletter_types for all
--     using (public.is_member_staff()) with check (public.is_member_staff());
--
--   drop policy if exists authors_insert on public.authors;
--   drop policy if exists authors_update on public.authors;
--   drop policy if exists authors_delete on public.authors;
--   drop policy if exists authors_staff_write on public.authors;
--   create policy authors_staff_write on public.authors for all
--     using (public.is_staff()) with check (public.is_staff());
--
--   drop policy if exists social_templates_insert on public.social_templates;
--   create policy social_templates_insert on public.social_templates for insert to authenticated
--     with check (public.is_staff());
--   drop policy if exists social_templates_update on public.social_templates;
--   create policy social_templates_update on public.social_templates for update to authenticated
--     using (public.is_staff()) with check (public.is_staff());
--   drop policy if exists social_templates_delete on public.social_templates;
--   create policy social_templates_delete on public.social_templates for delete to authenticated
--     using (public.is_staff());
--
--   drop policy if exists blog_translations_insert on public.blog_translations;
--   drop policy if exists blog_translations_update on public.blog_translations;
--   drop policy if exists blog_translations_delete on public.blog_translations;
--   drop policy if exists blog_translations_staff_write on public.blog_translations;
--   create policy blog_translations_staff_write on public.blog_translations for all
--     using (public.is_staff()) with check (public.is_staff());
--
--   drop policy if exists campaign_translations_insert on public.campaign_translations;
--   drop policy if exists campaign_translations_update on public.campaign_translations;
--   drop policy if exists campaign_translations_delete on public.campaign_translations;
--   drop policy if exists "campaign_translations staff write" on public.campaign_translations;
--   create policy "campaign_translations staff write" on public.campaign_translations for all to authenticated
--     using (public.is_staff()) with check (public.is_staff());
-- =============================================================================

set local lock_timeout = '5s';

-- ── 1. social_posts ──────────────────────────────────────────────────────────
create unique index if not exists social_posts_site_idempotency_key
  on public.social_posts (site_id, idempotency_key);
alter table public.social_posts
  drop constraint if exists social_posts_idempotency_key_key;

-- ── newsletter_types ─────────────────────────────────────────────────────────
-- A policy antiga (FOR ALL) também dava leitura; ela fica igual, separada.
drop policy if exists staff_read_types on public.newsletter_types;
create policy staff_read_types on public.newsletter_types for select
  using (public.is_member_staff());

drop policy if exists staff_manage_types on public.newsletter_types;

drop policy if exists newsletter_types_insert on public.newsletter_types;
create policy newsletter_types_insert on public.newsletter_types for insert to authenticated
  with check (public.can_edit_site(site_id));
drop policy if exists newsletter_types_update on public.newsletter_types;
create policy newsletter_types_update on public.newsletter_types for update to authenticated
  using (public.can_edit_site(site_id)) with check (public.can_edit_site(site_id));
drop policy if exists newsletter_types_delete on public.newsletter_types;
create policy newsletter_types_delete on public.newsletter_types for delete to authenticated
  using (public.can_edit_site(site_id));

-- ── authors ──────────────────────────────────────────────────────────────────
drop policy if exists authors_staff_write on public.authors;

drop policy if exists authors_insert on public.authors;
create policy authors_insert on public.authors for insert to authenticated
  with check (public.is_staff() and public.can_edit_site(site_id));
drop policy if exists authors_update on public.authors;
create policy authors_update on public.authors for update to authenticated
  using (public.is_staff() and public.can_edit_site(site_id))
  with check (public.is_staff() and public.can_edit_site(site_id));
drop policy if exists authors_delete on public.authors;
create policy authors_delete on public.authors for delete to authenticated
  using (public.is_staff() and public.can_edit_site(site_id));

-- ── social_templates ─────────────────────────────────────────────────────────
drop policy if exists social_templates_insert on public.social_templates;
create policy social_templates_insert on public.social_templates for insert to authenticated
  with check (public.is_staff() and public.can_edit_site(site_id));
drop policy if exists social_templates_update on public.social_templates;
create policy social_templates_update on public.social_templates for update to authenticated
  using (public.is_staff() and public.can_edit_site(site_id))
  with check (public.is_staff() and public.can_edit_site(site_id));
drop policy if exists social_templates_delete on public.social_templates;
create policy social_templates_delete on public.social_templates for delete to authenticated
  using (public.is_staff() and public.can_edit_site(site_id));

-- ── blog_translations (pelo post) ────────────────────────────────────────────
drop policy if exists blog_translations_staff_write on public.blog_translations;

drop policy if exists blog_translations_insert on public.blog_translations;
create policy blog_translations_insert on public.blog_translations for insert to authenticated
  with check (public.is_staff() and exists (
    select 1 from public.blog_posts p
    where p.id = blog_translations.post_id and public.can_edit_site(p.site_id)));
drop policy if exists blog_translations_update on public.blog_translations;
create policy blog_translations_update on public.blog_translations for update to authenticated
  using (public.is_staff() and exists (
    select 1 from public.blog_posts p
    where p.id = blog_translations.post_id and public.can_edit_site(p.site_id)))
  with check (public.is_staff() and exists (
    select 1 from public.blog_posts p
    where p.id = blog_translations.post_id and public.can_edit_site(p.site_id)));
drop policy if exists blog_translations_delete on public.blog_translations;
create policy blog_translations_delete on public.blog_translations for delete to authenticated
  using (public.is_staff() and exists (
    select 1 from public.blog_posts p
    where p.id = blog_translations.post_id and public.can_edit_site(p.site_id)));

-- ── campaign_translations (pela campanha) ────────────────────────────────────
drop policy if exists "campaign_translations staff write" on public.campaign_translations;

drop policy if exists campaign_translations_insert on public.campaign_translations;
create policy campaign_translations_insert on public.campaign_translations for insert to authenticated
  with check (public.is_staff() and exists (
    select 1 from public.campaigns c
    where c.id = campaign_translations.campaign_id and public.can_edit_site(c.site_id)));
drop policy if exists campaign_translations_update on public.campaign_translations;
create policy campaign_translations_update on public.campaign_translations for update to authenticated
  using (public.is_staff() and exists (
    select 1 from public.campaigns c
    where c.id = campaign_translations.campaign_id and public.can_edit_site(c.site_id)))
  with check (public.is_staff() and exists (
    select 1 from public.campaigns c
    where c.id = campaign_translations.campaign_id and public.can_edit_site(c.site_id)));
drop policy if exists campaign_translations_delete on public.campaign_translations;
create policy campaign_translations_delete on public.campaign_translations for delete to authenticated
  using (public.is_staff() and exists (
    select 1 from public.campaigns c
    where c.id = campaign_translations.campaign_id and public.can_edit_site(c.site_id)));
