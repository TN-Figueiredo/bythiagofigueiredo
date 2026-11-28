-- =============================================================================
-- MIGRATION: newsletter_types.is_internal (H4 T1)
-- Marca tipo de newsletter interno (teste) para a home pública não listá-lo.
-- Idempotente. Volta: drop column if exists is_internal (depois de reverter o filtro no código).
-- =============================================================================

set lock_timeout = '5s';
alter table public.newsletter_types add column if not exists is_internal boolean not null default false;
update public.newsletter_types set is_internal = true where id = 'test-daily-validation';
