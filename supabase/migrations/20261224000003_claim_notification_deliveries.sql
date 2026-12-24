-- O1 Task 6b: reserva (lease) das entregas de notificacao, para dois workers nao enviarem a mesma linha.
-- Marca next_retry_at = now() + lease nas linhas devolvidas; o deliver reescreve o proprio estado ao terminar,
-- e a linha esquecida (worker morto) volta sozinha quando o lease vence.
--
-- Caminho de volta (funcao nova, nada a migrar). ORDEM: volte o codigo do deliver ANTES do drop; o codigo
-- novo chama esta RPC e, sem ela, a fila para (selectErr lanca).
--   drop function public.claim_notification_deliveries(int, interval);

set local lock_timeout = '5s';

create or replace function public.claim_notification_deliveries(
  p_limit int, p_lease interval default '10 minutes'
) returns setof public.notification_deliveries
language sql security definer set search_path = '' as $$
  update public.notification_deliveries d
     set next_retry_at = now() + p_lease
   where d.id in (
     select id from public.notification_deliveries
      where status in ('pending', 'failed') and next_retry_at <= now()
      order by next_retry_at
      limit p_limit
      for update skip locked
   )
  returning d.*;
$$;

revoke all on function public.claim_notification_deliveries(int, interval) from public, anon, authenticated;
grant execute on function public.claim_notification_deliveries(int, interval) to service_role;
