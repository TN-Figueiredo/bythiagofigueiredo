import { COMMENT_RULES } from './comentarios/regras'
import { MEASURE_RULES } from './medidas/regras'
import { PROPRIO_RULES } from './proprio-versoes/regras'
import { ACESSO_IA_RULES } from './acesso-ia/regras'
import { CONTEXTO_IA_RULES } from './contexto-ia/regras'
import { X3_RULES } from './playlists/regras'

/** Port of dados.js:113-133 (single source of rules) + tierOf + NICHES. */
export const RULES = {
  outlierMin: 2,
  weakBase: 3,
  effect: { afterDays: 7, maxBeforeDays: 7, minBeforeDays: 3, minN: 5, pp: 10, simultHours: 48 },
  pattern: { minN: 10, minDiff: 0.3 },
  attribution: { solo: 0.6, second: 0.2 },
  theme: { minCount: 3, minShare: 0.4, trend: { minDelta: 3, minPct: 0.25, text: '▲/▼ só quando a diferença entre os últimos 90 dias e os 90 anteriores é de 3 vídeos ou mais E de 25% ou mais; senão ≈' },
    // New in the production port (Task 27, ruling R49): ▲/▼ only when the forja gave a theme to at least this share of the
    // videos in EACH window (≤ 90 d and 91–180 d), and to at least one video of the previous window; otherwise no trend.
    coverage: { minShare: 0.8 } },
  habit: { minCount: 3, minShare: 0.3, weeks: 13 },
  tiers: { mid: 2, high: 5, top: 10 },
  testCompareMaxDays: 14,
  // New (plan 2026-10-07-observatorio-historico-muitas-versoes, ruling R121): two changes of the same field at most this many
  // days apart belong to the same run ("trocas em sequência"). The comparison is inclusive: exactly 14 days is the same run.
  testRunGapDays: 14,
  // New (same plan): the thumbnail grid collapses above `collapseAbove` periods; the comparison turns into a list from
  // `compareListFrom` changes; the period filter is offered whenever there is a chart (spec 6.4, A2): `rangeFromDays` no longer decides it.
  history: { collapseAbove: 8, compareListFrom: 7, rangeFromDays: 30 },
  staleSyncHours: 24,
  videoLimitMax: 200,
  channelLimit: 75,
  // New (plan 2026-10-06-observatorio-fixar-video, ruling R118): pinned videos a channel may keep, on top of video_limit.
  // The pin action refuses at the cap; nothing is ever unpinned automatically.
  pinLimit: 10,
  // New in the production port (plan 2026-10-02-observatorio-competidores, Task 17); the mockup fixes the sync state in data.
  // Two missed 6 h sync slots: an ok sync older than this makes the channel 'atrasado'.
  syncLateHours: 12,
  // New in the production port (Task 32): the data sent to the forja is capped (most recent first) to keep one request
  // inside the coupled budget (20 min claim < 25 min cron < 30 min vigia).
  forja: { maxVideos: 400 },
  // New in the production port (Task 27; PEDIDOS-API.md:160): a median is shown only with n ≥ this (Temas, Lacunas);
  // below it, "pouco para concluir (n = N)".
  medianMinN: 5,
  // New (A5, E2; spec 4.3). Faixas da série dos concorrentes: diária até `dailyAgeDays` de idade (além dos N mais
  // recentes, dos fixados e dos promovidos); o resto é lido a cada `weeklyEveryDays` e nunca fica mais de
  // `weeklyMaxGapDays` sem ponto; as primeiras `earlyHours` de um vídeo descoberto até `earlyDiscoverHours` depois de publicado.
  // New (A5, E4): folga para existir a leitura do dia seguinte ao 30º (a faixa diária por idade vai até dailyAgeDays + dailyGraceDays).
  series: { dailyAgeDays: 30, dailyGraceDays: 2, weeklyEveryDays: 7, weeklyMaxGapDays: 8, earlyHours: 72, earlyDiscoverHours: 24 },
  // New (A5, E2; pergunta 6 ao dono, padrão do spec). Um vídeo semanal que ganha `minViews` E `minShare` do total numa semana,
  // ou que troca de título ou descrição, vai para a diária por `days` dias.
  promotion: { minViews: 1000, minShare: 0.05, days: 28 },
  // New (A5, E15; leitura horária dos vídeos novos). Valores do plano 2026-10-12-a5-e16-e15-parte-1 (Tarefa 4); quem lê cada chave é a leitura horária.
  hourly: { ageDays: 14, videosMax: 25, bufferDays: 60, emptyAnswerMin: 5,
    /** Decisão do dono (13/10, pergunta 28): menos de tantas horas lidas nas últimas 24 encerradas é problema (vermelho, sem e-mail). */
    minReadHours24: 20,
    /** Soma no mapa (E15 parte 2): menor total do dia, por contador, para o dia entrar na fatia por hora. */
    shareMin: { views: 200, likes: 20, comments: 10 } },
  // New (A5, E14; comentários de destaque dos vídeos de concorrentes). Os números moram em `comentarios/regras.ts`; aqui só a leitura única.
  comments: COMMENT_RULES,
  // New (A5, E4; medidas M1 a M12). Os números moram em `medidas/regras.ts`; aqui só a leitura única.
  measures: MEASURE_RULES,
  // New (A5, E10; export com conferência, pausa de coleta e sinal de limite). Quem lê cada chave: o módulo `arquivo/` e o sinal do banco.
  // Meses sem publicar a partir dos quais o canal vira sugestão de arquivar.
  archiveCutMonths: 12,
  // Limite do banco INTEIRO do site (MB) e os cortes em percentual dele; os dias de tendência e o dia de leitura (05:00 de São Paulo).
  dbSize: { limitMb: 500, yellowPct: 70, redPct: 85, redDaysToLimit: 90, trendMinDays: 14, trendWindowDays: 28, readingDayStartHourSP: 5, unmeasuredRedHours: 72 },
  // Pausa esquecida (dias) e espera mínima entre pausar e exportar (minutos; o banco confere o mesmo número no registro).
  pause: { forgottenDays: 7, minMinutesBeforeExport: 6 },
  // "Remover canal" (A5, F1): até quantos dias depois de adicionado um canal pode ser apagado SEM guardar. O banco tem o mesmo 30 (v_max_dias); um teste confere.
  removal: { semGuardarAteDias: 30 },
  // Miniaturas pendentes no Blob (alerta em dias, tentativas por dia) e quanto vale a sugestão de arquivar (dias).
  archive: { blobPendingAlertDays: 3, blobRetryMaxPerDay: 200, suggestionFreshDays: 7 },
  // Versões do vídeo próprio (A5, E18): limiar do antes e depois, janela e regra do retoque. O número mora em proprio-versoes/regras.ts.
  proprio: PROPRIO_RULES,
  // New (A5, E17 degrau 2; acesso direto pelo Claude Code). Os números moram em `acesso-ia/regras.ts`; aqui só a leitura única.
  acessoIa: ACESSO_IA_RULES,
  // New (A5, E17 degrau 1; botão "Perguntar a uma IA"). Os números moram em `contexto-ia/regras.ts`; aqui só a leitura única.
  contextoIa: CONTEXTO_IA_RULES,
  x3: X3_RULES,
}
export interface AgeBand { id: string; lo: number; hi: number; label: string }
export const AGE_BANDS: AgeBand[] = [
  { id: '0-7', lo: 0, hi: 7, label: '0–7 dias' }, { id: '8-30', lo: 8, hi: 30, label: '8–30 dias' }, { id: '31-90', lo: 31, hi: 90, label: '31–90 dias' },
  { id: '91-365', lo: 91, hi: 365, label: '91–365 dias' }, { id: '365+', lo: 366, hi: 1e9, label: 'mais de 365 dias' },
]
export const bandOf = (ageDays: number): AgeBand => AGE_BANDS.find(b => ageDays >= b.lo && ageDays <= b.hi) || AGE_BANDS[0]!
export const OUT_WINDOWS: AgeBand[] = [
  { id: '0-30', lo: 0, hi: 30, label: '0–30 d' }, { id: '31-90', lo: 31, hi: 90, label: '31–90 d' }, { id: '91-180', lo: 91, hi: 180, label: '91–180 d' },
  { id: '181-365', lo: 181, hi: 365, label: '181–365 d' }, { id: '365+', lo: 366, hi: 1e9, label: 'mais de 1 ano' },
]
export const winOf = (ageDays: number): AgeBand | undefined => OUT_WINDOWS.find(w => ageDays >= w.lo && ageDays <= w.hi)
export const DEFAULT_AGES = ['0-30', '31-90']
export const NICHES = {
  viagem: { id: 'viagem', label: 'Viagem', color: { dark: '#5BBF8A', light: '#11692F' } },
  ia: { id: 'ia', label: 'IA', color: { dark: '#6EA8FE', light: '#1D4ED8' } },
} as const
export type Tier = 'top' | 'high' | 'mid'
export const tierOf = (x: number | null): Tier | null =>
  x == null ? null : x >= RULES.tiers.top ? 'top' : x >= RULES.tiers.high ? 'high' : x >= RULES.tiers.mid ? 'mid' : null
