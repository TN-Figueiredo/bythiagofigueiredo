# Home pública: canal por idioma no CMS e vídeo só público (H3 + H1) — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a home, o `/youtube` e o linktree mostram, por idioma, só o canal que o dono escolheu no CMS, e só vídeo com `privacy_status = 'public'` (falha fechada para `null`).

**Architecture:** coluna `youtube_channels.showcase` (índice único parcial por site e idioma, dois triggers e RPC `service_role` para escrever) e colunas de privacidade em `youtube_videos`, gravadas só pelo sync (`refreshPrivacy`, por UPDATE via RPC `jsonb_to_recordset`), com guarda contra lote vazio e alarme `youtube-privacy` no `cron_health`. Entrega em três commits: A (escritor), B (leitores + RLS anon), C (tela), cada um depois da migration em prod.

**Tech Stack:** Next.js 16 (`unstable_cache`), Supabase/Postgres 17 (migrations, RPC SECURITY DEFINER, triggers), Vitest, Sentry.

**Plano r2.1** (revisões Phil r1/r2 e Yannis r1/r2 aplicadas; mapa achado → onde no fim do arquivo).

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
- Antes de mexer em `unstable_cache`/`revalidateTag`, ler `node_modules/next/dist/docs/` (regra do `apps/web/AGENTS.md`, que existe só no repo principal `/Users/figueiredo/Workspace/bythiagofigueiredo/apps/web/AGENTS.md`; na worktree o `next dev` o gera). O plano segue o padrão do arquivo (`unstable_cache` + tag `youtube` + `revalidateTag(…, { expire: 0 })`) e não introduz `use cache`.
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
| 0 | T0 (**em execução por outro agente; conferir depois**) | sozinha (cron) | já, sozinha, antes da migration; não espera o Commit A |
| Migration 1 | T1, T2 | sozinhas (migration/RLS) | `db:push:prod` pelo dono, **na worktree** (T10); os commits de T1/T2 entram em `staging` no mesmo merge do Step 5 da T10, nunca antes |
| Commit A | Lote A: T3, T4, T8 · sozinhas: T5, T6, T7, T9 | Yannis + Phil em todas | depois da migration 1 em prod; C-2 depois do deploy |
| Commit B | Lote B1: T11, T12, T13 · Lote B2: T14, T15 · sozinha: T16 (migration 2, RLS) | Yannis; Phil em T16 | só depois de a C-2 passar; T16 aplicada depois do deploy do B |
| Commit C | T17 (autorização, sozinha), T18 (tela, portão Logan/Naksu ≥ 90) | Yannis; Logan e Naksu na T18 | depois do mockup aprovado |

Phil em todo lote que toca schema, cron, consulta nova ou gravação de dado: T0, T1, T2, T5, T6, T7, T9, T12, T13, T14, T16.

---

### Task 0: `refreshMetrics` por UPDATE (defeito latente P-1) — **sozinha (cron)**

**Files:**
- Modify: `apps/web/src/lib/youtube/sync.ts:288-327` (`refreshMetrics`)
- Test: `apps/web/test/lib/youtube/sync-refresh-metrics.test.ts` (unit, cliente mockado) e `apps/web/test/integration/sync-refresh-metrics.test.ts` (HAS_LOCAL_DB). **Os dois já existem, não rastreados, e `sync.ts`/`sync.test.ts` já estão modificados na worktree: T0 em execução por outra sessão (dono da árvore). Não editar; conferir depois e só completar o que faltar** (regra de paralelismo: reler `git status` e `git log` antes de tocar).

**Interfaces:**
- Produces: `refreshMetrics` continua privada, mesma assinatura; escreve com `supabase.from('youtube_videos').update({ view_count, like_count, comment_count }).eq('site_id', channel.site_id).eq('youtube_video_id', id)` um por vídeo (≤ 50 por lote; o volume de 30 dias é pequeno).

- [ ] **Step 1: testes que falham.** Unit `refreshMetrics não chama upsert`: com mock que devolve 2 vídeos recentes e `fetchVideoDetails` mockado, espera 2 chamadas a `update` com `{ view_count, like_count, comment_count }` e 0 a `upsert`; `update` com erro → `syncChannel` lança `Failed to update video metrics`. Integração `refreshMetrics numa linha existente não lança e title não muda`: semeia canal + vídeo com `published_at = now() - 2 dias`, `title='T'`; mocka `fetch` da API; roda `syncChannel(…, 'metrics')`; `title` segue `'T'`, `view_count` atualizado.
- [ ] **Step 2:** `cd apps/web && npx vitest run test/lib/youtube/sync-refresh-metrics.test.ts` → FAIL (upsert chamado).
- [ ] **Step 3:** trocar o upsert por UPDATE como no Interfaces; `result.videosUpdated += 1` por update concluído; o primeiro erro lança `Failed to update video metrics`, como hoje.
- [ ] **Step 4:** unit PASS; `npm run db:start && HAS_LOCAL_DB=1 npx vitest run test/integration/sync-refresh-metrics.test.ts` → PASS; `cd apps/web && npx tsc --noEmit` limpo.
- [ ] **Step 5:** commit `fix: refreshMetrics grava métricas por UPDATE, sem upsert que quebra no NOT NULL`.

### Task 1: Migration 1, parte de schema — **sozinha (migration/RLS)**

**Files:**
- Create (pelo script): `npm run db:new home_vitrine_por_idioma_e_privacidade` → `supabase/migrations/<ts>_home_vitrine_por_idioma_e_privacidade.sql`
- Test: `apps/web/test/integration/home-vitrine-schema.test.ts`

**Interfaces:**
- Produces (banco): `youtube_channels.showcase boolean not null default false`, `youtube_channels.privacy_anomaly_since timestamptz null`, índice `youtube_channels_showcase_per_locale (site_id, locale) where showcase`; triggers `a_youtube_channels_locale_zera_showcase` (`before update of locale`) e `b_youtube_channels_showcase_guard` (`before insert or update of showcase`), funções `security invoker`; `youtube_videos.privacy_status text`, `privacy_checked_at timestamptz`, `embeddable boolean`, `upload_status text`, `live_broadcast_content text`, constraint `youtube_videos_privacy_status_check`; índice `youtube_videos_public_by_channel (channel_id, published_at desc) where privacy_status = 'public' and not is_hidden`.

**Ordem dentro do arquivo (Phil I-4a):** colunas de `youtube_channels` → backfill da vitrine → índice único parcial → funções e triggers `a_`/`b_` → colunas, check e backfill de privacidade → índice parcial de vídeos. (Backfill da vitrine antes dos triggers e do índice: o trigger `b_` só libera `postgres`/`service_role`.) As RPCs da T2 vêm depois. Comentário no SQL: reaplicar a migration depois de o dono escolher "Nenhum" religa o canal mais antigo (o `not exists` só protege quando já há vitrine); em prod ela não reaplica.

Conteúdo: exatamente a spec seção 2 (triggers, corpos e `current_user not in ('postgres','service_role')`), 4.2 (colunas e check) e 4.9 (os dois backfills, texto SQL da spec, vitrine **antes** do `create unique index`). M-4 (privacidade no trigger editorial) fica fora: ver Perguntas abertas, 9.

- [ ] **Step 1: testes que falham** (todos `describe.skipIf(skipIfNoLocalDb())`, fixtures relativas a `now()`):
  - `índice recusa dois showcase no mesmo site e idioma` (update direto como `postgres` → 23505).
  - `editor autenticado não liga showcase por UPDATE nem por INSERT` (cliente com JWT de editor → erro do trigger); `editor muda locale de canal vitrine → sucesso e showcase=false`; `update niche com o mesmo locale mantém showcase=true`.
  - `backfill escolhe o mais antigo por site e idioma, inclusive dois canais no mesmo milissegundo` (desempate por `id`).
  - `backfill de privacidade: public em D-3 e private em D-1 → não é promovido`; `sync gravou unlisted depois → reaplicar não sobrescreve`.
  - `check recusa privacy_status='x'`.
  - (limite documentado, não testado como defeito) reaplicar após "Nenhum" religa o mais antigo: o teste de idempotência do Step 4 não cobre esse caso.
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
- Produces: `public.youtube_showcase_set(p_site_id uuid, p_locale text, p_channel_id uuid, p_actor uuid) returns void` — corpo da spec seção 2 (`p_locale in ('pt','en')`, `perform … for update`, apaga a flag, liga com `returning`, `raise exception using errcode = 'P0001', message = 'showcase_channel_mismatch'` se 0 linhas, `p_channel_id null` deixa sem vitrine, insere em `audit_log` antes/depois com `p_actor`). Colunas de `audit_log` (`20260507000001_schema.sql:721-731`): `actor_user_id = p_actor`, `action = 'youtube_showcase_set'`, `resource_type = 'youtube_channel'`, `resource_id = p_channel_id` (ou o id do canal antigo quando `p_channel_id` é null), `site_id = p_site_id`, `before_data = jsonb_build_object('channel_id', <id antigo>)`, `after_data = jsonb_build_object('channel_id', p_channel_id)`; `org_id` e `actor_user_id` são nuláveis. O id antigo vem de `select id … where site_id = p_site_id and locale = p_locale and showcase` antes de apagar a flag. Modelo de insert: `20260616000003_waitlist_signup_rpc.sql:73`.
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
- **Lote vazio entra na mesma máquina de estado (Phil C-1):** lote com ≥ 5 ids e 0 itens → com `anomalySince null`: seus ausentes ficam retidos, `anomalias` ganha `lote vazio (N ids)` e `anomalySince: 'set'`; com `anomalySince` não nulo: grava os nulos do lote, `'clear'` e anomalia `"confirmado: N vídeos saíram do ar"`. (Sem isso, vídeo privatizado numa vitrine pequena ficaria `public` no banco e na home para sempre.)
- **Base do percentual (Phil M-3):** `n` e `novosAusentes` são calculados só sobre lotes respondidos; os ids de lote vazio saem dos dois.
- **Complexidade (Yannis M-7):** monte um `Set` dos ids presentes por lote e um `Map` de `known` por id, uma vez; nada de `find`/`includes` dentro de `map`/laço (O(n), não O(n²)).

- [ ] **Step 1:** testes (nomes = asserções): `lote de 10 ids com resposta vazia → nenhum null em rows e 1 anomalia`; `1 ausente de 10 → aquele vira null`; `20 ids, 12 ausentes, anomalySince null → retém os 12, anomalySince set`; `mesma entrada com anomalySince preenchido → grava os 12 null, clear, anomalia de confirmação`; `4 ids, 3 ausentes → os 3 null, sem anomalia`; `20 ids, 12 já confirmados nulos, 0 novos ausentes → sem anomalia e os 12 reescritos (privacy_checked_at avança)`; `rodada limpa com anomalySince → clear`; `id repetido na resposta → uma linha`; `5 ids, lote vazio, anomalySince null → retém, set`; `mesma entrada com anomalySince preenchido → 5 null, clear, anomalia de confirmação`; `60 ids, lote de 10 vazio + 0 ausentes nos outros → só a anomalia de lote (n exclui o lote vazio)`.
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
- Produces: `export async function refreshPrivacy(supabase: SupabaseClient, channel: YouTubeChannelRow, apiKey: string): Promise<{ quotaUsed: number; written: number; anomalias: string[] }>`. Lê `youtube_video_id, privacy_status, privacy_checked_at` do canal paginado com `.order('youtube_video_id', { ascending: true }).range(i, i + 999)`, parando quando a página volta com menos de 1000 (sem `order` a paginação repete e pula linhas; Yannis I-2); busca **todos** os lotes antes de gravar (qualquer erro da API lança e nada é gravado); chama `planPrivacyWrite`; grava `rows` em blocos de 50 pela RPC; aplica `anomalySince` com `update youtube_channels set privacy_anomaly_since = now()|null where id = …`.
- Produces: `syncChannel(..., privacySink?: string[])`, que recebe cada anomalia (de `refreshPrivacy` e da releitura da T6) na hora, antes de qualquer etapa posterior que lance (Yannis T5 I-1); `SyncResult.privacyAnomalias?: string[]` segue por compatibilidade, mas a T9 usa só o sink. Em `syncChannel`, para `mode === 'metrics'` e `mode === 'catchall'`, antes do resto: `try { const p = await refreshPrivacy(...) ; soma quota; result.privacyAnomalias = p.anomalias } catch (e) { if (e instanceof YouTubeQuotaError) throw e; const msg = `privacidade não verificada em ${channel.handle}: ${e instanceof Error ? e.message : String(e)}`; (result.avisos ??= []).push(msg); result.privacyAnomalias = [msg]; Sentry.captureException(e, { tags: { component: 'sync-youtube', stage: 'privacy' } }) }`. O erro não-cota **entra em `privacyAnomalias`** (Phil I-2): senão cada rodada com a RPC quebrada fecharia verde por até 36 h. O aviso também chega a `youtube_sync_log.error_message`. Depois segue `refreshMetrics` (metrics) ou o fluxo atual (catchall), como hoje.

- [ ] **Step 1:** testes unit (cliente e API mockados): `falha da API no 2º lote → nenhuma chamada à RPC`; `metrics chama refreshPrivacy antes de refreshMetrics`; `erro não-cota em refreshPrivacy não impede refreshMetrics, vira aviso em avisos e entra em privacyAnomalias`; `paginação pede order por youtube_video_id (o mock confere order antes de range)`; `canal com privacy_checked_at de 7 dias e API unlisted → linha vira unlisted` (AC 13: é o caminho do disparo da T17); `YouTubeQuotaError em refreshPrivacy propaga`; `schedule não chama refreshPrivacy`; `1001 vídeos → 2 páginas lidas e 21 lotes`; `anomalySince set → update de privacy_anomaly_since`. Integração: `refreshPrivacy numa linha existente não lança, title e version não mudam, privacy_checked_at preenchido`.
- [ ] **Step 2:** `cd apps/web && npx vitest run test/lib/youtube/privacy-sync.test.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** unit PASS; `HAS_LOCAL_DB=1 npx vitest run test/integration/privacy-sync.test.ts` PASS; `npx vitest run test/api/cron/sync-youtube.test.ts` continua verde; `npx tsc --noEmit`.
- [ ] **Step 5:** commit `feat: refreshPrivacy grava privacidade por UPDATE no metrics e no catchall`.

### Task 6: vídeo novo com privacidade e releitura de não públicos — **sozinha (cron)**

**Files:**
- Modify: `apps/web/src/lib/youtube/sync.ts:73-132` (query de `existing`, `rows` do insert)
- Test: `apps/web/test/lib/youtube/sync-reread.test.ts`

**Interfaces:**
- Consumes: `fetchVideoBatch`, `planPrivacyWrite` (com `anomalySince: null` e sem percentual relevante; a releitura custa `ceil(n/50)` chamadas, não 1: os não públicos incluem os confirmados nulos, e vitrine com mais de 50 vira vários lotes por rodada, 1 un cada, dentro da cota; Phil r2 N-4), RPC de T2.
- Produces: o insert de vídeo novo grava `privacy_status`, `privacy_checked_at: now`, `embeddable`, `upload_status`, `live_broadcast_content`. A query de `existing` (`sync.ts:73-77`) lê `.select('youtube_video_id, privacy_status, privacy_checked_at')` (o plano puro precisa de `privacy_checked_at`; Phil M-2, Yannis I-3); em `mode !== 'catchall'` (no catchall o `refreshPrivacy` da T5 já cobriu), os ids existentes com `privacy_status !== 'public'` são relidos em `ceil(n/50)` chamadas de `fetchVideoBatch` (lotes de 50) e gravados pela RPC (só campos de privacidade). Com `anomalySince: null` fixo, um lote vazio aqui **só retém, não confirma** (a confirmação é do `refreshPrivacy`, que lê o estado do canal). Id novo ausente da resposta não vira linha (já é assim).

- [ ] **Step 1:** testes: `linha unlisted + API public → RPC com public`; `linha public não entra no lote`; `vídeo novo grava os 5 campos no insert`; `catchall não faz a releitura`; `releitura passa privacy_checked_at ao plano`; `releitura com lote vazio retém e não grava null`; `id novo ausente da resposta não vira linha`.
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
- Condições (i)–(v) da spec 4.7, por canal `showcase = true` de todos os sites. (ii) é `privacy_checked_at is null` (não `privacy_status null`: vídeo privado confirmado tem `privacy_status null` e `privacy_checked_at` preenchido). (ii) e (iii) contam todos os vídeos do canal, ocultos inclusive (o `refreshPrivacy` os lê); (i) ignora `is_hidden`. Agrupe com `Map` por canal (O(C+V)), sem `filter` por canal dentro de `map`. A leitura dos vídeos é paginada com `.order('id').range(i, i + 999)`. `evaluatePrivacyAlarm` lê os canais vitrine e os vídeos deles (paginado), erro de consulta **lança**; `ok` só com `anomalias.length === 0` e nenhum motivo → `recordCronSuccess('youtube-privacy', 'critical')`; senão `recordCronFailure('youtube-privacy', motivos.join('; '), 'critical')`.

- [ ] **Step 1:** testes de `privacyAlarmReasons`: `vitrine com vídeos e privacidade toda null → motivo (i)`; `com 1 public → []`; `só unlisted → []`; `sem vídeo → []`; `privacy_checked_at null e created_at > 24 h → (ii)`; `privacy_status null com privacy_checked_at recente → sem (ii)`; `vídeo oculto nunca verificado conta em (ii)`; `consulta de vídeos pede order antes de range`; `min(privacy_checked_at) > 36 h → (iii)`; `sync_enabled=false → (iv)`; `privacy_anomaly_since não nulo → (v)`; `is_hidden=true não conta para (i)`. De `evaluatePrivacyAlarm`: `anomalias não vazio → recordCronFailure mesmo sem motivo`; `tudo limpo → recordCronSuccess`; `erro de consulta → lança`.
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
- Produces: `const anomalias: string[] = []` declarada **antes do `try`** (senão o `finally` não a enxerga, escopo de bloco; Yannis r2 N-2); passada como 5º argumento de `syncChannel` (`privacySink`), sem somar `result.privacyAnomalias` de novo; **a rodada `metrics` que confirma a anomalia também entra** (vem da T4). O `try` começa **antes** da consulta de canais (`route.ts:275`, `let query = supabase.from('youtube_channels')`), para cobrir também os retornos antecipados `channelsError` e "no channels configured" (`route.ts:290-297`): sem isso, a vitrine com `sync_enabled=false` e sem outro canal ativo não avalia a condição (iv). O laço e o fecho atual ficam nesse `try { … } finally { if ((mode === 'metrics' || mode === 'catchall') && !channelId) { try { await evaluatePrivacyAlarm(supabase, anomalias) } catch (e) { Sentry.captureException(e, { tags: { component: 'sync-youtube', stage: 'privacy-alarm' } }) } } }`, sem `return` nem `throw` no `finally`.

- [ ] **Step 1:** testes: `YouTubeQuotaError com min(privacy_checked_at) > 36 h → recordCronFailure('youtube-privacy') e resposta de cota`; `evaluatePrivacyAlarm lança + YouTubeQuotaError → resposta continua quotaExceeded e Sentry recebe a exceção`; `com channelId não chama recordCronSuccess('youtube-privacy')`; `catchall com anomalias=[] e privacy_anomaly_since não nulo → falha permanece`; `lote vazio → falha permanece depois do passo final`; `schedule não avalia o alarme`; `metrics sem canal sync_enabled e vitrine desligada → recordCronFailure('youtube-privacy')`; `refreshPrivacy lança erro não-cota → recordCronFailure('youtube-privacy') e refreshMetrics ainda roda`.
- [ ] **Step 2:** `cd apps/web && npx vitest run test/api/cron/sync-youtube.test.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS; suíte inteira (`npx vitest run > <scratchpad>/suite.txt 2>&1; grep -E 'FAIL|failed' <scratchpad>/suite.txt`) sem falha nova; `npx tsc --noEmit`.
- [ ] **Step 5:** commit `feat: sync-youtube avalia o alarme de privacidade fora do caminho que falha`.

- **Desvio aceito (Yannis T9 I-1):** o `catch` do alarme faz Sentry **e** `recordCronFailure('youtube-privacy', 'alarme de privacidade não avaliado: …', 'critical')`, ambos em melhor esforço. `evaluatePrivacyAlarm` só lança antes de gravar, então não há falha duplicada nem apagamento da falha de outro job; sem esta linha o banco fora deixaria a linha com o estado de ontem (talvez verde).


### Task 9b: o vigia avalia `youtube-privacy` (C-1 da revisão da T9)

- Problema: `buildCronHealthReport` só avalia os nomes de `groupCronSchedules(vercel.json)`; `youtube-privacy` não tem entrada no `vercel.json`, então o alarme gravava e ninguém era avisado.
- Conserto: em `groupCronSchedules` (`cron-health-report.ts`), `sync-youtube?mode=catchall|metrics` também alimenta o grupo `youtube-privacy` (herda `0 7 * * *` e `0 12,20 * * *`; ganha linha velha e `consecutive_failures`). O grupo `sync-youtube` segue com as 3 agendas.
- Testes (`test/lib/ops/cron-health-report.test.ts`): linha com 5 falhas em `crons` e `lateNames`; sucesso velho → late; recente → ok; sem linha → unknown; `sync-youtube` com as mesmas 3 agendas. Entra antes ou junto do Commit A.

### Task 10: passos do dono para a migration 1 e o Commit A, e os `.sh`

**Files:**
- Create: `scripts/home-publica/c2-conferencia.sh` (lê `CRON_SECRET` de `apps/web/.env.local`; `curl -sS -w '\n%{http_code}' -H "Authorization: Bearer …" "https://bythiagofigueiredo.com/api/cron/sync-youtube?mode=metrics"`; imprime a hora do disparo, o HTTP status e o JSON; **sai com erro se o status não for 200 ou se o JSON tiver `skipped`/`locked`** (rodada agendada segurando o lock de `metrics`: nesse caso o dono repete); nunca imprime o segredo; imprime a frase "rode a consulta C-2 no SQL Editor até HH:MM (30 min)" e a consulta C-2 da spec seção 11, texto exato)
- Create: `scripts/home-publica/db-push-h3.sh` (roda o `db:push:prod` **a partir da worktree** `/Users/figueiredo/Workspace/bythiago-wt-h3`, onde a migration existe; `set -euo pipefail`; recebe o trecho do nome da migration esperada como argumento `$1`)

**Interfaces (`db-push-h3.sh`):**
1. `cd /Users/figueiredo/Workspace/bythiago-wt-h3`; recusa rodar se o diretório não for a worktree (`git rev-parse --show-toplevel`).
2. `git fetch origin staging`; lista as migrations do `origin/staging` (`git ls-tree --name-only origin/staging supabase/migrations/`) e as locais; **falha** se `origin/staging` tem migration de timestamp **maior** que a nossa (nesse caso: regerar a nossa com `npm run db:new`, copiando o corpo, para não cair em "out of order"/`--include-all`); **falha também** se `origin/staging` tem migration que a worktree não tem (worktree atrasada aplicaria fora de ordem; Phil r2 N-2).
3. Antes, `npm run db:link:prod` (idempotente, só vincula: a worktree nova não tem `supabase/.temp`; Yannis/Phil r2 N-1). Depois `npx supabase migration list --linked` **inteiro, sem `tail`** (Yannis r2 N-3, Phil r2 N-2), filtrando as linhas sem coluna Remote; **falha** se existir pendente que não contenha `$1` no nome (outro terminal tem migration não aplicada: parar e perguntar).
4. Imprime "vai aplicar: <arquivo>" e chama `npm run db:push:prod` (o `db:push:prod` pede o `YES`).
5. Depois do push, imprime as duas conferências de dono de Phil I-4b para o dono colar no SQL Editor (só leitura): `select p.proname, pg_get_userbyid(p.proowner) dono, p.prosecdef from pg_proc p where p.proname in ('youtube_showcase_set','youtube_videos_privacy_apply');` (esperado `postgres | t` nas duas) e `select site_id, locale, count(*) from youtube_channels where showcase group by 1,2;` (esperado 1 por (site, idioma) que tem canal).
Serve também à T16 (`bash scripts/home-publica/db-push-h3.sh home_rls_anon_video_publico`; as conferências de dono só no argumento da migration 1).

- [ ] **Step 1:** escrever os dois `.sh`.
- [ ] **Step 2:** `bash -n` nos dois → sem erro; teste manual do `db-push-h3.sh` só até o passo 3 (sem o push: flag `--so-conferir`, que sai antes de `db:push:prod`), **rodado numa worktree sem `supabase/.temp`** para provar o `db:link:prod` do passo 3.
- [ ] **Step 3:** commit `chore: scripts da conferência C-2 e do push da migration na worktree (home vitrine e privacidade)`.
- [ ] **Step 4 (dono):** terminal: qualquer um (o script entra na worktree sozinho). Linha: `bash /Users/figueiredo/Workspace/bythiago-wt-h3/scripts/home-publica/db-push-h3.sh home_vitrine_por_idioma_e_privacidade` (digita YES quando pedir). Esperado na saída: "vai aplicar: `<ts>_home_vitrine_por_idioma_e_privacidade.sql`", em "Applying migration" **só** essa, e no fim as duas consultas de conferência; ao colá-las no SQL Editor: `postgres | t` nas duas funções e 1 vitrine por (site, idioma). Se o script parar por "staging tem migration mais nova" ou "pendente de outro terminal": não digitar YES, avisar o agente.
- [ ] **Step 5 (agente):** depois da confirmação do dono, merge de T1, T2 e do Commit A (T3–T9) em `staging` (T0 já está em `staging` desde antes), push, CI verde, promoção para `main`.
- [ ] **Step 6 (dono):** terminal: qualquer um. Linha: `bash /Users/figueiredo/Workspace/bythiago-wt-h3/scripts/home-publica/c2-conferencia.sh` (caminho da worktree, onde o script existe; depois do deploy; Phil r2 N-3) e, até 30 min depois, a consulta C-2 que ele imprime. Esperado: HTTP 200 sem `skipped`/`locked`; `nunca_vistos = 0`, `antigos_1h = 0`, `mais_velho ≥` hora impressa; PT `total = 36`, `publicos = 35`; EN `total = 0` está certo; `KPn2fK55x-8 = unlisted` com data de hoje. O Commit B só começa a ir para staging depois disto.

### Task 11: `showcase.ts` lê a flag e frase do CMS — **Lote B1**

**Files:**
- Modify: `apps/web/src/lib/youtube/showcase.ts` (inteiro, 49 linhas); `apps/web/src/lib/youtube/channel-registry.ts:284-309` (`LanguageChannel`, `languageChangeEffect`, `LANGUAGE_CHANGE_LEAD`); `apps/web/lib/home/queries.ts:368-380` (só o `select` de `getChannelOrderRows`, que passa a `id, locale, created_at, showcase`; vem da T12 para a árvore não ficar vermelha entre as duas tarefas)
- Test: `apps/web/test/unit/youtube/showcase.test.ts`, `apps/web/test/youtube/channel-registry.test.ts`, `apps/web/test/youtube/channel-registry-actions.test.ts` (existem)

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
- Modify: `apps/web/lib/home/queries.ts:368-547` (`getChannelOrderRows` já com o `select` da T11, `getHomeChannels`, `getHomeVideos`, `getWeeklyPick`, `getVideoCount`)
- Test: `apps/web/test/lib/home/queries.test.ts` (acrescentar; usar o mock de `next/cache` já existente no arquivo)

**Interfaces:**
- Produces: `export async function guardReader<T>(leitor: string, run: () => Promise<T>, empty: T): Promise<T>` (try/await/catch → `Sentry.captureMessage(\`home: ${leitor} falhou\`, { extra: { code } })` e `empty`). `reader-guard.ts` também exporta `export class ReaderError extends Error { constructor(msg: string, readonly code: string | undefined) { super(msg) } }`; o guard lê `e instanceof ReaderError ? e.code : undefined`. Cada leitor vira `xxxCore = unstable_cache(…)` com `if (error) throw new ReaderError(error.message, error.code)` e o export com o mesmo nome de hoje chama `guardReader`. `getChannelOrderRows` seleciona `id, locale, created_at, showcase` (feito na T11); `getHomeChannels` seleciona `showcase` também. `getHomeVideos`, as duas queries de `getWeeklyPick` e `getVideoCount` ganham `.eq('privacy_status', 'public')`. Assinaturas públicas não mudam (`PinboardHome.tsx` e `(public)/layout.tsx` sem mudança).

- [ ] **Step 1:** testes: `getHomeVideos filtra privacy_status=public`; `getWeeklyPick: ramo pinned e fallback filtram public (vídeo fixado unlisted não volta)`; `getVideoCount filtra public`; `vitrine PT sem vídeos → [], null, 0`; `erro do cliente em duas chamadas seguidas → 2 consultas e 2 captureMessage`; `getHomeChannels só devolve canais showcase`; `captureMessage recebe extra.code = 'PGRST301'`.
- [ ] **Step 2:** `cd apps/web && npx vitest run test/lib/home/queries.test.ts` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS; `npx vitest run test/unit/home/ test/lib/home/` verde (não existe `test/unit/home/queries.test.ts`); `npx tsc --noEmit`.
- [ ] **Step 5:** commit `feat: home mostra só vídeo público do canal vitrine; erro de leitura vai ao Sentry sem cache`.

### Task 13: página `/youtube` com filtro na query — **Lote B1**

**Files:**
- Modify: `apps/web/src/lib/youtube/queries.ts:10-131` (`getYouTubePageData`)
- Test: `apps/web/test/unit/youtube/page-data-showcase.test.ts` (existe; acrescentar)

**Interfaces:**
- Produces: lê os canais primeiro (`showcaseChannels`, mantém `byRegistration` para a ordem dos cards); vídeos com `.in('channel_id', shownIds)` e `.eq('privacy_status', 'public')`; comentários curados com `.eq('youtube_videos.privacy_status', 'public')` e `.in('youtube_videos.channel_id', shownIds)`. Sem vitrine → vídeos e comentários vazios sem consulta. Erro de consulta: `throw` dentro do cache e wrapper exportado com `guardReader('youtube-page', …, <vazio>)` e `ReaderError` (T12).

- [ ] **Step 1:** testes: `vídeos consultados com in(channel_id) e eq(privacy_status, public)`; `comentário de vídeo unlisted não volta`; `trocar a vitrine PT de A para B → nenhum vídeo de A, inclusive fixado`; `erro → captureMessage e vazio`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS; `npx tsc --noEmit`.
- [ ] **Step 5:** commit `feat: /youtube filtra canal vitrine e vídeo público na consulta`.

### Task 14: linktree por idioma e só vitrine — **Lote B2**

**Files:**
- Modify: `apps/web/src/app/go/linktree/_lib/queries.ts:91-190` (`getLatestVideo` → `getLatestVideos`, `getSocialProfiles`, `getYouTubeChannels`); `apps/web/src/app/go/linktree/page.tsx:22,34`; `apps/web/src/app/go/linktree/_components/linktree-client.tsx` e `apps/web/src/app/go/linktree/_components/latest-section.tsx` (`LatestSection`)
- Test: Create `apps/web/test/unit/linktree-queries.test.ts` (padrão dos `test/unit/linktree-*.test.ts`; `apps/web/test/lib/linktree/` só tem testes de `event-recorder`/`insights`, não usar) e `apps/web/test/unit/linktree-latest-section.test.tsx` com `// @vitest-environment jsdom`

**Interfaces:**
- Produces: `export async function getLatestVideos(siteId: string): Promise<Record<'pt' | 'en', LatestVideo | null>>` — lê os canais `showcase` do site, uma consulta por canal (`Promise.all`, ≤ 2) com `channel_id`, `is_hidden=false`, `privacy_status='public'`. `getLatestVideo` some. `getSocialProfiles` e `getYouTubeChannels` filtram `.eq('showcase', true)`. Handle normalizado com `handle.replace(/^@/, '')` antes de montar `https://youtube.com/@${h}`. `LatestSection` recebe o `Record` e escolhe pelo `locale` do estado.

- [ ] **Step 1:** testes: `getLatestVideos devolve pt e en de cada canal vitrine, só public`; `idioma sem vitrine → null`; `perfis só dos canais showcase`; `handle '@x' e 'x' → https://youtube.com/@x`; componente: `alternar o idioma troca o vídeo`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS; `npx tsc --noEmit`.
- [ ] **Step 5:** commit `feat: linktree mostra o vídeo e o perfil do canal vitrine de cada idioma`.

### Task 15: JSON-LD (`getSiteSeoConfig`) e `components/hub` — **Lote B2**

**Files:**
- Modify: `apps/web/lib/seo/identity-profiles.ts` (tirar as duas URLs do YouTube, linhas 28-29; exporta `IDENTITY_PROFILES` e `getIdentityProfile(siteSlug)`, síncrona); `apps/web/lib/seo/config.ts` (`assembleConfig`, `getSiteSeoConfig` em `:67-71`); `apps/web/src/app/(public)/newsletters/[slug]/page.tsx:114`
- Delete: `apps/web/src/components/hub/` (`grep -rn "components/hub" apps/web/src apps/web/lib packages` já volta vazio nesta worktree; reconferir antes de apagar)
- Test: `apps/web/test/lib/seo/identity-profiles.test.ts` (existe) e um teste de `getSiteSeoConfig` em `apps/web/test/lib/seo/` (`grep -rln getSiteSeoConfig apps/web/test` mostra os que mockam; criar `apps/web/test/lib/seo/config-youtube.test.ts`)

**Interfaces (decisão fechada, Yannis I-5):**
- `getSiteSeoConfig` (já `unstable_cache` assíncrono que lê `sites`) passa a ler também `youtube_channels.handle` com `showcase = true` do `site_id` e soma `https://www.youtube.com/@${handle.replace(/^@/, '')}` ao `sameAs` do perfil (`personIdentity`/`orgIdentity`). Tags do cache: `['seo-config', 'youtube']` (hoje só `'seo-config'`, `config.ts:70`); sem a tag `youtube`, trocar a vitrine não troca o JSON-LD até o `revalidate` de 3600 s.
- `newsletters/[slug]/page.tsx:114` passa a ler `sameAs` de `getSiteSeoConfig`, não de `getIdentityProfile`.
- Erro na consulta de handles: o JSON-LD não pode derrubar a página; devolve `sameAs` sem YouTube e `Sentry.captureMessage('seo: handles do YouTube falhou', { level: 'error', tags: { component: 'reader-guard' }, extra: { code } })` (sem cache do vazio: lançar dentro do cache só para esse trecho não serve, então a leitura dos handles fica fora do `unstable_cache` ou numa chamada com a própria tag `youtube` que lança e é capturada pelo wrapper, como na T12).

- [ ] **Step 1:** testes: `JSON-LD lista os handles dos canais showcase`; `trocar a vitrine PT troca o handle (a tag youtube invalida)`; `'@x' e 'x' → https://www.youtube.com/@x`; `erro da consulta → sameAs sem YouTube e captureMessage`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar; reconferir o `grep` do hub e apagar.
- [ ] **Step 4:** PASS; `npx tsc --noEmit`; `npm run build:web` (mudança em SEO e remoção de diretório: rodar o build uma vez).
- [ ] **Step 5:** commit `feat: JSON-LD lê os canais vitrine do banco; remove hub sem uso`.

### Task 16: migration 2, RLS anon só público — **sozinha (migration/RLS)**

**Files:**
- Create (pelo script): `npm run db:new home_rls_anon_video_publico`
- Test: `apps/web/test/integration/home-rls-anon.test.ts`

**Interfaces:**
- Produces: `drop policy if exists youtube_videos_public_read on public.youtube_videos; create policy youtube_videos_public_read … for select to anon, authenticated using (public.site_visible(site_id) and is_hidden = false and privacy_status = 'public')` (a atual, `20260507000001_schema.sql:6696`, é `FOR SELECT USING (site_visible(site_id) AND is_hidden = false)` sem `to`; recriar com o mesmo `for select` e sem `to`, só somando a condição de privacidade); `youtube_curated_comments_public_read` recriada com a condição atual (`:6683`, `FOR SELECT USING (site_visible(site_id))`) `and exists (select 1 from public.youtube_videos v where v.id = video_id and v.privacy_status = 'public' and not v.is_hidden)`. `staff_read_all` não muda.

- [ ] **Step 1:** testes: `anon: vídeo unlisted → 0 linhas`; `anon: vídeo public visível`; `anon: comentário de vídeo null → 0`; `editor autenticado (staff_read_all) continua vendo o unlisted`.
- [ ] **Step 2:** `npm run db:reset` antes de criar o arquivo, teste → FAIL.
- [ ] **Step 3:** escrever; `npm run db:reset`.
- [ ] **Step 4:** PASS; `psql -f` duas vezes sem erro.
- [ ] **Step 5:** commit `feat(db): RLS anon só vê vídeo público e comentário de vídeo público`.
- [ ] **Step 6 (agente):** Commit B (T11–T15) em `staging` só depois da C-2 (T10, Step 6); CI verde; promoção para `main`; avisar o dono da mudança do linktree (pergunta 7) **antes** do push.
- [ ] **Step 7 (dono):** depois do deploy do B, terminal: qualquer um. Linha: `bash /Users/figueiredo/Workspace/bythiago-wt-h3/scripts/home-publica/db-push-h3.sh home_rls_anon_video_publico` (digita YES). Esperado: "vai aplicar: `<ts>_home_rls_anon_video_publico.sql`", e em "Applying migration" só essa (o script falha antes se `origin/staging` tem migration mais nova ou se há outra pendente). Conferência C-5: o comando da spec seção 11 devolve `[]`. Esperado também: o Elton 0001 sumiu da home PT (destaque, grade e contagem).

### Task 17: action `setYouTubeShowcase` — **sozinha (autorização)**

**Files:**
- Modify: `apps/web/src/app/cms/(authed)/youtube/_actions/channels.ts` (nova action perto de `updateYouTubeChannelIdentity`, `:220-245`)
- Test: `apps/web/test/youtube/channel-registry-actions.test.ts` (existe; acrescentar) ou `apps/web/test/cms/youtube/showcase-action.test.ts`

**Interfaces:**
- Consumes: RPC `youtube_showcase_set` (T2), `revalidateChannels()` (`channels.ts:51`), o disparo em segundo plano que `addYouTubeChannel` já faz (`channels.ts` perto de `:197-211`).
- Produces: `export async function setYouTubeShowcase(input: { locale: 'pt' | 'en'; channelId: string | null }): Promise<SimpleResult>` — `requireSiteAdminScope(siteId)` (`apps/web/lib/cms/auth-guards.ts:29`, devolve `{ ok: true, user: { id } }`; o `denyUnlessSiteAdmin` só devolve a recusa, sem o usuário) no topo; `!ok` → `siteAdminOnlyMessage('trocar o canal do site público')` e a RPC não é chamada; Zod (`isChannelLocale`, uuid ou null), `p_site_id` do `getSiteContext()`, `p_actor = res.user.id`, RPC com o service client, `revalidateChannels()`, e se `channelId` não nulo dispara só `sync-youtube?mode=metrics&channelId=<id>`. Erros: 23505 → `'Outra troca aconteceu agora; recarregue a página.'`; P0001 → `'Esse canal não é deste site ou deste idioma.'`.

- [ ] **Step 1:** testes: `sem admin → negado e RPC não chamada`; `channelId inválido → erro de validação`; `sucesso chama a RPC com site do contexto e dispara metrics do canal`; `channelId null não dispara`; `23505 e P0001 viram as frases`; `RPC recebe p_actor do usuário da sessão`; `sem usuário (unauthenticated) → negado, RPC não chamada`; `disparo de metrics com a API devolvendo unlisted para vídeo public velho → linha vira unlisted` (AC 13, junto do teste da T5).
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
8. (do plano, mudou na r2) Erro não-cota no `refreshPrivacy` vira aviso, Sentry **e anomalia** (`privacyAnomalias`), então o alarme `youtube-privacy` falha na hora; a condição (iii) continua cobrindo a parada longa. **Padrão: assim.**
9. (do plano) M-4 opcional (histórico de `privacy_status` no trigger editorial): **padrão: fora desta frente**; a coleta diária já guarda o histórico em `yt_own_video_meta_daily`.
10. (do plano) No `catchall` a releitura de não públicos (T6) não roda, porque o `refreshPrivacy` da mesma rodada já cobre. **Padrão: assim.**
11. (Phil lote A, M-3) Gravar os campos gratuitos do `part=status` (`madeForKids`, `publicStatsViewable`, `license`) que já vêm na mesma chamada? Precisa de coluna nova. **Padrão: depois, fora desta frente** (o dado não expira).

## Rodada 2: achado → onde

| Achado | Onde no plano |
|---|---|
| Phil C-1 lote vazio nunca sai da anomalia | T4 (Regras e testes), T6 (só retém) |
| Phil I-1 / Yannis I-1 `db:push:prod` na worktree | T10 (`db-push-h3.sh`, Steps 4 e 6), T16 Step 7, Ordem de entrega |
| Phil I-2 erro não-cota fica em verde | T5 (`privacyAnomalias`, teste), T9 (teste), pergunta 8 |
| Phil I-3 condição (ii) ambígua | T8 (condições e testes) |
| Phil I-4 ordem no arquivo e dono das funções | T1 (ordem), T10 Step 4 (consultas de dono) |
| Phil M-1 `.sh` da C-2 confere a resposta | T10 (`c2-conferencia.sh`) |
| Phil M-2 / Yannis I-3 `privacy_checked_at` na releitura | T6 |
| Phil M-3 base `n` com lote vazio | T4 |
| Phil M-4 reaplicar após "Nenhum" | T1 (comentário no SQL, limite declarado) |
| Phil M-5 T0 em dois lugares | Ordem de entrega e T10 Step 5 (T0 já, sozinha) |
| Phil caso 13 da spec / Yannis M-5 AC 13 | T5 e T17 (testes) |
| Yannis I-2 `.order` antes de `.range` | T5, T8 |
| Yannis I-4 `audit_log` e `p_actor` | T2 (colunas), T17 (`requireSiteAdminScope`, que devolve o usuário) |
| Yannis I-5 T15 interface | T15 reescrita (`getSiteSeoConfig`, tag `youtube`) |
| Yannis I-6 caminhos de teste | T0, T11, T12 Step 4, T13, T14, T17; AGENTS.md em Global Constraints. Conferido por `ls`: `test/lib/linktree/` existe (só `event-recorder`/`insights`), `test/unit/home/queries.test.ts` não existe, `test/lib/home/queries.test.ts` existe |
| Yannis M-1 árvore vermelha T11/T12 | `select` de `getChannelOrderRows` passa para a T11 |
| Yannis M-2 `code` perdido | T12 (`ReaderError`), T13 |
| Yannis M-3 retornos antes do laço | T9 (`try` antes da consulta) |
| Yannis M-4 `avisos` opcional | T5 (`(result.avisos ??= []).push`) |
| Yannis M-6 `is_hidden` em (ii)/(iii) | T8 |
| Yannis M-7 `includes` em laço | T4 |
| Yannis M-8 contagem do T0 | T0 Step 3 |
| Yannis §6 T1/T2 no mesmo merge da T10 | Ordem de entrega, T10 Step 5 |
| Policies atuais (Yannis não verificou) | T16: conferidas em `schema.sql:6683` e `:6696`, sem `to` |

## Rodada 2.1 (Yannis r2, Phil r2)

| Achado | Onde no plano |
|---|---|
| Yannis r2 N-1 / Phil r2 N-1 `migration list` antes do link | T10 (`db-push-h3.sh` passo 3 com `db:link:prod`; Step 2 testa sem `.temp`) |
| Yannis r2 N-2 `anomalias` antes do `try` | T9 (Produces) |
| Yannis r2 N-3 / Phil r2 N-2 sem `tail -5`; worktree atrás de `origin/staging` | T10 (passos 2 e 3) |
| Phil r2 N-3 `c2-conferencia.sh` pelo caminho da worktree | T10 Step 6 |
| Phil r2 N-4 releitura `ceil(n/50)` | T6 (Interfaces) |

**T0 em execução, conferir depois:** `sync.ts`, `sync.test.ts` e os dois testes de `sync-refresh-metrics` já estão modificados/não rastreados na worktree por outra sessão; este plano não mexe neles.
