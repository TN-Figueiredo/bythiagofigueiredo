-- Só para a CI: a home em inglês precisa de uma newsletter `en` ativa, senão o formulário fica pausado e
-- desabilitado (a migration 20260507000004 deixa só a main-pt). Fora do dev.sql de propósito. Idempotente.
insert into public.newsletter_types (id, site_id, locale, name, slug, active, is_internal)
select 'e2e-h4-en', s.id, 'en', 'E2E newsletter', 'e2e-h4-en', true, false
from public.sites s where s.slug = 'bythiagofigueiredo'
on conflict (id) do update set active = true, is_internal = false;
