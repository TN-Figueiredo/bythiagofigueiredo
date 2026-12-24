-- =============================================================================
-- MIGRATION: watch_prova_rodada_completa
-- ATENCAO: o literal 3 de `count(*) = 3` abaixo e RODADA.leiturasPorRodada (apps/web/src/lib/youtube/watch/rodada.ts); mude os dois juntos
-- (teste em test/youtube/watch/disparo.test.ts, 'M4 acoplamento').
-- yt_watch_prova (Phil I2): rodadas_24h, menos_de_3_rodadas_24h e rodadas_longas_24h contam só rodada
-- completa (3 leituras, >= 1 com título). Mesmos nome, assinatura, grants e chaves do jsonb. Idempotente.
-- =============================================================================

-- ── 4d. Prova diária (spec §10.2). Motivos de coleta: null = sem cor (coleta desligada ou era atual com < 24 h) ──
create or replace function public.yt_watch_prova(p_agora timestamptz, p_coleta_ligada boolean, p_candidatos_esperados integer)
returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_desde timestamptz; v_primeira timestamptz;
  v_ativos integer; v_atrasados integer; v_menos integer;
  v_l integer; v_ind integer; v_err integer; v_semt integer; v_soc integer; v_jog integer; v_fora integer; v_idi integer; v_rod integer; v_longas integer;
  v_por_erro jsonb; v_madura boolean; v_den numeric;
  m_bloq boolean; m_layout boolean; m_rod boolean; m_alvos boolean; m_cap boolean; m_oficial boolean;
  v_demanda integer; v_razao numeric; v_conc30 integer;
  -- r2 Phil m2: capacidade = disparos/dia x K; trocar K ANTES do db:new se o P-V medir K < 16
  v_disparos constant integer := 72; v_k constant integer := 16; v_capacidade constant integer := v_disparos * v_k;
begin
  -- início da era contínua atual da leitura_watch: a última execução sem outra nas 6 h anteriores
  select max(started_at) into v_desde from (
    select started_at, lag(started_at) over (order by started_at) as ant
      from public.competitor_agenda_runs where task = 'leitura_watch' and started_at <= p_agora
  ) e where ant is null or started_at - ant > interval '6 hours';

  select count(*) filter (where saiu_em is null),
         count(*) filter (where saiu_em is null and proxima_rodada_em < p_agora - interval '2 hours')
    into v_ativos, v_atrasados from public.yt_watch_alvos;

  select count(*) into v_menos from public.yt_watch_alvos a
   where a.saiu_em is null and a.ativo_desde < p_agora - interval '24 hours'
     and (select count(*) from (
            select r.rodada_id from public.yt_watch_readings r
             where r.site_id = a.site_id and r.youtube_video_id = a.youtube_video_id
               and r.lida_em > p_agora - case when a.rodadas_por_dia = 1 then interval '26 hours' else interval '24 hours' end
               and r.lida_em <= p_agora
             group by r.rodada_id
            having count(*) = 3 and bool_or(r.erro is null and (r.titulo_exibido is not null or r.titulos_divergentes is not null))) c)
         < case when a.rodadas_por_dia = 1 then 1 else 3 end;

  select count(*), count(*) filter (where erro = 'indisponivel'),
         count(*) filter (where erro is not null and erro <> 'indisponivel'),
         count(*) filter (where erro is null and renderers_presentes = 0 and titulos_divergentes is null),
         count(*) filter (where erro is null and titulo_oficial is null and not jogador_bloqueado and (titulo_exibido is not null or titulos_divergentes is not null)),  -- r3: oficial ausente sem bloqueio (r3b Phil: leitura de teste conta)
         count(*) filter (where jogador_bloqueado), count(*) filter (where erro = 'fora_do_formato'),
         count(*) filter (where erro is null and idioma is not null and idioma <> 'pt-BR')
    into v_l, v_ind, v_err, v_semt, v_soc, v_jog, v_fora, v_idi
    from public.yt_watch_readings where lida_em > p_agora - interval '24 hours' and lida_em <= p_agora;

  -- I2 (Phil): rodada que conta = 3 leituras e ao menos 1 com título; parcial não conta (ela só recua)
  select count(*) into v_rod from (
    select rodada_id from public.yt_watch_readings where lida_em > p_agora - interval '24 hours' and lida_em <= p_agora
     group by rodada_id having count(*) = 3 and bool_or(erro is null and (titulo_exibido is not null or titulos_divergentes is not null))) g;

  select count(*) into v_longas from (
    select rodada_id from public.yt_watch_readings where lida_em > p_agora - interval '24 hours' and lida_em <= p_agora
     group by rodada_id having count(*) = 3 and bool_or(erro is null and (titulo_exibido is not null or titulos_divergentes is not null))
        and max(lida_em) - min(lida_em) > interval '10 minutes') g;

  select coalesce(jsonb_object_agg(erro, n), '{}'::jsonb) into v_por_erro from (
    select erro, count(*) n from public.yt_watch_readings
     where lida_em > p_agora - interval '24 hours' and lida_em <= p_agora and erro is not null group by erro) g;

  select min(lida_em) into v_primeira from public.yt_watch_readings;

  -- r1 Phil I10: a capacidade (72 disparos x K=16 = 1.152 rodadas/dia) contra a demanda medida
  select coalesce(sum(rodadas_por_dia), 0) into v_demanda from public.yt_watch_alvos where saiu_em is null;
  v_razao := round(v_capacidade::numeric / nullif(v_demanda, 0), 2);
  -- r1 Phil M8: conferência de que a lista de candidatos não esvaziou em silêncio (sem motivo)
  select count(*) into v_conc30 from public.competitor_videos where published_at > p_agora - interval '30 days';

  v_madura := coalesce(p_coleta_ligada, false) and v_desde is not null and v_desde < p_agora - interval '24 hours';
  if v_madura then
    m_bloq := (v_l - v_ind) >= 30 and v_err::numeric / (v_l - v_ind) > 0.5;
    v_den := v_l - v_err - v_ind;
    m_layout := v_den > 0 and v_semt::numeric / v_den > 0.2;
    m_oficial := v_den > 0 and v_soc::numeric / v_den > 0.2;  -- r3: v_den = leituras sem erro
    m_rod := v_menos > 0 or v_atrasados > 0;
  end if;
  if coalesce(p_coleta_ligada, false) and v_demanda is not null then m_cap := v_demanda * 1.5 > v_capacidade; end if;  -- r2: mesma conta da razão sem arredondar (769 -> true com razão 1,50 na tela)
  if coalesce(p_coleta_ligada, false) and p_candidatos_esperados is not null and v_desde is not null then
    if p_candidatos_esperados > 0 and v_ativos = 0 then m_alvos := true;
    elsif v_madura then m_alvos := p_candidatos_esperados > 0 and v_ativos < 0.5 * p_candidatos_esperados;
    end if;
  end if;

  return jsonb_build_object(
    'candidatos_esperados', p_candidatos_esperados, 'alvos_ativos', v_ativos, 'alvos_atrasados', v_atrasados,
    'menos_de_3_rodadas_24h', v_menos, 'leituras_24h', v_l, 'indisponiveis_24h', v_ind, 'com_erro_24h', v_err,
    'sem_titulo_24h', v_semt, 'sem_oficial_sem_bloqueio_24h', v_soc, 'jogador_bloqueado_24h', v_jog, 'fora_do_formato_24h', v_fora, 'idioma_diferente_24h', v_idi,
    'rodadas_24h', v_rod, 'rodadas_longas_24h', v_longas, 'por_erro', v_por_erro,
    'primeira_leitura', v_primeira, 'coleta_desde', v_desde,
    'demanda_rodadas_dia', v_demanda, 'capacidade_razao', v_razao, 'capacidade_rodadas_dia', v_capacidade, 'concorrentes_30d', v_conc30,
    'motivos', jsonb_build_object('leitura_bloqueada', m_bloq, 'layout_mudou', m_layout, 'rodadas_faltando', m_rod, 'sem_alvos', m_alvos, 'capacidade_curta', m_cap, 'oficial_sumiu', m_oficial));
end $$;
revoke all on function public.yt_watch_prova(timestamptz, boolean, integer) from public, anon, authenticated;
grant execute on function public.yt_watch_prova(timestamptz, boolean, integer) to service_role;
