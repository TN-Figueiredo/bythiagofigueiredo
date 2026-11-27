# Home pública: canal por idioma no CMS e vídeo só público (H3 + H1) — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a home, o `/youtube` e o linktree mostram, por idioma, só o canal que o dono escolheu no CMS, e só vídeo com `privacy_status = 'public'` (falha fechada para `null`).

**Architecture:** coluna `youtube_channels.showcase` (índice único parcial por site e idioma, dois triggers e RPC `service_role` para escrever) e colunas de privacidade em `youtube_videos`, gravadas só pelo sync (`refreshPrivacy`, por UPDATE via RPC `jsonb_to_recordset`), com guarda contra lote vazio e alarme `youtube-privacy` no `cron_health`. Entrega em três commits: A (escritor), B (leitores + RLS anon), C (tela), cada um depois da migration em prod.

**Tech Stack:** Next.js 16 (`unstable_cache`), Supabase/Postgres 17 (migrations, RPC SECURITY DEFINER, triggers), Vitest, Sentry.

**Spec:** `docs/superpowers/specs/2026-11-26-home-canal-por-idioma-design.md` (r4.1, aprovada). Revisões: `/Users/figueiredo/Workspace/bythiagofigueiredo/.superpowers/sdd/home-publica/revisao-spec/`. Os números de linha da spec estão um pouco velhos (ex.: `refreshMetrics` está hoje em `apps/web/src/lib/youtube/sync.ts:288-327`); este plano usa os de hoje.

## Global Constraints

- Migration só com `npm run db:new <nome>`; nunca criar o arquivo à mão. `drop … if exists` antes de todo `create policy`/`create trigger`/`create constraint`; `create … if not exists` em coluna e índice.
- RPC: `security definer`, `set search_path = ''`, nomes qualificados com `public.`, `revoke all on function … from public, anon, authenticated; grant execute … to service_role;`.
- `npm run db:push:prod` é **passo do dono**. Código que lê coluna nova não vai para `staging` antes da migration em prod (Tarefa 10 e 16 dizem quando).
- Entre a 1ª migration e o Commit B, ninguém muda o idioma de canal no CMS (M-3).
- Nunca `'private'` gravado para id ausente da resposta: ausente → `null` com `privacy_checked_at = now()`.
- UPDATE de privacidade **não toca** `version` nem `updated_at` de `youtube_videos`.
- Os leitores públicos usam `.eq('privacy_status', 'public')`; sem flag de desligar (spec 7, item 17).
- Erro de leitor: `throw` dentro do `unstable_cache`, wrapper com `Sentry.captureMessage('home: <leitor> falhou', { extra: { code } })` e vazio não cacheado.
- Fixtures temporais relativas ao "agora" (nunca ano fixo). Testes com banco: `describe.skipIf(skipIfNoLocalDb())` (`apps/web/test/helpers/db-skip.ts`).
- TypeScript strict, sem `any`, Zod na action. Commits `tipo: descrição`, terminando em `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Canal com mais de 1000 vídeos** (teto do PostgREST) no `refreshPrivacy` e no alarme: leitura paginada com `.range`; teste na Tarefa 5 (1001 linhas → 2 páginas lidas, 21 lotes).
2. **Handle com e sem `@`** ao montar URL de perfil no linktree e no JSON-LD (spec 9, "não verificado"): teste na Tarefa 14 e 15 (`'@x'` e `'x'` → `https://youtube.com/@x`).
3. **Vídeo fixado (`pinned_until` futuro) e não listado ou `null`**: some da escolha da semana, inclusive do ramo `pinned`; teste na Tarefa 12.
4. **Id duplicado na resposta da API ou no `p_rows`**: uma linha só por id; teste na Tarefa 4 (dedupe) e na Tarefa 2 (RPC com duplicata).
5. **Troca de vitrine concorrente com o sync ou com outra troca**: o `for update` serializa; teste na Tarefa 2 (duas chamadas concorrentes → exatamente 1 marcado).

## Ordem de entrega e revisão

| Passo | Tarefas | Revisão | Vai para staging quando |
|---|---|---|---|
| 0 | T0 | sozinha (cron) | já (independe da migration) |
| Migration 1 | T1, T2 | sozinhas (migration/RLS) | `db:push:prod` pelo dono (T10) |
| Commit A | Lote A: T3, T4, T8 · sozinhas: T5, T6, T7, T9 | Yannis + Phil em todas | depois da migration 1 em prod; C-2 depois do deploy |
| Commit B | Lote B1: T11, T12, T13 · Lote B2: T14, T15 · sozinha: T16 (migration 2, RLS) | Yannis; Phil em T16 | só depois de a C-2 passar; T16 aplicada depois do deploy do B |
| Commit C | T17 (autorização, sozinha), T18 (tela, portão Logan/Naksu ≥ 90) | Yannis; Logan e Naksu na T18 | depois do mockup aprovado |

Phil em todo lote que toca schema, cron, consulta nova ou gravação de dado: T0, T1, T2, T5, T6, T7, T9, T12, T13, T14, T16.

---

### Task 0: `refreshMetrics` por UPDATE (defeito latente P-1) — **sozinha (cron)**

**Files:**
- Modify: `apps/web/src/lib/youtube/sync.ts:288-327` (`refreshMetrics`)
- Test: `apps/web/test/lib/youtube/sync-refresh-metrics.test.ts` (unit, cliente mockado) e `apps/web/test/integration/sync-refresh-metrics.test.ts` (HAS_LOCAL_DB)

**Interfaces:**
- Produces: `refreshMetrics` continua privada, mesma assinatura; escreve com `supabase.from('youtube_videos').update({ view_count, like_count, comment_count }).eq('site_id', channel.site_id).eq('youtube_video_id', id)` um por vídeo (≤ 50 por lote; o volume de 30 dias é pequeno).

- [ ] **Step 1: testes que falham.** Unit `refreshMetrics não chama upsert`: com mock que devolve 2 vídeos recentes e `fetchVideoDetails` mockado, espera 2 chamadas a `update` com `{ view_count, like_count, comment_count }` e 0 a `upsert`; `update` com erro → `syncChannel` lança `Failed to update video metrics`. Integração `refreshMetrics numa linha existente não lança e title não muda`: semeia canal + vídeo com `published_at = now() - 2 dias`, `title='T'`; mocka `fetch` da API; roda `syncChannel(…, 'metrics')`; `title` segue `'T'`, `view_count` atualizado.
- [ ] **Step 2:** `cd apps/web && npx vitest run test/lib/youtube/sync-refresh-metrics.test.ts` → FAIL (upsert chamado).
- [ ] **Step 3:** trocar o upsert por UPDATE como no Interfaces; `result.videosUpdated` soma só os updates sem erro.
- [ ] **Step 4:** unit PASS; `npm run db:start && HAS_LOCAL_DB=1 npx vitest run test/integration/sync-refresh-metrics.test.ts` → PASS; `cd apps/web && npx tsc --noEmit` limpo.
- [ ] **Step 5:** commit `fix: refreshMetrics grava métricas por UPDATE, sem upsert que quebra no NOT NULL`.

### Task 1: Migration 1, parte de schema — **sozinha (migration/RLS)**

**Files:**
- Create (pelo script): `npm run db:new home_vitrine_por_idioma_e_privacidade` → `supabase/migrations/<ts>_home_vitrine_por_idioma_e_privacidade.sql`
- Test: `apps/web/test/integration/home-vitrine-schema.test.ts`

**Interfaces:**
- Produces (banco): `youtube_channels.showcase boolean not null default false`, `youtube_channels.privacy_anomaly_since timestamptz null`, índice `youtube_channels_showcase_per_locale (site_id, locale) where showcase`; triggers `a_youtube_channels_locale_zera_showcase` (`before update of locale`) e `b_youtube_channels_showcase_guard` (`before insert or update of showcase`), funções `security invoker`; `youtube_videos.privacy_status text`, `privacy_checked_at timestamptz`, `embeddable boolean`, `upload_status text`, `live_broadcast_content text`, constraint `youtube_videos_privacy_status_check`; índice `youtube_videos_public_by_channel (channel_id, published_at desc) where privacy_status = 'public' and not is_hidden`.

Conteúdo: exatamente a spec seção 2 (triggers, corpos e `current_user not in ('postgres','service_role')`), 4.2 (colunas e check) e 4.9 (os dois backfills, texto SQL da spec, vitrine **antes** do `create unique index`). M-4 (privacidade no trigger editorial) fica fora: ver Perguntas abertas, 9.

- [ ] **Step 1: testes que falham** (todos `describe.skipIf(skipIfNoLocalDb())`, fixtures relativas a `now()`):
  - `índice recusa dois showcase no mesmo site e idioma` (update direto como `postgres` → 23505).
  - `editor autenticado não liga showcase por UPDATE nem por INSERT` (cliente com JWT de editor → erro do trigger); `editor muda locale de canal vitrine → sucesso e showcase=false`; `update niche com o mesmo locale mantém showcase=true`.
  - `backfill escolhe o mais antigo por site e idioma, inclusive dois canais no mesmo milissegundo` (desempate por `id`).
  - `backfill de privacidade: public em D-3 e private em D-1 → não é promovido`; `sync gravou unlisted depois → reaplicar não sobrescreve`.
  - `check recusa privacy_status='x'`.
- [ ] **Step 2:** `npm run db:reset && HAS_LOCAL_DB=1 npx vitest run test/integration/home-vitrine-schema.test.ts` → FAIL (coluna não existe).
- [ ] **Step 3:** escrever a parte de schema no arquivo gerado.
- [ ] **Step 4:** `npm run db:reset`; teste PASS; idempotência: `psql "<url do npm run db:status>" -f supabase/migrations/<ts>_home_vitrine_por_idioma_e_privacidade.sql` duas vezes e as contagens `select count(*) filter (where showcase), count(*) filter (where privacy_status is not null) …` não mudam.
- [ ] **Step 5:** commit `feat(db): vitrine por idioma e privacidade em youtube_videos (schema)` — **não** rodar `db:push:prod`.

### Task 2: Migration 1, parte das RPCs + tipos — **sozinha (migration/autorização)**

**Files:**
- Modify: o mesmo arquivo da Tarefa 1 (ainda não aplicado em prod)
- Modify: `apps/web/src/types/database.types.ts` (regenerado do banco local)
- Test: `apps/web/test/integration/home-vitrine-rpcs.test.ts`

**Interfaces:**
- Produces: `public.youtube_showcase_set(p_site_id uuid, p_locale text, p_channel_id uuid, p_actor uuid) returns void` — corpo da spec seção 2 (`p_locale in ('pt','en')`, `perform … for update`, apaga a flag, liga com `returning`, `raise exception using errcode = 'P0001', message = 'showcase_channel_mismatch'` se 0 linhas, `p_channel_id null` deixa sem vitrine, insere em `audit_log` antes/depois com `p_actor`).
- Produces: `public.youtube_videos_privacy_apply(p_site_id uuid, p_rows jsonb) returns integer` (linhas atualizadas) — SQL da spec 4.3 (`jsonb_to_recordset` com tipos explícitos; `distinct on (youtube_video_id)` dentro da função como segunda defesa contra duplicata).
- Ambas: `revoke all … from public, anon, authenticated; grant execute … to service_role`.

- [ ] **Step 1: testes que falham:** `anon e authenticated levam 42501 nas duas RPCs`; `troca sem violar o índice`; `recusa canal de outro site e de outro idioma (P0001)`; `p_channel_id null deixa o idioma sem vitrine`; `duas chamadas concorrentes (Promise.all, dois clientes service) → exatamente 1 marcado`; `duas seguidas → a última vence`; `audit_log ganha 1 linha por troca`; `privacy_apply: 3 vídeos com embeddable/upload_status/live_broadcast_content diferentes → cada um com o seu`; `todos os campos null → sem erro de tipo`; `lote sem embeddable em nenhum item → sem erro`; `id duplicado → uma linha, retorno 1`; `p_site_id de outro site → 0 linhas`; `não muda version nem updated_at`.
- [ ] **Step 2:** `npm run db:reset && HAS_LOCAL_DB=1 npx vitest run test/integration/home-vitrine-rpcs.test.ts` → FAIL.
- [ ] **Step 3:** acrescentar as duas funções ao arquivo; `npm run db:reset`; regenerar `database.types.ts` com o script de tipos do repo (`grep -n '"db:' package.json`).
- [ ] **Step 4:** PASS; idempotência de novo com `psql -f` (Tarefa 1, Step 4); `cd apps/web && npx tsc --noEmit` limpo.
- [ ] **Step 5:** commit `feat(db): RPCs youtube_showcase_set e youtube_videos_privacy_apply (service_role)`.

### Task 3: parse de `status` em `fetchVideoDetails` — **Lote A**

**Files:**
- Modify: `apps/web/src/lib/youtube/api-client.ts:95-152`
- Test: `apps/web/test/lib/youtube/api-client-status.test.ts`

**Interfaces:**
- Produces: `ParsedVideo` ganha `privacyStatus: 'public' | 'unlisted' | 'private' | null`, `embeddable: boolean | null`, `uploadStatus: string | null`, `liveBroadcastContent: string | null`. `part` vira `'snippet,contentDetails,statistics,status'`.
- Produces: `fetchVideoBatch(ids: string[], apiKey: string): Promise<ParsedVideo[]>` exportada (um lote ≤ 50, uma chamada); `fetchVideoDetails` passa a usá-la por lote. Lança como hoje (`YouTubeQuotaError`, 5xx).

- [ ] **Step 1:** testes: `pede part com status`; `lê status.privacyStatus, embeddable, uploadStatus e snippet.liveBroadcastContent`; `status ausente → os 4 null`; `privacyStatus fora do conjunto → null`; `fetchVideoBatch com 51 ids lança` (contrato ≤ 50).
- [ ] **Step 2:** `cd apps/web && npx vitest run test/lib/youtube/api-client-status.test.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS; `npx tsc --noEmit` (os consumidores de `ParsedVideo` continuam compilando).
- [ ] **Step 5:** commit `feat: fetchVideoDetails lê status do vídeo (privacidade, embeddable, upload, live)`.

### Task 4: plano de gravação de privacidade, puro — **Lote A**

**Files:**
- Create: `apps/web/src/lib/youtube/privacy-plan.ts`
- Test: `apps/web/test/lib/youtube/privacy-plan.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface PrivacyRow { youtube_video_id: string; privacy_status: 'public' | 'unlisted' | 'private' | null; embeddable: boolean | null; upload_status: string | null; live_broadcast_content: string | null }
  export interface KnownVideo { youtube_video_id: string; privacy_status: string | null; privacy_checked_at: string | null }
  export interface PrivacyPlanInput { known: KnownVideo[]; batches: Array<{ ids: string[]; items: ParsedVideo[] }>; anomalySince: string | null }
  export interface PrivacyPlan { rows: PrivacyRow[]; anomalias: string[]; anomalySince: 'set' | 'clear' | 'keep' }
  export function planPrivacyWrite(input: PrivacyPlanInput): PrivacyPlan
  ```
- Regras (spec 4.3): presente → linha com os valores; ausente → os 4 campos `null`; lote com ≥ 5 ids e 0 itens → seus ausentes ficam retidos e `anomalias` ganha `lote vazio (N ids)`; "confirmado nulo" = `privacy_status null` e `privacy_checked_at` não nulo; `n` = ids não confirmados nulos; `novosAusentes` = ausentes não confirmados nulos (fora de lote vazio); anomalia de percentual só com `n >= 10` e `novosAusentes / n > 0.5`. Com anomalia e `anomalySince null` → retém os novos ausentes, grava presentes e ausentes já confirmados, `anomalySince: 'set'`, anomalia `"N de M vídeos sumiram da API; espero 1 rodada para confirmar"`. Com anomalia e `anomalySince` não nulo → grava todos os nulos, `'clear'`, anomalia `"confirmado: N vídeos saíram do ar"`. Sem anomalia → grava tudo (exceto retidos de lote vazio), `'clear'` se `anomalySince` não nulo, senão `'keep'`. `rows` sem id duplicado (o último item da API vence).

- [ ] **Step 1:** testes (nomes = asserções): `lote de 10 ids com resposta vazia → nenhum null em rows e 1 anomalia`; `1 ausente de 10 → aquele vira null`; `20 ids, 12 ausentes, anomalySince null → retém os 12, anomalySince set`; `mesma entrada com anomalySince preenchido → grava os 12 null, clear, anomalia de confirmação`; `4 ids, 3 ausentes → os 3 null, sem anomalia`; `20 ids, 12 já confirmados nulos, 0 novos ausentes → sem anomalia e os 12 reescritos (privacy_checked_at avança)`; `rodada limpa com anomalySince → clear`; `id repetido na resposta → uma linha`.
- [ ] **Step 2:** `cd apps/web && npx vitest run test/lib/youtube/privacy-plan.test.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** commit `feat: plano puro de gravação de privacidade com guarda de lote vazio e anomalia`.

### Task 5: `refreshPrivacy` e ligação em `metrics`/`catchall` — **sozinha (cron)**

**Files:**
- Create: `apps/web/src/lib/youtube/privacy-sync.ts`
- Modify: `apps/web/src/lib/youtube/sync.ts:10-29` (`SyncResult`, início de `syncChannel`); `apps/web/src/lib/youtube/types.ts` (`YouTubeChannelRow` ganha `showcase: boolean`, `privacy_anomaly_since: string | null`)
- Test: `apps/web/test/lib/youtube/privacy-sync.test.ts`; integração `apps/web/test/integration/privacy-sync.test.ts`

**Interfaces:**
- Consumes: `fetchVideoBatch` (T3), `planPrivacyWrite` (T4), RPC `youtube_videos_privacy_apply` (T2).
- Produces: `export async function refreshPrivacy(supabase: SupabaseClient, channel: YouTubeChannelRow, apiKey: string): Promise<{ quotaUsed: number; written: number; anomalias: string[] }>`. Lê `youtube_video_id, privacy_status, privacy_checked_at` do canal paginado com `.range` de 1000; busca **todos** os lotes antes de gravar (qualquer erro da API lança e nada é gravado); chama `planPrivacyWrite`; grava `rows` em blocos de 50 pela RPC; aplica `anomalySince` com `update youtube_channels set privacy_anomaly_since = now()|null where id = …`.
- Produces: `SyncResult.privacyAnomalias?: string[]`. Em `syncChannel`, para `mode === 'metrics'` e `mode === 'catchall'`, antes do resto: `try { const p = await refreshPrivacy(...) ; soma quota; result.privacyAnomalias = p.anomalias } catch (e) { if (e instanceof YouTubeQuotaError) throw e; avisos.push('privacidade não verificada: …'); Sentry.captureException(e, { tags: { component: 'sync-youtube', stage: 'privacy' } }) }`. Depois segue `refreshMetrics` (metrics) ou o fluxo atual (catchall), como hoje.

- [ ] **Step 1:** testes unit (cliente e API mockados): `falha da API no 2º lote → nenhuma chamada à RPC`; `metrics chama refreshPrivacy antes de refreshMetrics`; `erro não-cota em refreshPrivacy não impede refreshMetrics e vira aviso`; `YouTubeQuotaError em refreshPrivacy propaga`; `schedule não chama refreshPrivacy`; `1001 vídeos → 2 páginas lidas e 21 lotes`; `anomalySince set → update de privacy_anomaly_since`. Integração: `refreshPrivacy numa linha existente não lança, title e version não mudam, privacy_checked_at preenchido`.
- [ ] **Step 2:** `cd apps/web && npx vitest run test/lib/youtube/privacy-sync.test.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** unit PASS; `HAS_LOCAL_DB=1 npx vitest run test/integration/privacy-sync.test.ts` PASS; `npx vitest run test/api/cron/sync-youtube.test.ts` continua verde; `npx tsc --noEmit`.
- [ ] **Step 5:** commit `feat: refreshPrivacy grava privacidade por UPDATE no metrics e no catchall`.

### Task 6: vídeo novo com privacidade e releitura de não públicos — **sozinha (cron)**

**Files:**
- Modify: `apps/web/src/lib/youtube/sync.ts:73-132` (query de `existing`, `rows` do insert)
- Test: `apps/web/test/lib/youtube/sync-reread.test.ts`

**Interfaces:**
- Consumes: `fetchVideoBatch`, `planPrivacyWrite` (com `anomalySince: null` e sem percentual relevante: ≤ 50 ids), RPC de T2.
- Produces: o insert de vídeo novo grava `privacy_status`, `privacy_checked_at: now`, `embeddable`, `upload_status`, `live_broadcast_content`. A query de `existing` lê `youtube_video_id, privacy_status`; em `mode !== 'catchall'` (no catchall o `refreshPrivacy` da T5 já cobriu), os ids existentes com `privacy_status !== 'public'` são relidos com 1 `fetchVideoBatch` e gravados pela RPC (só campos de privacidade). Id novo ausente da resposta não vira linha (já é assim).

- [ ] **Step 1:** testes: `linha unlisted + API public → RPC com public`; `linha public não entra no lote`; `vídeo novo grava os 5 campos no insert`; `catchall não faz a releitura`; `id novo ausente da resposta não vira linha`.
- [ ] **Step 2:** `cd apps/web && npx vitest run test/lib/youtube/sync-reread.test.ts` → FAIL.
- [ ] **Step 3:** implementar (mantém o retorno antecipado quando `newIds` é vazio, mas a releitura roda antes dele).
- [ ] **Step 4:** PASS; suíte de `test/api/cron/sync-youtube.test.ts` verde; `npx tsc --noEmit`.
- [ ] **Step 5:** commit `feat: sync grava privacidade de vídeo novo e relê os não públicos`.

### Task 7: canal vitrine ignora a janela de postagem no `schedule` — **sozinha (cron)**

**Files:**
- Modify: `apps/web/src/app/api/cron/sync-youtube/route.ts:306`
- Test: `apps/web/test/api/cron/sync-youtube.test.ts` (acrescentar)

**Interfaces:**
- Produces: condição `mode === 'schedule' && !channel.showcase && !isInPostingWindow(channel.sync_schedules)`.

- [ ] **Step 1:** testes `schedule: showcase=true com sync_schedules=[] chama syncChannel`; `não vitrine com [] continua skipped`.
- [ ] **Step 2:** `cd apps/web && npx vitest run test/api/cron/sync-youtube.test.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** commit `feat: canal vitrine sincroniza em todo schedule, fora da janela de postagem`.

### Task 8: alarme `youtube-privacy` — **Lote A**

**Files:**
- Create: `apps/web/src/lib/youtube/privacy-alarm.ts`
- Test: `apps/web/test/lib/youtube/privacy-alarm.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface AlarmChannel { id: string; handle: string; sync_enabled: boolean; privacy_anomaly_since: string | null }
  export interface AlarmVideo { channel_id: string; is_hidden: boolean; privacy_status: string | null; privacy_checked_at: string | null; created_at: string }
  export function privacyAlarmReasons(channels: AlarmChannel[], videos: AlarmVideo[], nowMs: number): string[]
  export async function evaluatePrivacyAlarm(supabase: SupabaseClient, anomalias: string[], nowMs?: number): Promise<{ ok: boolean; motivos: string[] }>
  ```
- Condições (i)–(v) da spec 4.7, por canal `showcase = true` de todos os sites. `evaluatePrivacyAlarm` lê os canais vitrine e os vídeos deles (paginado), erro de consulta **lança**; `ok` só com `anomalias.length === 0` e nenhum motivo → `recordCronSuccess('youtube-privacy', 'critical')`; senão `recordCronFailure('youtube-privacy', motivos.join('; '), 'critical')`.

- [ ] **Step 1:** testes de `privacyAlarmReasons`: `vitrine com vídeos e privacidade toda null → motivo (i)`; `com 1 public → []`; `só unlisted → []`; `sem vídeo → []`; `vídeo null com created_at > 24 h → (ii)`; `min(privacy_checked_at) > 36 h → (iii)`; `sync_enabled=false → (iv)`; `privacy_anomaly_since não nulo → (v)`; `is_hidden=true não conta para (i)`. De `evaluatePrivacyAlarm`: `anomalias não vazio → recordCronFailure mesmo sem motivo`; `tudo limpo → recordCronSuccess`; `erro de consulta → lança`.
- [ ] **Step 2:** `cd apps/web && npx vitest run test/lib/youtube/privacy-alarm.test.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** commit `feat: alarme youtube-privacy no cron_health`.

### Task 9: alarme no `finally` do `metrics` e no `catchall` — **sozinha (cron)**

**Files:**
- Modify: `apps/web/src/app/api/cron/sync-youtube/route.ts:300-403`
- Test: `apps/web/test/api/cron/sync-youtube.test.ts` (acrescentar)

**Interfaces:**
- Consumes: `evaluatePrivacyAlarm` (T8), `SyncResult.privacyAnomalias` (T5).
- Produces: `const anomalias: string[] = []` antes do laço; cada `result.privacyAnomalias` entra nela; **a rodada `metrics` que confirma a anomalia também entra** (vem da T4). O laço e o fecho atual ficam num `try { … } finally { if ((mode === 'metrics' || mode === 'catchall') && !channelId) { try { await evaluatePrivacyAlarm(supabase, anomalias) } catch (e) { Sentry.captureException(e, { tags: { component: 'sync-youtube', stage: 'privacy-alarm' } }) } } }`, sem `return` nem `throw` no `finally`.

- [ ] **Step 1:** testes: `YouTubeQuotaError com min(privacy_checked_at) > 36 h → recordCronFailure('youtube-privacy') e resposta de cota`; `evaluatePrivacyAlarm lança + YouTubeQuotaError → resposta continua quotaExceeded e Sentry recebe a exceção`; `com channelId não chama recordCronSuccess('youtube-privacy')`; `catchall com anomalias=[] e privacy_anomaly_since não nulo → falha permanece`; `lote vazio → falha permanece depois do passo final`; `schedule não avalia o alarme`.
- [ ] **Step 2:** `cd apps/web && npx vitest run test/api/cron/sync-youtube.test.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS; suíte inteira (`npx vitest run > <scratchpad>/suite.txt 2>&1; grep -E 'FAIL|failed' <scratchpad>/suite.txt`) sem falha nova; `npx tsc --noEmit`.
- [ ] **Step 5:** commit `feat: sync-youtube avalia o alarme de privacidade fora do caminho que falha`.

### Task 10: passos do dono para a migration 1 e o Commit A, e o `.sh` da C-2

**Files:**
- Create: `scripts/home-publica/c2-conferencia.sh` (lê `CRON_SECRET` de `apps/web/.env.local`, `curl -H "Authorization: Bearer …" "https://bythiagofigueiredo.com/api/cron/sync-youtube?mode=metrics"`, imprime a hora do disparo e a frase "rode a consulta C-2 no SQL Editor até HH:MM (30 min)", e a consulta C-2 da spec seção 11, texto exato)

- [ ] **Step 1:** escrever o `.sh` (`set -euo pipefail`; não imprime o segredo).
- [ ] **Step 2:** `bash -n scripts/home-publica/c2-conferencia.sh` → sem erro.
- [ ] **Step 3:** commit `chore: script da conferência C-2 (home vitrine e privacidade)`.
- [ ] **Step 4 (dono):** no terminal do repo principal: `npm run db:push:prod` (digita YES). Esperado: a migration `<ts>_home_vitrine_por_idioma_e_privacidade` aplicada.
- [ ] **Step 5 (agente):** depois da confirmação do dono, merge de T0 e do Commit A (T3–T9) em `staging`, push, CI verde, promoção para `main`.
- [ ] **Step 6 (dono):** `bash scripts/home-publica/c2-conferencia.sh` e, até 30 min depois, a consulta C-2. Esperado: `nunca_vistos = 0`, `antigos_1h = 0`, `mais_velho ≥` hora impressa; PT `total = 36`, `publicos = 35`; EN `total = 0` está certo; `KPn2fK55x-8 = unlisted` com data de hoje. O Commit B só começa a ir para staging depois disto.

### Task 11: `showcase.ts` lê a flag e frase do CMS — **Lote B1**

**Files:**
- Modify: `apps/web/src/lib/youtube/showcase.ts` (inteiro, 49 linhas); `apps/web/src/lib/youtube/channel-registry.ts:284-309` (`LanguageChannel`, `languageChangeEffect`, `LANGUAGE_CHANGE_LEAD`)
- Test: o teste existente de `showcase` e de `channel-registry` (localizar com `grep -rln "showcaseChannels\|languageChangeEffect" apps/web/test`)

**Interfaces:**
- Produces: `ChannelOrderRow` ganha `showcase: boolean`; `showcaseChannels(rows)` devolve só `showcase === true`, uma por locale (se duas, a primeira por `byRegistration`), ordenadas por locale; `showcaseChannelId` igual. `byRegistration` fica e não muda. `LanguageChannel` ganha `showcase: boolean`; no `after`, o canal movido vira `{ locale: next, showcase: false }`. `LANGUAGE_CHANGE_LEAD = 'The public site shows the channel chosen for each language.'`.

- [ ] **Step 1:** testes: `showcaseChannels devolve só showcase=true, uma por idioma, en antes de pt`; `idioma sem marcado não aparece (não volta ao mais antigo)`; `languageChangeEffect: vitrine PT movida para EN → ["PT will show no channel."] e EN inalterado`; `canal não vitrine movido → ['The public site does not change.']`. Atualizar os testes antigos que esperavam "o mais antigo".
- [ ] **Step 2:** rodar os dois arquivos de teste → FAIL.
- [ ] **Step 3:** implementar; corrigir os chamadores que montam `ChannelOrderRow`/`LanguageChannel` (`npx tsc --noEmit` lista).
- [ ] **Step 4:** PASS; `npx tsc --noEmit`.
- [ ] **Step 5:** commit `feat: vitrine pública lê a escolha do CMS (showcase), sem regra do mais antigo`.

### Task 12: leitores da home com filtro e guarda de erro — **Lote B1**

**Files:**
- Create: `apps/web/lib/home/reader-guard.ts`
- Modify: `apps/web/lib/home/queries.ts:368-547` (`getChannelOrderRows`, `getHomeChannels`, `getHomeVideos`, `getWeeklyPick`, `getVideoCount`)
- Test: `apps/web/test/lib/home/queries.test.ts` (acrescentar; usar o mock de `next/cache` já existente no arquivo)

**Interfaces:**
- Produces: `export async function guardReader<T>(leitor: string, run: () => Promise<T>, empty: T): Promise<T>` (try/await/catch → `Sentry.captureMessage(\`home: ${leitor} falhou\`, { extra: { code } })` e `empty`). Cada leitor vira `xxxCore = unstable_cache(…)` com `if (error) throw new Error(…)` e o export com o mesmo nome de hoje chama `guardReader`. `getChannelOrderRows` seleciona `id, locale, created_at, showcase`; `getHomeChannels` seleciona `showcase` também. `getHomeVideos`, as duas queries de `getWeeklyPick` e `getVideoCount` ganham `.eq('privacy_status', 'public')`. Assinaturas públicas não mudam (`PinboardHome.tsx` e `(public)/layout.tsx` sem mudança).

- [ ] **Step 1:** testes: `getHomeVideos filtra privacy_status=public`; `getWeeklyPick: ramo pinned e fallback filtram public (vídeo fixado unlisted não volta)`; `getVideoCount filtra public`; `vitrine PT sem vídeos → [], null, 0`; `erro do cliente em duas chamadas seguidas → 2 consultas e 2 captureMessage`; `getHomeChannels só devolve canais showcase`.
- [ ] **Step 2:** `cd apps/web && npx vitest run test/lib/home/queries.test.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS; `npx vitest run test/unit/home/queries.test.ts` verde; `npx tsc --noEmit`.
- [ ] **Step 5:** commit `feat: home mostra só vídeo público do canal vitrine; erro de leitura vai ao Sentry sem cache`.

### Task 13: página `/youtube` com filtro na query — **Lote B1**

**Files:**
- Modify: `apps/web/src/lib/youtube/queries.ts:10-131` (`getYouTubePageData`)
- Test: o teste existente de `getYouTubePageData` (`grep -rln getYouTubePageData apps/web/test`), ou criar `apps/web/test/lib/youtube/page-data.test.ts`

**Interfaces:**
- Produces: lê os canais primeiro (`showcaseChannels`, mantém `byRegistration` para a ordem dos cards); vídeos com `.in('channel_id', shownIds)` e `.eq('privacy_status', 'public')`; comentários curados com `.eq('youtube_videos.privacy_status', 'public')` e `.in('youtube_videos.channel_id', shownIds)`. Sem vitrine → vídeos e comentários vazios sem consulta. Erro de consulta: `throw` dentro do cache e wrapper exportado com `guardReader('youtube-page', …, <vazio>)` (T12).

- [ ] **Step 1:** testes: `vídeos consultados com in(channel_id) e eq(privacy_status, public)`; `comentário de vídeo unlisted não volta`; `trocar a vitrine PT de A para B → nenhum vídeo de A, inclusive fixado`; `erro → captureMessage e vazio`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS; `npx tsc --noEmit`.
- [ ] **Step 5:** commit `feat: /youtube filtra canal vitrine e vídeo público na consulta`.

### Task 14: linktree por idioma e só vitrine — **Lote B2**

**Files:**
- Modify: `apps/web/src/app/go/linktree/_lib/queries.ts:91-190` (`getLatestVideo` → `getLatestVideos`, `getSocialProfiles`, `getYouTubeChannels`); `apps/web/src/app/go/linktree/page.tsx:22,34`; o cliente com `LatestSection` (`grep -rn LatestSection apps/web/src/app/go/linktree`)
- Test: `apps/web/test/lib/linktree/` (acrescentar) e teste de componente com `// @vitest-environment jsdom`

**Interfaces:**
- Produces: `export async function getLatestVideos(siteId: string): Promise<Record<'pt' | 'en', LatestVideo | null>>` — lê os canais `showcase` do site, uma consulta por canal (`Promise.all`, ≤ 2) com `channel_id`, `is_hidden=false`, `privacy_status='public'`. `getLatestVideo` some. `getSocialProfiles` e `getYouTubeChannels` filtram `.eq('showcase', true)`. Handle normalizado com `handle.replace(/^@/, '')` antes de montar `https://youtube.com/@${h}`. `LatestSection` recebe o `Record` e escolhe pelo `locale` do estado.

- [ ] **Step 1:** testes: `getLatestVideos devolve pt e en de cada canal vitrine, só public`; `idioma sem vitrine → null`; `perfis só dos canais showcase`; `handle '@x' e 'x' → https://youtube.com/@x`; componente: `alternar o idioma troca o vídeo`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS; `npx tsc --noEmit`.
- [ ] **Step 5:** commit `feat: linktree mostra o vídeo e o perfil do canal vitrine de cada idioma`.

### Task 15: JSON-LD e `components/hub` — **Lote B2**

**Files:**
- Modify: `apps/web/lib/seo/identity-profiles.ts` (37 linhas) e seus chamadores (`(public)/newsletters/[slug]/page.tsx:114`, `lib/seo/config.ts:3`)
- Delete ou Modify: `apps/web/src/components/hub/*`
- Test: o teste de `identity-profiles` (`grep -rln identity-profiles apps/web/test`) ou `apps/web/test/lib/seo/identity-profiles.test.ts`

**Interfaces:**
- Produces (padrão da pergunta 1, "ler do banco"): `export async function getIdentityProfiles(siteId: string): Promise<string[]>` com os handles `showcase` (normalizados como na T14) + os perfis não-YouTube que já estão no arquivo; cache com tag `youtube`. Se `lib/seo/config.ts` precisa de valor síncrono, a constante fica só com os não-YouTube e o YouTube entra onde o JSON-LD é montado (a T15 decide pelo chamador real e registra no commit).
- `components/hub`: `grep -rn "components/hub" apps/web/src apps/web/lib packages` vazio → apagar o diretório; senão, os handles passam a vir do banco pela mesma função.

- [ ] **Step 1:** testes: `JSON-LD lista os handles dos canais showcase`; `trocar a vitrine PT troca o handle`; `'@x' e 'x' iguais`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar; conferir o `grep` do hub e agir.
- [ ] **Step 4:** PASS; `npx tsc --noEmit`; `npm run build:web` (mudança em SEO e remoção de diretório: rodar o build uma vez).
- [ ] **Step 5:** commit `feat: JSON-LD lê os canais vitrine do banco; remove hub sem uso`.

### Task 16: migration 2, RLS anon só público — **sozinha (migration/RLS)**

**Files:**
- Create (pelo script): `npm run db:new home_rls_anon_video_publico`
- Test: `apps/web/test/integration/home-rls-anon.test.ts`

**Interfaces:**
- Produces: `drop policy if exists youtube_videos_public_read on public.youtube_videos; create policy youtube_videos_public_read … for select to anon, authenticated using (public.site_visible(site_id) and is_hidden = false and privacy_status = 'public')` (conferir no `schema.sql` o `to`/`for` da policy atual e manter); `youtube_curated_comments_public_read` recriada com a condição atual `and exists (select 1 from public.youtube_videos v where v.id = video_id and v.privacy_status = 'public' and not v.is_hidden)`. `staff_read_all` não muda.

- [ ] **Step 1:** testes: `anon: vídeo unlisted → 0 linhas`; `anon: vídeo public visível`; `anon: comentário de vídeo null → 0`; `editor autenticado (staff_read_all) continua vendo o unlisted`.
- [ ] **Step 2:** `npm run db:reset` antes de criar o arquivo, teste → FAIL.
- [ ] **Step 3:** escrever; `npm run db:reset`.
- [ ] **Step 4:** PASS; `psql -f` duas vezes sem erro.
- [ ] **Step 5:** commit `feat(db): RLS anon só vê vídeo público e comentário de vídeo público`.
- [ ] **Step 6 (agente):** Commit B (T11–T15) em `staging` só depois da C-2 (T10, Step 6); CI verde; promoção para `main`; avisar o dono da mudança do linktree (pergunta 7) **antes** do push.
- [ ] **Step 7 (dono):** depois do deploy do B, `npm run db:push:prod` (YES). Esperado: `home_rls_anon_video_publico` aplicada. Conferência C-5: o comando da spec seção 11 devolve `[]`. Esperado também: o Elton 0001 sumiu da home PT (destaque, grade e contagem).

### Task 17: action `setYouTubeShowcase` — **sozinha (autorização)**

**Files:**
- Modify: `apps/web/src/app/cms/(authed)/youtube/_actions/channels.ts` (nova action perto de `updateYouTubeChannelIdentity`, `:220-245`)
- Test: o teste das actions de canal (`grep -rln updateYouTubeChannelIdentity apps/web/test`)

**Interfaces:**
- Consumes: RPC `youtube_showcase_set` (T2), `revalidateChannels()` (`channels.ts:51`), o disparo em segundo plano que `addYouTubeChannel` já faz (`channels.ts` perto de `:197-211`).
- Produces: `export async function setYouTubeShowcase(input: { locale: 'pt' | 'en'; channelId: string | null }): Promise<SimpleResult>` — `denyUnlessSiteAdmin(siteId, 'trocar o canal do site público')` no topo, Zod (`isChannelLocale`, uuid ou null), `p_site_id` do `getSiteContext()`, `p_actor` do usuário da sessão, RPC com o service client, `revalidateChannels()`, e se `channelId` não nulo dispara só `sync-youtube?mode=metrics&channelId=<id>`. Erros: 23505 → `'Outra troca aconteceu agora; recarregue a página.'`; P0001 → `'Esse canal não é deste site ou deste idioma.'`.

- [ ] **Step 1:** testes: `sem admin → negado e RPC não chamada`; `channelId inválido → erro de validação`; `sucesso chama a RPC com site do contexto e dispara metrics do canal`; `channelId null não dispara`; `23505 e P0001 viram as frases`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS; `npx tsc --noEmit`.
- [ ] **Step 5:** commit `feat(cms): action para escolher o canal vitrine de cada idioma`.

### Task 18: bloco "Canal no site público" no CMS — **portão de tela**

**Files:**
- Create: mockup em `docs/superpowers/mockups/2026-11-27-home-canal-por-idioma/` (skill frontend-design; Logan e Naksu discutem antes; dono aprova no Opera)
- Modify: `apps/web/src/app/cms/(authed)/youtube/dashboard-connected.tsx` e um componente novo `apps/web/src/app/cms/(authed)/youtube/_components/showcase-panel.tsx` (client; recebe `setYouTubeShowcase` por prop)
- Test: `apps/web/test/cms/youtube/showcase-panel.test.tsx` (`// @vitest-environment jsdom`)

**Interfaces:**
- Consumes: `setYouTubeShowcase` (T17); dados dos canais com `showcase`, `collection_status`, `sync_enabled` e contagem de vídeos públicos por canal (consulta do CMS com `privacy_status = 'public'`).
- Textos exatos da spec seção 5 (bloco, linha sem vitrine, aviso de 0 público, confirmação, `sync_enabled=false`, nenhum canal no idioma).

- [ ] **Step 1:** mockup; Logan e Naksu ≥ 90; aprovação explícita do dono. Sem isso, nada de código.
- [ ] **Step 2:** testes: `idioma sem vitrine mostra o aviso e Escolher`; `lista só canais do idioma + Nenhum`; `canal com 0 público mostra o aviso`; `confirmação com @novo e @antigo`; `sync_enabled=false mostra o aviso`; `sem canal no idioma mostra o link de adicionar`.
- [ ] **Step 3:** rodar → FAIL; implementar; PASS; `npx tsc --noEmit`.
- [ ] **Step 4:** revisão Logan/Naksu na tela implementada (Gio captura); validação autenticada do CMS (`docs/ops/runbook-cms-e2e-local.md`).
- [ ] **Step 5:** commit `feat(cms): bloco Canal no site público`; staging → main.
- [ ] **Step 6:** conferências C-4 (D+1 do B) e C-6 (vídeo novo do PT novo aparece em ≤ 30 min) ficam como checks datados no ACOMPANHAMENTO.

---

## Cobertura da spec

0.1/4.5 → T0 · 2 → T1, T2, T17 · 3 → T11–T15 · 4.1 → T3 · 4.2 → T1 · 4.3 → T2, T4, T5 · 4.4 → T5, T6, T7 · 4.6 → T17 · 4.7 → T8, T9 · 4.8 → T12–T14 · 4.9 → T1 · 5 → T18 · 6 → ordem acima, T10, T16 · 7 (1–17) → testes das tarefas · 11 → T10, T16, T18.

## Perguntas abertas (valem as respostas padrão da spec seção 8 até o dono responder)

1. Handle do PT de hoje (`@thiagonfigueiredo` ou `@tnfigueiredotv`) e do novo; JSON-LD do banco ou à mão? **Padrão: ler do banco (T15).**
2. App OAuth no GCP: Testing ou Production? (Testing: e-mail novo como usuário de teste; token expira em 7 dias.) Não trava o plano.
3. O canal PT antigo continua cadastrado depois da troca? **Padrão: continua, sem vitrine.**
4. Quem troca a vitrine: administrar ou editar? **Padrão: administrar (T17).**
5. Idioma sem vitrine: link do cabeçalho vai ao canal do outro idioma ou some? **Padrão: o do outro idioma (comportamento de hoje, sem tarefa).**
6. Latência aceita de 8 a 13 h (até ~24 h na anomalia)? **Padrão: aceita.**
7. Aviso antes do Commit B: o linktree passa a mostrar o vídeo do idioma da página, só de canal vitrine. **Padrão: avisar e seguir (T16, Step 6).**
8. (do plano) Erro não-cota no `refreshPrivacy` vira aviso e Sentry, não anomalia; a condição (iii) do alarme cobre a parada depois de 36 h. **Padrão: assim.**
9. (do plano) M-4 opcional (histórico de `privacy_status` no trigger editorial): **padrão: fora desta frente**; a coleta diária já guarda o histórico em `yt_own_video_meta_daily`.
10. (do plano) No `catchall` a releitura de não públicos (T6) não roda, porque o `refreshPrivacy` da mesma rodada já cobre. **Padrão: assim.**
