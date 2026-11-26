-- A5, dono 26/11/2026: guardar as leituras dos Shorts que saíram da watch com INCLUIR_SHORTS = false (f9e7b1952).
-- Sem isto, a yt_watch_poda apaga leituras, miniaturas e alvo 30 dias depois de saiu_em (~26/12).
-- Medido em 26/11 (leitura): 195 alvos Short saídos em 26/11, ~18,3 mil leituras.
-- Data distante, não 'infinity': 'infinity' é a marca da remoção de canal (competitor_channel_request_removal)
-- e o "Desfazer" restaura o valor anterior (removal_reter_antes), então este valor sobrevive a pedir e desfazer.
-- Idempotente: greatest() não encurta reter_ate já maior; rodar de novo não muda nada.
update public.yt_watch_alvos a
   set reter_ate = greatest(coalesce(a.reter_ate, '-infinity'::timestamptz), timestamptz '2099-12-31 00:00:00+00')
  from public.competitor_videos cv
 where cv.video_id = a.youtube_video_id
   and cv.is_short
   and a.saiu_em >= timestamptz '2026-11-26 00:00:00-03'
   and a.saiu_em <  timestamptz '2026-11-27 00:00:00-03';
