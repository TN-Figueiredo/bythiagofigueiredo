-- =============================================================================
-- MIGRATION: lgpd_fecha_escrita_do_usuario
-- =============================================================================
-- Pedidos LGPD, arquivos exportados e a escrita de consentimentos passam a ser só do servidor (cliente de serviço).
-- O usuário continua lendo o próprio histórico (policy lgpd_requests_self_read) e
-- baixa o arquivo pelo link assinado que o servidor emite.
--
-- DESFAZER:
--   grant insert, update, delete on public.lgpd_requests to anon, authenticated;
--   create policy lgpd_requests_self_insert on public.lgpd_requests for insert to authenticated
--     with check (user_id = auth.uid());
--   create policy lgpd_exports_own_select on storage.objects for select to authenticated
--     using (bucket_id = 'lgpd-exports' and name like auth.uid()::text || '/%');
--   grant insert, update, delete on public.consents to authenticated;
--   create policy consents_self_insert on public.consents for insert to authenticated with check (user_id = auth.uid());
--   create policy consents_self_update on public.consents for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
-- =============================================================================

-- Num bloco só: o `db push` manda o arquivo sem BEGIN, e assim o lock_timeout vale para tudo.
do $$
begin
  set local lock_timeout = '5s';

  drop policy if exists lgpd_requests_self_insert on public.lgpd_requests;
  revoke insert, update, delete on public.lgpd_requests from anon, authenticated;
  drop policy if exists lgpd_exports_own_select on storage.objects;
  drop policy if exists consents_anon_by_id_read on public.consents;
  drop policy if exists consents_self_insert on public.consents;
  drop policy if exists consents_self_update on public.consents;
  revoke insert, update, delete, truncate on public.consents from anon, authenticated;
  revoke truncate on public.lgpd_requests from anon, authenticated;
end $$;
