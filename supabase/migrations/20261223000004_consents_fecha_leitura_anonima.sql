-- Consentimentos: o visitante sem sessão deixa de ler a tabela. O servidor grava e lê por ele (cliente de serviço).
-- Repetível. A leitura do próprio histórico por quem tem conta (consents_self_read) não muda.
do $$
begin
  set local lock_timeout = '5s';
  drop policy if exists consents_anon_by_id_read on public.consents;
  revoke insert, update, delete, truncate on public.consents from anon;
end $$;
