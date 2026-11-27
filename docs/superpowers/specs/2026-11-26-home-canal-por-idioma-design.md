# Home pública: canal por idioma escolhido no CMS e vídeo só público (H3 + H1)

Frente: `home-publica` · Status: rascunho de spec (rodada 4.1, 2026-11-26, aplica Phil r1/r2/r3/r4 e Yannis r1/r2/r3/r4) · Sem código e sem migration aplicada.
Revisões: Phil e Yannis r1 (72/100 cada) aplicadas na rodada 2; r2 (Phil 84, Yannis 88, abaixo do portão 90) aplicada na rodada 3; r3 (Phil 86, Yannis 89, ainda abaixo de 90) aplicada na rodada 4; falta a r4 dos dois (conferência de texto). Logan e Naksu (tela do CMS) depois do mockup.
Onde os dois divergiram, valeu o mais seguro; cada escolha está na seção 10 (tabela achado → onde foi tratado).

## 0. Problema

- **H3.** A home escolhe o canal de cada idioma pela regra provisória "o mais antigo" (`apps/web/src/lib/youtube/showcase.ts:1-49`). O dono quer escolher no CMS qual canal é o EN e qual é o PT. Ele vai trocar o canal PT por um canal novo, de **outra conta Google** (outro e-mail), ainda não conectado; o EN (`@bythiagofigueiredo`) fica.
- **H1.** `youtube_videos` não tem privacidade. Ela só existe em `yt_own_video_meta_daily.privacy_status` (coleta diária por `day_pt`, migration `20261007000006_coleta_canais_proprios_l1a.sql:84`). O vídeo Elton 0001 (`KPn2fK55x-8`) está não listado e aparece na home, como destaque e como 1º da grade. Requisito: a home mostra só vídeo **público** e **falha fechada** quando a privacidade é desconhecida.

## 0.1 Conferência C-1 em produção (somente leitura, 2026-11-26)

Consulta feita com o service client sobre `youtube_sync_log` (14 dias, 92 linhas) e sobre `youtube_videos`:

- `metrics | completed`: 56 rodadas; `catchall | completed`: 28; `schedule | completed`: 8. **Zero `failed`.** O `mode=metrics` **não está falhando hoje**.
- Motivo (conferido): `youtube_videos` tem **0 vídeos com `published_at` nos últimos 30 dias** (o mais novo é de 2025-03-21). O `refreshMetrics` (`sync.ts:152-195`) só faz upsert de vídeo dos últimos 30 dias, então o upsert nunca executa.
- **Conclusão: o P-1 é um defeito latente, não ativo.** O upsert sem `title` e `published_at` (NOT NULL) dispara no dia em que o canal PT novo tiver um vídeo recente, que é exatamente o caso desta frente (canal novo cadastrado, vídeos recentes entram pelo `schedule`/`manual`). Quando disparar, todo `mode=metrics` termina `failed` e o `refreshPrivacy` nunca roda. Não rodei o upsert em banco para reproduzir; a reprodução é a do Phil (Postgres 17 local, tabela temporária).
- **Vira a Tarefa 0, no topo do plano e antes de qualquer outra:** trocar o upsert de `refreshMetrics` por UPDATE (ver 4.5). Sem ela, cadastrar o canal PT novo derruba o `metrics`.

## 1. O OAuth atual aceita canal de outra conta Google?

**Sim, sem mudança de código.**

- `apps/web/src/app/api/social/oauth/[provider]/route.ts:103-113`: o fluxo Google usa `prompt=select_account consent`. O seletor do Google deixa entrar com qualquer e-mail e escolher a Brand Account. Nada amarra a conexão ao e-mail de quem já conectou.
- `apps/web/src/app/api/social/oauth/[provider]/callback/route.ts:72-99`: lê `channels?mine=true` com o token novo e pega `items[0]`, o canal da identidade escolhida no seletor.
- `callback/route.ts:272-294`: grava em `social_connections` com `onConflict: 'site_id,provider,account_id'`, em que `account_id` é o id `UC…` do canal. Um canal de outra conta vira **outra linha**. A conexão do EN não é tocada.
- `callback/route.ts:306-311`: devolve `collection_status='ok'` à linha de `youtube_channels` com o mesmo `channel_id`. Se o canal ainda não estiver cadastrado, atualiza zero linhas, sem erro.

Pontos de atenção (não são código):

1. **Status de publicação do app no GCP.** Pelo `docs/ops/social-api-reviews-runbook.md:70-72`: se o app estiver em *Testing*, o e-mail novo precisa entrar como usuário de teste e o refresh token expira em 7 dias. Em *Production sem verificação*, aparece a tela "app não verificado" (o dono passa em "Avançado → continuar") e vale o teto de 100 usuários. **Pergunta ao dono:** em que status está o app hoje?
2. **A conexão OAuth não cadastra o canal.** O canal entra em `youtube_channels` pelo "adicionar canal" do CMS (`apps/web/src/app/cms/(authed)/youtube/_actions/channels.ts:137-180`, `lookupYouTubeChannel` + `addYouTubeChannel`). Esse caminho busca por handle com a **API key** e não precisa de OAuth.
3. **O sync de vídeos usa a API key, não o OAuth** (`apps/web/src/lib/youtube/sync.ts:13-130`, `fetchRecentVideoIds` + `fetchVideoDetails(…, apiKey)`). Basta cadastrar o canal para a vitrine ter vídeos. O OAuth do canal novo só é preciso para coleta, analytics, A/B e upload.

Ordem para o dono: cadastrar o canal novo (CMS → YouTube → adicionar canal, idioma PT) → conectar o OAuth com o outro e-mail → escolher o canal novo como vitrine PT (seção 5).

## 2. Modelo de dado da escolha

### Opções

| | A. coluna em `youtube_channels` | B. tabela `site_youtube_showcase(site_id, locale, channel_id)` |
|---|---|---|
| Unicidade (site, idioma) | índice único parcial `(site_id, locale) where showcase` | PK `(site_id, locale)` |
| Canal removido | a linha some e a escolha some junto | precisa de FK `on delete cascade` ou de `set null` |
| Canal muda de idioma | a escolha pode ficar no idioma errado: o action limpa a flag na mesma escrita | precisa de check `canal.locale = locale` (trigger) |
| Leitura pública | o mesmo select que já existe, mais uma coluna | uma query a mais ou um join |
| RLS | as policies atuais já cobrem (`youtube_channels_public_read` com `site_visible`, `youtube_channels_staff_write` com `can_edit_site`, `20260507000001_schema.sql:6674-6679`) | policy nova |

**Recomendação: A.** Coluna `youtube_channels.showcase boolean not null default false` e índice único parcial `youtube_channels_showcase_per_locale on youtube_channels (site_id, locale) where showcase`. Não cria tabela nem policy, e a remoção já limpa a escolha (`youtube_channel_remove`, `20261003000007:155`, apaga a linha).

Escrita (padrão de `20261003000007:166-169`, `youtube_channel_remove`):

- RPC `youtube_showcase_set(p_site_id uuid, p_locale text, p_channel_id uuid)`, `security definer`, `set search_path = ''`, **sem checagem de usuário no corpo** (com service role `auth.uid()` é nulo e `can_admin_site_users` daria sempre falso), `revoke all … from public, anon, authenticated` e `grant execute … to service_role`.
- O corpo: confere `p_locale in ('pt','en')`; começa com `perform 1 from public.youtube_channels where site_id = p_site_id and locale = p_locale for update;` (serializa duas trocas simultâneas e uma troca de idioma concorrente); apaga a flag do idioma; liga `update … set showcase = true where id = p_channel_id and site_id = p_site_id and locale = p_locale returning id` e faz `raise exception` com código próprio se 0 linhas (canal de outro site ou de outro idioma). Com `p_channel_id null`, o idioma fica sem vitrine. Insere em `audit_log` (antes, depois, usuário passado pela action).
- O guard fica na action `setYouTubeShowcase(locale, channelId|null)`: `denyUnlessSiteAdmin(siteId, 'trocar o canal do site público')` no topo (**administrar**, como a identidade do canal em `channels.ts:219-223`), Zod (`locale` com `isChannelLocale`, `channelId` uuid ou null), `p_site_id` vem do `getSiteContext()`, depois a RPC com o service client, depois `revalidateChannels()` e o disparo da rota para o canal escolhido (4.6). 23505 vira "outra troca aconteceu agora; recarregue".
- **Escrita direta bloqueada:** `youtube_channels_staff_write` (`schema.sql:6679`) deixa qualquer editor dar UPDATE em qualquer coluna pela API REST. Dois triggers **nomeados** em `youtube_channels` (com `drop trigger if exists` antes), ambos funções `security invoker` (o padrão; com `security definer`, `current_user` viraria sempre o dono e a checagem nunca bloquearia): (1) `a_youtube_channels_locale_zera_showcase`, `before update of locale`, zera `showcase` quando o idioma muda, por qualquer caminho. `before update of locale` dispara por a coluna estar no SET, não por ter mudado, e `updateYouTubeChannelIdentity` grava `locale` em todo update (`channels.ts:232`); por isso o corpo é `if new.locale is distinct from old.locale then new.showcase := false; end if; return new;` (senão editar só o nicho do canal vitrine apagaria a vitrine em silêncio); (2) `b_youtube_channels_showcase_guard`, `before insert or update of showcase`: no UPDATE levanta exceção quando `new.showcase is distinct from old.showcase`, no INSERT quando `new.showcase` é verdadeiro, nos dois casos se `current_user not in ('postgres','service_role')` (a RPC roda como `postgres`, as actions como `service_role`). O Postgres dispara por ordem alfabética do nome: o prefixo `a_`/`b_` garante que o editor que muda o idioma tem `showcase` zerado pelo (1) e não leva erro do (2); com `of <coluna>`, o (2) nem dispara no `update of locale`. O INSERT direto de um editor (a policy `youtube_channels_staff_write` é `ALL`) com `showcase=true` é recusado. Não uso `revoke update (showcase)` por coluna: com grant de tabela inteiro ele não tem efeito, e o trigger cobre.
- Troca de idioma de um canal vitrine (`updateYouTubeChannelIdentity`, `channels.ts:219-245`): o trigger (1) limpa a flag; a action só informa. O diálogo avisa que aquele idioma fica sem canal (frase em 3, `languageChangeEffect`).

### Nenhum canal escolhido

**O idioma não mostra canal nem vídeo.** Não volta para "o mais antigo": duas regras vivas são o que já misturou canais. Para isso não mudar nada no dia do deploy, a migration faz o **backfill** com a escolha atual: liga `showcase` no canal que `showcaseChannels` escolhe hoje (o mais antigo por `created_at`, depois `id`, por site e idioma). O CMS mostra um aviso quando um idioma de `sites.supported_locales` está sem vitrine (seção 5).

O que a home faz sem canal num idioma (já é o comportamento atual quando `showcaseChannelId` devolve `null`): `getHomeVideos` → `[]`, `getWeeklyPick` → `null`, `getVideoCount` → `0`, e o layout cai em `channels[0]` para o link do canal (`(public)/layout.tsx:81-83`). **Pergunta ao dono:** no idioma sem vitrine, o link do cabeçalho deve ir para o canal do outro idioma (hoje) ou sumir?

## 3. Onde os leitores públicos passam a ler

Um só ponto de verdade: `showcase.ts` deixa de ordenar e passa a **filtrar `showcase = true`**. A assinatura de `showcaseChannels`/`showcaseChannelId` fica, e o `ChannelOrderRow` ganha `showcase: boolean`. **`byRegistration` fica em `showcase.ts`**: tem outros usuários (`default-channel.ts:35`, canal padrão do CMS/MCP, e `lib/youtube/queries.ts:42`, ordem dos cards); só o `showcaseChannels` deixa de usá-lo.

**Erro não vira home vazia calada.** Nos leitores tocados (`getHomeVideos`, `getChannelOrderRows`, `getVideoCount`, `getWeeklyPick`, os do `/youtube` e do linktree), dentro da função cacheada, `if (error) throw new Error(...)` (o `unstable_cache` **não guarda exceção**; um `return []` ali ficaria cacheado até o próximo `revalidateTag`, e `getChannelOrderRows` com erro derrubaria os 4 leitores juntos). O wrapper exportado faz `try { return await cached(...) } catch (e) { Sentry.captureMessage('home: <leitor> falhou', { extra: { code } }); return <vazio> }`. O vazio de erro não é cacheado: a próxima requisição tenta de novo, e o Sentry registra a cada tentativa. O wrapper só cobre erro de consulta (os leitores usam só o cliente de serviço, sem `cookies()`/`redirect`). Dívida declarada: com o banco fora, o Sentry recebe até 4 eventos por render, sem dedupe; se virar ruído, `captureMessage` com rate limit. Teste: erro do cliente em duas chamadas seguidas → 2 consultas (não cacheou) e evento no Sentry em cada uma.

| Leitor | Arquivo | Hoje | Passa a |
|---|---|---|---|
| ordem dos canais | `apps/web/lib/home/queries.ts:321-334` `getChannelOrderRows` | `id, locale, created_at` | mais `showcase` |
| canais da home e do cabeçalho | `queries.ts:336-364` `getHomeChannels` (usado por `(public)/layout.tsx:81`) | o mais antigo | `showcase` |
| grade de vídeos | `queries.ts:367-412` `getHomeVideos` | `channel_id` + `is_hidden=false` | + `privacy_status='public'` |
| escolha da semana | `queries.ts:415-479` `getWeeklyPick` (fixado e fallback) | idem | + `privacy_status='public'` nas duas queries (um vídeo fixado não listado também some) |
| contagem | `queries.ts:482-499` `getVideoCount` | idem | + `privacy_status='public'` |
| home | `(public)/components/PinboardHome.tsx` | consome os acima | sem mudança |
| página /youtube | `apps/web/src/lib/youtube/queries.ts:10-80` `getYouTubePageData` | `showcaseChannels` + `is_hidden`; lê **todos** os vídeos do site e filtra na memória (teto de 1000 linhas do PostgREST) | lê os canais `showcase` antes e empurra o filtro para a query: `.in('channel_id', shownIds)` e `.eq('privacy_status','public')`; comentários curados com `.eq('youtube_videos.privacy_status','public')` (entram pelo `youtube_videos!inner`) |
| linktree: último vídeo | `apps/web/src/app/go/linktree/_lib/queries.ts:91-114` `getLatestVideo` | **qualquer canal do site**, só `is_hidden`; a página busca uma vez com o `x-locale` e o cliente troca de idioma sem refazer a busca (`go/linktree/page.tsx:22,34`; `linktree-client.tsx:43,64-66`) | `getLatestVideos(siteId): Promise<Record<'pt'\|'en', LatestVideo\|null>>`, uma consulta por canal vitrine (≤ 2, `Promise.all`), com `channel_id` do vitrine + `privacy_status='public'`; `LatestSection` escolhe pelo `locale` do estado. Teste de componente: alternar o idioma troca o vídeo. Muda o que o linktree mostra (hoje mistura canais): avisar o dono. |
| linktree: perfis | `linktree/_lib/queries.ts:116-120` `getSocialProfiles` | todos os handles por `created_at` | só os canais `showcase` (senão o canal PT antigo continua no linktree) |
| linktree: canais | `linktree/_lib/queries.ts:176-191` `getYouTubeChannels` | todos | só `showcase` |
| SEO JSON-LD | `apps/web/lib/seo/identity-profiles.ts:28-29` | **hardcoded** `@bythiagofigueiredo` e `@thiagonfigueiredo` | ler os handles `showcase` do banco ou trocar à mão na troca do PT (ver pergunta 1) |
| hub (código morto?) | `apps/web/src/components/hub/hub-links.tsx:23,31`, `hub-header.tsx:15`, `hub-socials.tsx:7` (Instagram) | **hardcoded** `@bythiagofigueiredo` e `@thiagonfigueiredo` | `HubLinks` não tem importador em `apps/web/src`; **antes de apagar**, confirmar que o diretório `components/hub/` inteiro não tem importador em `apps/web/src`, `apps/web/lib` nem fora (`grep`); se tiver, ler do banco. `identity-profiles.ts` está vivo (`(public)/newsletters/[slug]/page.tsx:114`, `lib/seo/config.ts:3`) |
| CMS, frase da troca de idioma | `apps/web/src/lib/youtube/channel-registry.ts:253-277` (`languageChangeEffect`, `LANGUAGE_CHANGE_LEAD`) | "the oldest"; simula só a troca de `locale` e chama `showcaseChannels(after)` (`:262-264`) | `LanguageChannel` ganha `showcase: boolean`; no `after`, o canal movido vira `{ locale: next, showcase: false }`. Testes: vitrine PT movida para EN → `["PT will show no channel."]` e EN inalterado; canal não vitrine movido → `['The public site does not change.']` |

Nota sobre o "link hardcoded": `@tnfigueiredotv` só aparece num **comentário** (`oauth/[provider]/route.ts:111`). Os links públicos hardcoded são `@thiagonfigueiredo` nos dois arquivos acima. **Pergunta ao dono:** qual destes é o canal PT de hoje, e qual o handle do novo?

Cache: todos os leitores estão em `unstable_cache` com a tag `youtube` e `revalidate: 3600`. **O cron `sync-youtube` já chama `revalidateTag('youtube', { expire: 0 })` no fim de todo modo de canal** (`api/cron/sync-youtube/route.ts:341`), então o cache não soma atraso e nada muda no sync. A action da troca usa `revalidateChannels()` (`channels.ts:51-56`), com `{ expire: 0 }` por consistência com o arquivo (o `updateTag('youtube')` do Next 16 seria o recomendado em Server Action; declarado). A latência real de privacidade é a das rodadas do sync (4.4).

## 4. H1: privacidade em `youtube_videos`

### 4.1 Fonte

O sync já chama `videos.list` (`api-client.ts:108-135`, `part=snippet,contentDetails,statistics`). Pôr `status` no `part` **não custa cota a mais** (1 unidade por chamada, com qualquer `part`). Com a API key:

- público → `status.privacyStatus='public'`; não listado → vem, com `'unlisted'`; privado ou apagado → **não vem**.

### 4.2 Colunas (migration)

- `youtube_videos.privacy_status text null` com check `(privacy_status is null or privacy_status in ('public','unlisted','private'))` e `privacy_checked_at timestamptz null`. Os dois nulos = nunca verificado; nulo com data = verificado e ausente; data velha = verificação velha.
- **Coletar mais do que usa** (mesma chamada, 0 unidade, < 20 B por linha): `embeddable boolean null` (`status.embeddable`; falso quebra o player embutido da home), `upload_status text null` (`status.uploadStatus`) e `live_broadcast_content text null` (`snippet.liveBroadcastContent`; `upcoming` = estreia ainda não tocável). Gravadas pelo mesmo escritor; nenhum leitor as usa agora (fica a nota "candidato a filtro").
- Opcional (M-4 do Phil): `privacy_status` no trigger editorial de `youtube_videos` (`20260922000002`), com `WHEN` de mudança, para ter o histórico de quando um vídeo saiu do ar.

### 4.3 Um só escritor e como grava

- **Um só escritor:** o sync (`sync.ts`). A coleta diária (`meta-step.ts`) continua gravando o histórico em `yt_own_video_meta_daily` e não escreve em `youtube_videos`.
- **Sempre por UPDATE, nunca por upsert** (P-1): em cada lote de 50, **um único** `update public.youtube_videos v set privacy_status=t.privacy_status, privacy_checked_at=now(), embeddable=t.embeddable, upload_status=t.upload_status, live_broadcast_content=t.live_broadcast_content from jsonb_to_recordset(p_rows) as t(youtube_video_id text, privacy_status text, embeddable boolean, upload_status text, live_broadcast_content text) where v.site_id=$1 and v.youtube_video_id=t.youtube_video_id`, via RPC `youtube_videos_privacy_apply(p_site_id, p_rows jsonb)` (mesmo padrão da RPC de vitrine: `security definer`, `search_path=''`; no passo 1 da migration, `revoke execute … from public, anon, authenticated` e `grant execute … to service_role`, porque `anon` marcaria qualquer vídeo como `public` ou `null`). Os tipos explícitos do `jsonb_to_recordset` valem porque, em `values`, coluna toda `null` é inferida como `text` e o UPDATE lançaria "column is of type boolean but expression is of type text" (lote em que todos os ids somem ou em que `embeddable` não veio); chave ausente no jsonb vira `null` com o tipo certo. **Dedupe de ids em `p_rows`** antes da chamada (duplicata faria o UPDATE escolher uma linha ao acaso). `embeddable`, `upload_status` e `live_broadcast_content` variam por vídeo, então um `update … in (…)` por grupo de privacidade gravaria o mesmo valor em todos (dado errado); o `jsonb_to_recordset` os grava certos numa só ida. Para id ausente, os 4 campos vão a `null`. Conta: 1 escrita por lote, 36 vídeos = 1 por rodada, < 1 s. **Não toca `version` nem `updated_at`** (`version` é o lock otimista do CMS, `20260527000004`): senão o editor leva conflito duas vezes por dia.
- Vídeo novo (`sync.ts:97-118`): grava os campos no insert normal. Id novo pedido e ausente da resposta **não vira linha** (`sync.ts:94` só mapeia o que voltou; `title` é NOT NULL). "Ausente → `null`" vale só para linha que já existe.
- Ausente da resposta → `privacy_status=null`, `privacy_checked_at=now()`. Nunca `'private'`.
- **Guarda contra lote vazio (em verde):** o ausente é calculado **por lote**, só depois de um lote respondido com sucesso (`fetchVideoDetails` faz vários lotes e pode lançar no 3º, `api-client.ts:113`). Se um lote de ≥ 5 ids volta com 0 itens, ou se, num canal vitrine com **`n >= 10` ids**, mais de 50% somem numa rodada, é anomalia e **não grava nulos** naquela rodada (grava os ids presentes na resposta; só o ausente é retido). A guarda de percentual **não vale com `n < 10`** (com 4 vídeos e 3 privatizados, bloquear deixaria os 3 `public` visíveis na home, fail aberto): abaixo disso só vale a guarda de lote (≥ 5 com 0 itens) e os nulos são gravados. A guarda **só acumula `anomalias[]` em memória**; o alarme é do 4.7 (nada de `recordCronFailure` no meio da rodada, que o `recordCronSuccess` do fim apagaria). **Base do percentual (R4-1):** `n` e os ausentes descontam os ids já confirmados nulos (`privacy_status` nulo com `privacy_checked_at` preenchido); sem isso, canal com mais de 50% privatizado reabriria a anomalia a cada rodada, para sempre. **Saída da anomalia:** coluna `youtube_channels.privacy_anomaly_since timestamptz null`; na 1ª rodada anômala grava `now()` e não grava nulos; se na rodada seguinte ainda há anomalia (`privacy_anomaly_since` não nulo), o estado é estável (não é blip da API) e a rodada grava os nulos, zera a coluna e **também empurra para `anomalias[]`** (o dono é avisado de que N vídeos saíram do ar; o alarme fecha na rodada limpa seguinte, não na que confirma); rodada sem anomalia também zera. Frase para o dono: "se a API some com a maioria dos vídeos, espero uma rodada para confirmar antes de tirar do ar". A anomalia soma 1 rodada (8 a 11 h) à latência do 4.4, só para canal com ≥ 10 ids e mais de 50% ausentes. Testes: lote de 10 ids com resposta vazia → nenhuma escrita em `privacy_status`; 1 ausente de 10 → aquele vira `null`; canal com 20 ids e 12 ausentes → 1ª rodada não grava, 2ª grava; **4 ids, 3 ausentes → os 3 viram `null` na hora**; **20 ids, 12 já nulos confirmados e 0 novos ausentes → nenhuma anomalia**.
- **Falha da API (cota, 5xx): não grava nada** (`privacy_checked_at` não avança).
- **Resposta à pergunta dos 48 h (Phil): fica o último valor conhecido, com alarme, sem corte automático.** Valor velho é conhecido e tem idade; cortar por idade apagaria a home inteira por causa de uma cota estourada. O fechamento estrito vale para o que nunca foi visto (`null`). Frase para o dono: "vídeo nunca verificado nunca aparece; vídeo verificado continua com o último estado conhecido, e se a verificação parar por 36 h o painel avisa".

### 4.4 Quando roda

- **`refreshPrivacy`** (passo novo): lê os ids de **todos os canais `sync_enabled`** (não só vitrine, para a troca de canal não servir valor velho) em lotes de 50 e grava como em 4.3. Roda no `mode=metrics` (12h e 20h UTC) e no `catchall` (07 UTC), **antes** do `refreshMetrics` e num `try` próprio, de modo que um erro de um não derrube o outro. Custo (estimativa; contagem de canais não medida), com as 3 rodadas por dia (12h, 20h e catchall 07 UTC): hoje ⌈36/50⌉ × 3 = 3 unidades por dia; com 5 canais × 250 vídeos, ⌈250/50⌉ × 5 × 3 = 75 por dia (0,75% de 10.000). Com a unidade repetida do `refreshMetrics` nos vídeos de 30 dias aceita (M-6 do Phil: 1 unidade a mais por rodada, não vale o acoplamento).
- **Vídeo que nasce não listado e vira público** (I3): no `schedule`/`catchall`, depois de calcular `existingIds`, reler também os ids de `videoIds` cuja linha tem `privacy_status is distinct from 'public'` (ler `youtube_video_id, privacy_status` na query de `sync.ts:67-71`; ≤ 50 ids, 1 unidade) e gravar só os campos de privacidade. Teste: linha `unlisted` + API `public` → update com `public`; linha `public` não entra no lote.
- **Janela de postagem (I2, escolhido o conserto (a)):** no `mode=schedule`, o canal com `showcase=true` roda **sempre**, ignorando `isInPostingWindow` (que devolve `false` para `sync_schedules` vazio, `schedule-window.ts:15`; `addYouTubeChannel` grava `[]`, `channels.ts:174`). Custo ~3 unidades por rodada × 48 por dia ≈ 150 por dia por canal vitrine (1,5% de 10.000). Teste de `route`: `showcase=true` + `sync_schedules=[]` em `mode=schedule` chama `syncChannel`; não vitrine com `[]` continua pulado. Sem isso, o vídeo novo do PT novo leva até ~24 h (catchall das 07 UTC), não 30 min.
- **Latência de privacidade que o dono aceita:** vídeo não listado depois de público sai da home em até 8 a 16 h (rodadas de 12h e 20h UTC). Para reduzir, o `refreshPrivacy` também entra no `catchall` (07 UTC): 3 rodadas por dia, até 8 a 13 h (até ~24 h no caso raro da anomalia do 4.3). **Recomendação: incluir no `catchall`** (a conta de 3 unidades por dia hoje e 75 no cenário de 5 canais acima já o inclui).

### 4.5 Conserto do `refreshMetrics` (Tarefa 0)

`refreshMetrics` (`sync.ts:175-185`) faz upsert só com `site_id, channel_id, youtube_video_id, view_count, like_count, comment_count`; `title` e `published_at` são NOT NULL sem default (`20260507000001_schema.sql:1907-1919`), e o NOT NULL é conferido antes do `ON CONFLICT`. Trocar por `update … where site_id=… and youtube_video_id=…` (um por vídeo, ou por grupo). É a **Tarefa 0**, antes de tudo (0.1). Teste de integração com `HAS_LOCAL_DB`: `refreshMetrics` e `refreshPrivacy` numa linha existente não lançam e `title` não muda.

### 4.6 Troca de canal e canal novo

A action da troca dispara **só** `sync-youtube?mode=metrics&channelId=<id>` em segundo plano (o route aceita `channelId`, `route.ts:51`), como `addYouTubeChannel` já faz (`channels.ts:197-202`); a rota já roda o `refreshPrivacy` do canal e invalida a tag no fim. Sem chamada direta a `refreshPrivacy` na action (duplicaria 1 unidade e o lock `sync-youtube-metrics-<id>` poderia colidir com a rodada das 12h/20h). Sem isso, um canal cadastrado sem coleta tem vídeos `null`, o CMS mostra "0 vídeos públicos" e a home PT fica vazia até a próxima rodada.

### 4.7 Alarme (`cron_health`)

Chave própria `youtube-privacy` (não mascara o `sync-youtube`). **Função `evaluatePrivacyAlarm(supabase, anomalias)`**, fora do caminho que falha:

- **Onde roda:** num `finally` do `mode=metrics` (cobre `YouTubeQuotaError`, que hoje sai por `return` no meio do laço, `route.ts:325-331`) **e** no `catchall` (07 UTC), que cobre o `metrics` que nem disparou (a condição (iii) é justo o caso em que ele não rodou). A chamada é `try { await evaluatePrivacyAlarm(...) } catch (e) { Sentry.captureException(e) }` dentro do `finally`: se o alarme lançar (banco fora), a exceção não mascara o `YouTubeQuotaError` nem o `return` da rodada, e a rota não responde 500 por causa do alarme. **Só quando `channelId` é nulo**: a rodada de 1 canal (disparo da troca, 4.6) não avalia nem grava `recordCronSuccess('youtube-privacy')`, para não fechar o alarme de outro canal.
- **Sucesso só se tudo limpo:** `recordCronSuccess` só se `anomalias.length === 0` e (i), (ii), (iii), (v) falsos para todos os canais vitrine; senão `recordCronFailure('youtube-privacy', <motivo>, 'critical')`. A guarda de 4.3 só acumula `anomalias[]`; não grava falha por conta própria.
- **Condições, por canal vitrine:** (i) há vídeo `is_hidden=false` e **nenhum com `privacy_status` conhecido** (0 `public` e 0 `unlisted`, tudo `null`): aí o que se sabe é nada. Vitrine só com `unlisted` e 0 `public` é a home vazia certa (o CMS já avisa, seção 5) e **não** dispara (senão seria alarme eterno num PT novo todo não listado). (ii) há vídeo com `privacy_checked_at is null` e `v.created_at < now() - interval '24 hours'` (vale para canal novo; sem data de deploy). (iii) `min(privacy_checked_at)` > 36 h (3 rodadas perdidas). (iv) canal vitrine com `sync_enabled=false` (nunca atualiza; N-7). (v) canal vitrine com `privacy_anomaly_since is not null`: falha crítica "anomalia de privacidade aguardando confirmação". O `anomalias[]` vive em memória; sem (v), um `catchall` ou um `metrics` em que o `refreshPrivacy` lançou chegaria com `anomalias=[]` e fecharia o alarme com o vídeo privado ainda `public` na home.
- **EN vazio não é alarme** (0 vídeos é o "coming soon" certo; (i) exige haver vídeo). Fecha sozinho quando a condição some. Quem recebe: o mesmo canal do `cron_health` crítico de hoje.
- **Testes:** fixture com vitrine sem vídeo de privacidade conhecida → falha; com 1 `public` → sucesso; vitrine só `unlisted` → sem alarme; vitrine sem nenhum vídeo → sucesso; rodada com lote vazio → a falha **permanece** depois do passo final; rodada que lança `YouTubeQuotaError` com `min(privacy_checked_at)` > 36 h → falha registrada; rodada com `channelId` não chama `recordCronSuccess('youtube-privacy')`; canal vitrine com `sync_enabled=false` → falha; **`catchall` com `anomalias=[]` e `privacy_anomaly_since` não nulo → a falha permanece**; **`evaluatePrivacyAlarm` lança + rodada com `YouTubeQuotaError` → a resposta da rota continua a de cota e o Sentry recebe a exceção do alarme**; rodada que confirma e grava os nulos → entra em `anomalias[]` (alarme não fecha nela).

### 4.8 Leitura

Os leitores públicos filtram `.eq('privacy_status', 'public')`. `null`, `unlisted` e `private` ficam de fora.

### 4.9 Backfill (na migration, idempotente)

- **Privacidade** (M3 do Yannis + P-3 do Phil): `with ult as (select distinct on (site_id, youtube_video_id) site_id, youtube_video_id, privacy_status, captured_at from yt_own_video_meta_daily order by site_id, youtube_video_id, day_pt desc, captured_at desc) update youtube_videos v set privacy_status = ult.privacy_status, privacy_checked_at = ult.captured_at from ult where v.site_id = ult.site_id and v.youtube_video_id = ult.youtube_video_id and ult.privacy_status in ('public','unlisted') and (v.privacy_checked_at is null or ult.captured_at > v.privacy_checked_at)`. O `distinct on` roda sobre **todas** as linhas (sem filtro) e o filtro `('public','unlisted')` fica no `update`: se a última linha da coleta é `private` e uma antiga é `public`, vence a última e o vídeo não é promovido a `public` (fica como estava, nulo; com o filtro dentro do CTE, a antiga ressuscitaria como `public`). Privado entra como `null` (regra de 4.3: nunca `'private'` gravado pelo sync). Join por `(site_id, youtube_video_id)` (unicidade de `youtube_videos`, `schema.sql:2508`). Rodada de novo depois do Commit A, não sobrescreve valor fresco do sync.
- **Vitrine:** `update … set showcase = true where id in (select id from (select id, site_id, locale, row_number() over (partition by site_id, locale order by date_trunc('milliseconds', created_at) nulls last, id) rn from public.youtube_channels) x where rn = 1) and not exists (select 1 from public.youtube_channels c2 where c2.site_id = youtube_channels.site_id and c2.locale = youtube_channels.locale and c2.showcase)`. O `date_trunc('milliseconds')` alinha o desempate com o JS (`showcase.ts` compara em milissegundos). Rodada de novo depois de o dono escolher outro canal, não liga o "mais antigo" nem estoura 23505.
- O que ficar nulo (canal sem coleta) é preenchido pelo `refreshPrivacy` (4.4), disparado uma vez antes do Commit B.

## 5. Tela mínima do CMS (texto, sem mockup)

Onde: o painel de canais em CMS → YouTube (`apps/web/src/app/cms/(authed)/youtube/dashboard-connected.tsx`), que já tem o diálogo de troca de idioma. Mockup e aprovação antes do código (regra "Visual antes do código").

- Um bloco **"Canal no site público"** com uma linha por idioma do site (EN, PT):
  - `EN · @bythiagofigueiredo` (nome, foto, inscritos, nº de vídeos públicos) e o botão **Trocar**;
  - `PT · nenhum canal escolhido: a home em português fica sem vídeos`, em cor de aviso, com o botão **Escolher**.
- **Trocar/Escolher** abre uma lista dos canais cadastrados **daquele idioma** e mais a opção "Nenhum". Cada canal mostra se o OAuth está conectado (só informa, não bloqueia; o sync não depende dele) e quantos vídeos públicos tem. O canal com 0 vídeo público leva o aviso "a home em PT vai ficar vazia até o primeiro vídeo público".
- Confirmação em uma frase: "A home em português passa a mostrar @novo no lugar de @antigo. Os vídeos de @antigo saem do site, mas continuam no CMS." Botões: confirmar e cancelar.
- Quem pode: **administrar** o site (a action tem guard `denyUnlessSiteAdmin`; a pergunta 3 fica como confirmação do dono, ver Pendente).
- Se o canal vitrine não tem janela de postagem, não há aviso (o `schedule` o sincroniza sempre, 4.4).
- Canal vitrine com sincronização desligada (`sync_enabled=false`): aviso em cor de aviso, "canal vitrine com sincronização desligada: os vídeos não são atualizados" (a mesma condição (iv) do alarme, 4.7).
- Sem canal daquele idioma cadastrado: "Nenhum canal em PT. Adicione um canal" com o link para o "adicionar canal".

## 6. Migrations e ordem de entrega

Regras: `npm run db:new <nome>` (nunca à mão); `drop … if exists` antes de `create`; RPC SECURITY DEFINER com `search_path=''`; **código em staging só depois da migration em prod**. Entre a migration e o Commit B, **não mudar o idioma de canal** (o código velho não limpa `showcase` e daria 23505 cru; M-3).

0. **Tarefa 0 (4.5):** `refreshMetrics` por UPDATE. Independe da migration; vai primeiro.
1. `npm run db:new home_vitrine_por_idioma_e_privacidade`, uma migration:
   - `alter table youtube_channels add column if not exists showcase boolean not null default false;`, backfill da vitrine (4.9), `create unique index if not exists youtube_channels_showcase_per_locale on youtube_channels (site_id, locale) where showcase;`
   - os dois triggers nomeados de `youtube_channels` (seção 2) e a coluna `privacy_anomaly_since timestamptz null` (4.3);
   - `alter table youtube_videos add column if not exists` das colunas de 4.2, o check (`drop constraint if exists` antes) e o backfill de privacidade (4.9);
   - índice `youtube_videos_public_by_channel (channel_id, published_at desc) where privacy_status = 'public' and not is_hidden` (barato; **não vendido como ganho**: com 36 linhas `idx_youtube_videos_channel` já basta);
   - RPC `youtube_showcase_set` (seção 2: service_role só, lock, audit) e RPC `youtube_videos_privacy_apply` (4.3: `revoke execute … from public, anon, authenticated`, `grant … to service_role`);
   - regenerar `apps/web/src/types/database.types.ts`.
   - Teste da migration: `db:reset` e depois aplicar o arquivo de novo com `psql -f`; as contagens não mudam.
2. `npm run db:push:prod`.
3. **Commit A (só escritor):** `status` no `part`, gravação por UPDATE, guarda de lote vazio, releitura de não públicos, vitrine fora da janela, `refreshPrivacy` (4.3 e 4.4), alarme `youtube-privacy`. Os leitores ainda não filtram. Deploy. Depois, **conferência C-2** (consulta da seção 11), com o `.sh` preparado (M9): `curl` com `Authorization: Bearer $CRON_SECRET` lido de `.env.local` para `sync-youtube?mode=metrics`, mais a consulta. Esperado: `nunca_vistos = 0` e `mais_velho >= <data/hora do disparo do .sh>` em todo canal com vídeo, e `antigos_1h = 0` (nenhum `privacy_checked_at` com mais de 1 h, consulta rodada até ~30 min depois do `.sh`, só canais `sync_enabled`; o backfill grava a data antiga da coleta, então `nunca_vistos = 0` sozinho já é verdade antes do Commit A e **não prova** que o `refreshPrivacy` rodou); PT com `total = 36` e `publicos = 35` (se só o Elton 0001 for não listado); **EN `total = 0` está certo** (não é falha); `KPn2fK55x-8 = unlisted` com data de hoje. A conferência é a C-2, não "≥ 1 público por vitrine" (o EN nunca passaria).
4. **Commit B (leitores) + 2ª migration, no mesmo passo** (só depois de a C-2 passar):
   - `showcase.ts` lendo a flag, filtro `privacy_status='public'` em todos os leitores da seção 3, guarda de erro, `/youtube` com filtro na query, linktree por idioma, frase do CMS;
   - 2ª migration (RLS anon, P-5 e M8): `drop policy if exists youtube_videos_public_read …; create policy … using (public.site_visible(site_id) and is_hidden = false and privacy_status = 'public')` e `youtube_curated_comments_public_read` acrescida de `exists (select 1 from public.youtube_videos v where v.id = video_id and v.privacy_status = 'public' and not v.is_hidden)`. Todos os leitores públicos usam o service client (conferido em `lib/home`, `src/lib/youtube/queries.ts`, `go/linktree`), e o CMS tem `staff_read_all`. Aplicar essa migration depois do deploy do B. Conferência C-5 (anon não vê o `unlisted`).
5. **Commit C (tela):** o bloco da seção 5, depois do mockup aprovado.

Por que separar A de B: os leitores com filtro antes de a coluna estar preenchida apagam a home inteira, e esse modo de falha é verde (sem erro, sem vídeo).

## 7. Critérios de aceite (testáveis)

Unitários (Vitest, `showcase.ts` e o mapeamento do sync):

1. `showcaseChannels` devolve só as linhas com `showcase=true`, uma por idioma, em ordem de locale. Com zero linhas marcadas num idioma, esse idioma não aparece (não volta para "o mais antigo").
2. O parse de `fetchVideoDetails` lê `status.privacyStatus` (e `embeddable`, `uploadStatus`, `liveBroadcastContent`). **Caso 2a, linha que já existe** (`refreshPrivacy` e releitura): id ausente da resposta vira `privacy_status=null` com `privacy_checked_at` preenchido. **Caso 2b, id novo** (`schedule`): ausente da resposta não vira linha.
3. Falha da API em `refreshPrivacy` não grava nada em `privacy_status`. Lote de ≥ 5 ids com 0 itens não grava nulos e registra falha `youtube-privacy`.
3a. Releitura (I3): linha `unlisted` + API `public` → vira `public`; linha `public` não entra no lote.
3b. `route` em `mode=schedule`: canal `showcase=true` com `sync_schedules=[]` chama `syncChannel`; não vitrine com `[]` é pulado.
3c. `languageChangeEffect`: vitrine PT movida para EN → `["PT will show no channel."]`; canal não vitrine → `['The public site does not change.']`.
3d. Leitor com erro do banco → `Sentry.captureMessage` e retorno vazio; duas chamadas seguidas → 2 consultas ao banco (o vazio não foi cacheado).
3e. Linktree: alternar o idioma na página troca o vídeo (`getLatestVideos`).

Integração (`HAS_LOCAL_DB=1`, `describe.skipIf(skipIfNoLocalDb())`):

4. O índice parcial recusa dois canais `showcase` no mesmo (site, idioma). A RPC troca sem violar o índice e recusa canal de outro site e canal de outro idioma. **`anon` e `authenticated` levam `permission denied` (42501) no `execute`.** **`anon` e `authenticated` também levam 42501 em `youtube_videos_privacy_apply`; `p_site_id` de outro site não grava em linha do site certo.** Duas chamadas concorrentes deixam exatamente um canal marcado; duas chamadas seguidas com canais diferentes, o último vence.
4a. Um editor autenticado faz `update youtube_channels set showcase=true` pela API e recebe erro (trigger); faz `insert … showcase=true` num idioma sem vitrine e recebe erro; **muda o `locale` de um canal vitrine pela API → sucesso e `showcase=false`** (a ordem `a_`/`b_` dos triggers); **`update youtube_channels set niche = …, locale = <o mesmo>` num canal vitrine mantém `showcase = true`; mudar o locale zera**; a RPC (dono `postgres`) continua passando.
5. Backfill: depois da migration, cada (site, idioma) tem exatamente o canal que a regra antiga escolhia, **inclusive com dois canais criados no mesmo milissegundo**. Rodar a migration duas vezes (psql -f) não muda as contagens; rodar de novo depois de trocar a vitrine não liga o "mais antigo"; rodar de novo depois de o sync gravar `unlisted` não o sobrescreve; **fixture com `public` em D-3 e `private` em D-1 na coleta → o vídeo não é promovido a `public`**.
5a. `refreshMetrics` e `refreshPrivacy` numa linha existente não lançam e `title` não muda (Tarefa 0).
5b. Com o cliente `anon`, um vídeo `unlisted` volta 0 linhas (2ª migration).

Casos (fixtures relativos ao "agora", sem ano fixo):

6. **Canal sem vídeo:** PT vitrine com 0 vídeos → `getHomeVideos('pt-BR')=[]`, `getWeeklyPick=null`, `getVideoCount=0`. A seção some sem erro, e o CMS mostra o aviso.
7. **Canal desconectado** (OAuth revogado, `collection_status='reautorizar'`): a vitrine continua mostrando os vídeos públicos (o sync usa a API key). O CMS mostra "OAuth desconectado" só como informação.
8. **Troca de canal com vídeos antigos:** com o PT trocado de A para B, nenhum vídeo de A aparece em home, /youtube, linktree ou escolha da semana, nem um vídeo de A **fixado** (`pinned_until` no futuro). Os vídeos de A continuam no CMS. Os perfis do linktree mostram B, não A.
9. **privacy_status nulo:** um vídeo com `null` não aparece em nenhum leitor público, nem fixado. Um vídeo novo do canal PT novo aparece depois de um sync, sem esperar a coleta diária (até 30 min, porque o vitrine ignora a janela; conferência real pós-deploy na C-6).
10. **Não listado:** `KPn2fK55x-8` (`unlisted`) some da home PT (destaque e grade) e da contagem.
11. **Canal removido** (`youtube_channel_remove`) que era vitrine: o idioma fica sem canal, sem erro.
12. **Canal vitrine muda de idioma:** o diálogo avisa, e depois da troca o idioma antigo fica sem vitrine e o novo não ganha dois.
13. **Troca para canal com privacidade velha (14):** trocar para um canal com um vídeo `privacy_checked_at` de 7 dias atrás e `public` no banco, mas não listado na API (mock); depois da troca, o vídeo não aparece.
15. **Escolher canal com vídeos `null`:** depois do disparo da troca, os públicos aparecem.
16. **Alarme (4.7):** vitrine com vídeos e privacidade toda `null`, ou vídeo `null` com `created_at` > 24 h, ou `min(privacy_checked_at)` > 36 h, ou vitrine com `sync_enabled=false` → `youtube-privacy` falha; EN com 0 vídeos → sem alarme; **vitrine só `unlisted` → sem alarme**; falha sobrevive ao passo final e ao `YouTubeQuotaError`; rodada com `channelId` não fecha o alarme; `catchall` com `anomalias=[]` e `privacy_anomaly_since` não nulo → falha permanece; exceção do alarme não mascara o `YouTubeQuotaError`.
16a. **Escrita por vídeo (4.3):** lote com 3 vídeos de `embeddable`/`upload_status`/`live_broadcast_content` diferentes → cada linha recebe o seu valor; 1 escrita por lote; **lote com todos os ids ausentes (4 campos `null`) e lote sem `embeddable` em nenhum item → sem erro de tipo; ids duplicados em `p_rows` → uma linha só.**
17. Env/flag: nenhum. O filtro não tem chave de desligar (falha fechada é o requisito).

## 8. Pendente do dono

Nenhuma trava o plano; cada uma tem o padrão que vale se o dono não responder. O comando de cada uma vai junto quando eu pedir (regra "Pendência do dono vem com o comando").

1. **Handle do PT de hoje e do novo.** Qual é o canal PT atual (`@thiagonfigueiredo`, hardcoded no público, ou `@tnfigueiredotv`, só no comentário do OAuth) e qual é o novo? O JSON-LD de `identity-profiles.ts` lê do banco ou é trocado à mão? Padrão: ler do banco.
2. **App OAuth no GCP: Testing ou Production?** Em Testing, o e-mail novo entra como usuário de teste e o token expira em 7 dias.
3. **O canal PT antigo continua cadastrado (coleta e histórico) ou será removido depois da troca?** Padrão: continua cadastrado, sem vitrine.
4. Quem troca a vitrine: **administrar** (recomendado e já escrito na spec) ou editar?
5. No idioma sem vitrine, o link do canal no cabeçalho vai para o canal do outro idioma (hoje) ou some? Padrão: o do outro idioma.
6. **Latência aceita:** um vídeo que vira não listado sai da home em até 8 a 13 h (3 rodadas por dia, com o `catchall`); se a API devolver sumiço em massa (canal com ≥ 10 vídeos e mais de 50% ausentes), a confirmação soma mais 1 rodada (até ~24 h). Aceita?
7. **Aviso ao dono antes do Commit B:** o linktree passa a mostrar o vídeo do idioma da página, e só de canal vitrine (hoje mistura canais).

## 9. Riscos

- **Home vazia em verde:** filtro ligado antes da coluna preenchida, ou `refreshPrivacy` que nunca rodou, ou API que devolve lote vazio. Mitigação: A → conferir C-2 → B, guarda de lote vazio (4.3), alarme `youtube-privacy` fora do job que falha (4.7) e erro de leitor no Sentry sem cachear o vazio (3).
- **`metrics` quebra quando o PT novo publicar** (0.1): Tarefa 0.
- **Cota da API key:** `refreshPrivacy` em todos os canais, 3 rodadas por dia: 3 unidades hoje e ≈ 75 no cenário de 5 canais × 250 vídeos (estimativa), mais ~150 por dia por canal vitrine no `schedule` sem janela, contra 10.000 por dia; divide a cota com `competitors` (a cada 20 min), cujo uso diário **não foi medido** (C-3).
- **Privado e apagado são indistinguíveis** pela API key; os dois viram `null`, o fechado certo.
- **Latência de privacidade** de 8 a 13 h (4.4). O cache não soma atraso (o sync já invalida a tag).
- **Mistura de canais no linktree já existe hoje.** Esta spec corrige e muda o que ele mostra.
- **Tempo de função:** 1 a 5 chamadas de ~0,3 s + 1 escrita por lote (`jsonb_to_recordset`), < 5 s dentro de `maxDuration = 300` (`route.ts:21`).
- **Crescimento:** ~200 linhas de vídeo por ano; colunas novas somam < 10 KB por ano; churn de UPDATE (~72 versões de tupla por dia) irrelevante.
- **Escrita direta pela API REST** por editor: coberta pelos triggers (seção 2).
- Não verificado: se `playlistItems.list` com API key lista vídeo não listado do próprio canal (não muda o desenho; a revisão periódica cobre); formato real do `handle` gravado (com ou sem `@`; `linktree/_lib/queries.ts:131` monta `youtube.com/@${handle}`, `build-sections.ts:65` tira o `@`, a home usa `youtube.com/${handle}`: conferir ao mexer nos perfis do linktree); se `components/hub/*` tem importador fora de `apps/web/src` e `apps/web/lib`.

## 10. Achado → onde foi tratado

Divergências entre Phil e Yannis: onde divergiram, valeu o mais seguro.

| Achado | Onde | Nota |
|---|---|---|
| P-1 (`refreshMetrics` upsert falha) | 0.1, 4.3, 4.5, 6 passo 0, 7 (5a) | C-1 em produção: não falha hoje, **latente**; Tarefa 0 no topo |
| P-2 / I1 (RPC) | 2, 7 (4) | iguais: service_role só, lock, guard na action |
| P-3 (backfills idempotentes) | 4.9, 6, 7 (5) | |
| P-4 / M2 (escrita direta) | 2, 7 (4a) | divergência: Phil trigger em `showcase`, Yannis trigger em `locale` + revoke de coluna; fiz **os dois triggers** e descartei o revoke (sem efeito com grant de tabela) |
| P-5 / M8 (RLS anon) | 6 passo 4, 7 (5b) | 2ª migration junto do B; Yannis deixava como dívida, valeu o mais seguro (Phil) |
| P-6 / I6 (troca com valor velho) | 4.4, 4.6, 7 (14, 15) | iguais |
| P-7 (números errados) / I9 (cache) | 3 (Cache), 4.4, 9 | afirmação falsa removida |
| I2 (janela de postagem) | 4.4, 7 (3b) | Phil só documentava e avisava; fiz o conserto (a) do Yannis (vitrine sempre roda) |
| P-8 (conferência e alarme com EN vazio) / I7 | 4.7, 6 passo 3, 7 (16) | chave `youtube-privacy` (Phil), não `sync-youtube-vitrine` (Yannis), para não mascarar o sync |
| P-9 (erro vira vazio) | 3 | |
| P-10 (campos gratuitos) | 4.2 | |
| I3 (vídeo nasce não listado) | 4.4, 7 (3a) | |
| I4 (lote vazio) | 4.3, 7 (3) | |
| I5 (linktree por idioma) | 3, 7 (3e) | |
| I8 (frase do CMS) | 3, 7 (3c) | |
| M1 Yannis / lock da RPC | 2 | junto de P-2 |
| M3 Yannis / P-3 (join) | 4.9 | `day_pt desc, captured_at desc` e condição de `captured_at` do Phil |
| M4 Yannis (`byRegistration`) | 3 | |
| M5 Yannis (hub hardcoded) | 3 | |
| M6 Yannis (`/youtube` sem filtro de canal) | 3 | |
| M7 Yannis (AC2) | 7 (2) | |
| M9 Yannis (conferência com `.sh`) | 6 passo 3 | o `.sh` é do plano |
| M-1 Phil (desempate ms) | 4.9, 7 (5) | |
| M-2 Phil (índice) | 6 passo 1 | mantido, sem vender como ganho |
| M-3 Phil (idioma entre migration e B) | 6 | |
| M-4 Phil (auditoria) | 2 (audit_log na RPC), 4.2 (opcional) | |
| M-5 Phil (`version`) | 4.3 | |
| M-6 Phil (unidade duplicada) | 4.4 | aceito: 1 unidade a mais |
| Pergunta dos 48 h | 4.3 | último valor conhecido, com alarme (Phil) |
| N-1 / N2 (alarme no job que falha; se desliga sozinho) | 4.7, 4.3, 7 (16) | iguais: `evaluatePrivacyAlarm` em `finally` do metrics e no catchall, só sem `channelId`; guarda só acumula `anomalias[]`; sucesso só com tudo limpo |
| N-2 / N3 (condição (i) eterna; (ii) sem data) | 4.7, 7 (16) | (i) = nada conhecido (só `unlisted` não alarma); (ii) por `created_at` (sem constante de deploy) |
| N-3 / N4 (trigger só em UPDATE; ordem; invoker) | 2, 6 passo 1, 7 (4a) | iguais: `before insert or update of showcase` (b_) e `before update of locale` (a_), nomeados, `security invoker` |
| N-4 (UPDATE por grupo não grava campos por vídeo) | 4.3, 7 (16a) | `update … from jsonb_to_recordset(p_rows)` por lote via RPC `service_role` |
| N-5 (C-2 passa sem o sync; backfill `private`) | 6 passo 3, 4.9, 11 (C-2) | `mais_velho` ≥ hora do `.sh` e `antigos_1h=0`; backfill só `public`/`unlisted` |
| N-6 / N5 (guarda de lote falha aberto com n pequeno) | 4.3, 7 (3) | percentual só com `n >= 10`; saída da anomalia por `privacy_anomaly_since` (2ª rodada grava) |
| N-7 (canal vitrine com `sync_enabled=false`) | 4.7 (iv), 5, 7 (16) | |
| N-8 / N1 (erro vira vazio cacheado) | 3, 7 (3d) | `throw` dentro do `unstable_cache`, wrapper captura e retorna vazio |
| N-9 (custo 2 vs 3 unidades) | 4.4, 9 | uniformizado em 3 rodadas |
| N-10 (disparo duplicado na troca) | 4.6, 2 | só o disparo da rota; sem chamada direta |
| N-11 (caso 9 sem prova real) | 7 (9), 11 (C-6) | conferência real pós-deploy |
| Phil R3-1 (alarme se fecha com a coluna suja) | 4.7 (v), 4.3, 7 (16) | condição (v) por `privacy_anomaly_since`; a rodada que confirma entra em `anomalias[]` |
| Phil R3-2 / Yannis R3-3 (`values` com coluna nula; jsonb) | 4.3, 7 (16a) | `jsonb_to_recordset` com tipos explícitos e dedupe de ids; escrito uma vez |
| Phil R3-3 (RPC de privacidade sem teste de permissão) | 4.3, 6 passo 1, 7 (4) | `revoke`/`grant service_role`; 42501 para `anon` e `authenticated` |
| Phil R3-4 (backfill ressuscita vídeo privado) | 4.9, 7 (5) | `distinct on` sem filtro; filtro no `update` |
| Phil R3-5 (C-2/C-4 com `sync_enabled=false`) | 11, 6 passo 3 | `where c.sync_enabled`; janela de ~30 min no `.sh` |
| Phil R3-6 / Yannis R3-2 (`finally` mascara o erro) | 4.7, 7 (16) | try/catch + `Sentry.captureException`; escrito uma vez |
| Phil R3-7 (latência da anomalia) | 4.3, 4.4, 8 (6) | +1 rodada dita na frase do dono |
| Phil R3-8 (grava ids presentes na anomalia) | 4.3 | grava os presentes; só o ausente é retido |
| Yannis R3-1 (trigger `a_` zera vitrine sem mudar idioma) | 2, 7 (4a) | `is distinct from` no corpo; teste com mesmo locale |
| Phil R4-1 (alarme eterno em anomalia persistente) | 4.3, 7 | base do percentual desconta ids já confirmados nulos; teste 20 ids/12 nulos |
| Phil R4-2 / Yannis r4 (`values` velho; "fica null") | 4.9, 7 (5), 9, 10 | `jsonb_to_recordset`; "não é promovido a `public`" |
| Yannis dívida (Sentry por requisição; wrapper só erro de consulta) | 3 | declarada com gatilho |

## 11. Consultas de conferência (o dono roda no SQL Editor de produção, só leitura)

- **C-1:** feita (0.1).
- **C-2 (depois do Commit A e da 1ª rodada de metrics; esperado `nunca_vistos=0`, `antigos_1h=0` e `mais_velho` ≥ hora do disparo do `.sh`; só canais `sync_enabled`, o `refreshPrivacy` não toca os outros; `antigos_1h=0` só vale se a consulta rodar até ~30 min depois do `.sh`, e o `.sh` escreve isso):** `select c.locale, c.handle, c.showcase, count(v.*) total, count(*) filter (where v.privacy_status='public') publicos, count(*) filter (where v.privacy_status is null) nulos, count(*) filter (where v.privacy_checked_at is null) nunca_vistos, count(*) filter (where v.privacy_checked_at < now() - interval '1 hour') antigos_1h, min(v.privacy_checked_at) mais_velho from youtube_channels c left join youtube_videos v on v.channel_id=c.id where c.sync_enabled group by 1,2,3 order by 1,2;` e `select privacy_status, privacy_checked_at from youtube_videos where youtube_video_id='KPn2fK55x-8';`
- **C-3 (cota por dia):** `select date_trunc('day', started_at) dia, sum(quota_used) from youtube_sync_log where started_at > now() - interval '7 days' group by 1 order by 1;` (somar à mão o `competitors`).
- **C-4 (D+1 depois do B):** a C-2 de novo (com `where c.sync_enabled`) com `mais_velho` < 14 h e a chave `youtube-privacy` em sucesso no `cron_health`; uma rodada com `channelId` não altera o estado do alarme.
- **C-5 (depois da 2ª migration):** `curl "$SUPABASE_URL/rest/v1/youtube_videos?youtube_video_id=eq.KPn2fK55x-8&select=id" -H "apikey: $ANON"` devolve `[]`.
- **C-6 (D+1 do B, N-11):** publicar ou estrear um vídeo no canal PT novo e medir quanto leva para aparecer na home (esperado ≤ 30 min pelo `schedule` da vitrine; ≤ 1 h com o cache).
