-- Há migrations que agendam net.http_post: nada de cron chamando para fora durante o teste.
-- O banco da CI não tem pg_cron; sem a tabela, não há o que desligar.
do $$ begin
  if to_regclass('cron.job') is not null then
    execute $q$ select cron.unschedule(jobid) from cron.job where command ilike '%http%' $q$;
  end if;
end $$;
