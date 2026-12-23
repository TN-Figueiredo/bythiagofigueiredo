-- Semente idempotente da validação do CMS. Só no banco local, pelo nome do container:
--   docker exec -i supabase_db_bythiagofigueiredo psql -U postgres -d postgres -v ON_ERROR_STOP=1 < apps/web/e2e/cms-junto/semente.sql
begin;
-- há migrations que agendam net.http_post: nada de cron chamando para fora durante o teste
do $$ begin
  if to_regclass('cron.job') is not null then
    execute $q$ select cron.unschedule(jobid) from cron.job where command ilike '%http%' $q$;
  end if;
end $$;
delete from public.tracked_links where code like 'val-%';
insert into public.tracked_links (site_id, code, title, destination_url, redirect_type, source_type, password_hash, activates_at, expires_at, active, click_limit)
select s.id, v.code, v.title, 'http://localhost:3997/pt?de=' || v.code, 307, 'manual', v.pw, v.ativa, v.expira, true, v.lim
from public.sites s,
 (values
   ('val-senha',    'Val senha',     encode(sha256(convert_to('senha-local','UTF8')),'hex'), null::timestamptz, null::timestamptz, null::int),
   ('val-expirado', 'Val expirado',  null, null, now() - interval '1 hour', null),
   ('val-agenda',   'Val agendado',  null, now() + interval '2 days', null, null),
   ('val-limite',   'Val limite 1',  null, null, null, 1)
 ) as v(code, title, pw, ativa, expira, lim)
where s.slug = 'bythiagofigueiredo';

delete from public.youtube_videos where youtube_video_id like 'valvid%';
delete from public.youtube_channels where slug = 'val-canal';
insert into public.youtube_channels (site_id, channel_id, locale, handle, name, uploads_playlist_id, slug, showcase)
select s.id, 'UCvalcanal', 'pt', '@val', 'Canal de Validação', 'UUvalcanal', 'val-canal',
       not exists (select 1 from public.youtube_channels c where c.site_id = s.id and c.locale = 'pt' and c.showcase)
from public.sites s where s.slug = 'bythiagofigueiredo';
insert into public.youtube_videos (site_id, channel_id, youtube_video_id, title, duration, duration_seconds, privacy_status, is_hidden, published_at)
select c.site_id, c.id, 'valvid0000' || n, 'Vídeo de validação ' || n, '10:00', 600, 'public', false, now() - make_interval(days => n)
from public.youtube_channels c, generate_series(1,4) n where c.slug = 'val-canal';
commit;
