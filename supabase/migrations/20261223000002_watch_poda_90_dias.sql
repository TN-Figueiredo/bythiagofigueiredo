-- =============================================================================
-- MIGRATION: poda da watch passa de 30 para 90 dias, para todos os alvos
-- Redefine public.yt_watch_poda (20261018000005) trocando só o intervalo, nos três lugares.
-- Assinatura, search_path, security e grants não mudam. Volta: reaplicar com 30 dias
-- (o que a volta vencer é apagado na poda seguinte).
-- =============================================================================

create or replace function public.yt_watch_poda(p_agora timestamptz, p_lote integer) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_l integer := 0; v_t integer := 0; v_a integer := 0;
begin
  if p_lote is null or p_lote < 1 or p_lote > 50000 then raise exception 'p_lote fora de 1..50000' using errcode = '22023'; end if;
  delete from public.yt_watch_readings r
   where r.id in (
     select r2.id from public.yt_watch_readings r2
       join public.yt_watch_alvos a on a.site_id = r2.site_id and a.youtube_video_id = r2.youtube_video_id
      where a.saiu_em < p_agora - interval '90 days' and (a.reter_ate is null or a.reter_ate < p_agora)
      limit p_lote);
  get diagnostics v_l = row_count;
  if v_l < p_lote then
    delete from public.yt_watch_thumbs t
     using public.yt_watch_alvos a
     where a.site_id = t.site_id and a.youtube_video_id = t.youtube_video_id
       and a.saiu_em < p_agora - interval '90 days' and (a.reter_ate is null or a.reter_ate < p_agora)
       and not exists (select 1 from public.yt_watch_readings r where r.miniatura_id = t.id);
    get diagnostics v_t = row_count;
    delete from public.yt_watch_alvos a
     where a.saiu_em < p_agora - interval '90 days' and (a.reter_ate is null or a.reter_ate < p_agora)
       and not exists (select 1 from public.yt_watch_readings r where r.site_id = a.site_id and r.youtube_video_id = a.youtube_video_id)
       and not exists (select 1 from public.yt_watch_thumbs t where t.site_id = a.site_id and t.youtube_video_id = a.youtube_video_id);
    get diagnostics v_a = row_count;
  end if;
  return jsonb_build_object('leituras', v_l, 'miniaturas', v_t, 'alvos', v_a, 'sobrou', v_l = p_lote);
end $$;
revoke all on function public.yt_watch_poda(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.yt_watch_poda(timestamptz, integer) to service_role;
