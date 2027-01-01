# Observatório: exportar, pausar e remover um canal de concorrente (runbook)

Plano: `docs/superpowers/plans/2026-10-13-a5-e10-export-pausa-e-sinal-de-limite-plan.md` (E10). Comando: `npx tsx scripts/obs-arquivo.ts <comando>`, na raiz do repositório.
Estado do código em 14/10/2026: o comando, o export, a conferência e a remoção por comando existem; a **migration MG6 foi aplicada em produção em 14/10/2026 (16:15 UTC)**. Num banco sem ela (um banco novo, por exemplo), todo comando que fala com o banco para com a frase de `schema_ausente` (seção 4) e nada é feito.

## 1. Regras de processo

- **Escrita no NAS e confirmação da cópia são do dono, sem exceção.** Nenhum agente roda `ssh`, `scp`, `rsync`, `confirmar-nas` nem `remover` em produção. O agente prepara os comandos, curtos, um por linha (`comandos-nas` só imprime), e o dono cola.
- `confirmar-nas` e `remover` só rodam num terminal de verdade e pedem o nome da exportação digitado.
- **Variável `OBS_ARQUIVO_DB_URL`** (de terminal do dono, não da Vercel): URL de conexão ao Postgres de produção, com a senha do chaveiro. O comando nunca lê `apps/web/.env.local` (ele aponta para produção) e nunca imprime a URL. Exportar no terminal: `export OBS_ARQUIVO_DB_URL='postgresql://...'`.
  - **Qual endereço:** o comando precisa de sessão fixa (cursor, `set local`). A conexão direta do Supabase pode ser só IPv6 no plano gratuito (**não medido**). Se a rede do dono não alcançar, usar o endereço do pooler em **modo sessão (porta 5432)**, nunca o modo transação (porta 6543), que quebra o cursor. O ensaio (item 82) anota qual funcionou: ______.
- Pasta local do export: `~/Workspace/arquivo-observatorio/<exportação>/` (`--pasta` troca).

## 2. Antes de qualquer pausa

- **Não pausar nenhum canal antes da conferência `e10-d0`.** O comando `pausar` existe assim que a MG6 é aplicada, mas o código antigo não respeita a pausa (a trava antiga não tem a condição) e as provas já tiram o canal.
- Antes de reverter o código para um anterior, **despausar todos** os canais (`estado` lista os pausados).
- **Pausar por engano custa prova.** Mesmo uma pausa de um minuto deixa o canal 7 dias fora da prova de comentários, 3 dias fora da de série e 26 horas fora da horária depois de despausar. A cauda é fixa de propósito.

## 3. Os comandos, na ordem

Um canal por vez. `<canal>` é o uuid do canal em `competitor_channels`; `<e-mail>` é o e-mail do administrador do site.

1. `npx tsx scripts/obs-arquivo.ts estado`  (o que está pausado, exportado, pendente; o sinal de tamanho do banco)
2. `npx tsx scripts/obs-arquivo.ts pausar --canal <canal> --por <e-mail>`
3. Esperar **6 minutos** (o banco recusa exportar antes: `pausa_recente`).
4. `npx tsx scripts/obs-arquivo.ts exportar --canal <canal>`  (nome padrão `canal-<8 primeiros caracteres do id>-<AAAA-MM-DD>`; `--lote` troca)
5. `npx tsx scripts/obs-arquivo.ts conferir --canal <canal> --lote <exportação>`
6. `npx tsx scripts/obs-arquivo.ts comandos-nas --lote <exportação> --destino <usuario@host:/caminho>`  (só imprime; cola os dois comandos impressos, um por linha, e confere o `sha256sum -c` no NAS)
7. `npx tsx scripts/obs-arquivo.ts confirmar-nas --canal <canal> --lote <exportação> --por <e-mail>`  (pede o nome digitado)
8. `npx tsx scripts/obs-arquivo.ts remover --canal <canal> --por <e-mail>`  (pede o nome digitado; recontagem de todas as tabelas contra o arquivo dentro da mesma transação que apaga; **o comando não fala com o Blob**: a tarefa diária `tamanho_do_banco` apaga as miniaturas pendentes, até 200 por dia, e a seção 8 diz como acompanhar)

Pelo botão "Remover canal" do CMS: a mesma função do banco, com as mesmas recusas (a exportação conferida e confirmada no NAS é exigida igual). **Antes da 1ª remoção pelo CMS**, a conferência `e10-cms-1` (`explain (analyze, buffers) select count(*) from public.obs_archive_channel_counts('<uuid do maior canal>');` abaixo de 1,5 s). Acima disso, remover só pelo comando. Medido em 14/10 (C10): o papel da API tem teto de 8 s (`lock_timeout` e `statement_timeout`); a remoção por comando tem teto de 10 minutos declarado por ele. Pelo CMS, espera de trava ou de instrução acima do teto devolve `demorou_demais` (nada foi apagado). A 1ª remoção, por qualquer caminho, é cronometrada e anotada na seção 10. No CMS a ação gasta no máximo ~15 s apagando miniaturas do Blob depois do commit; o que não coube fica em `blob_urls_pending` e a tarefa diária termina (seção 8). A tela diz que removeu mesmo com miniaturas pendentes.

## 4. O que cada recusa quer dizer

A frase vem do catálogo (`arquivo/codigos.ts`); a mensagem do banco nunca aparece.

| Código | O que fazer |
|---|---|
| `nao_pausado` | pausar antes de exportar |
| `pausa_recente` | esperar os 6 minutos |
| `forja_em_andamento` | esperar a leitura da forja terminar e exportar de novo |
| `sincronizando` | esperar a sincronização do canal terminar |
| `sem_lote` | o canal ainda não foi exportado |
| `lote_nao_conferido` | rodar `conferir` |
| `lote_nao_confirmado` | copiar para o NAS e rodar `confirmar-nas` |
| `despausado_depois_do_export` | a exportação deixou de valer (a coleta voltou): pausar e exportar de novo |
| `banco_difere_do_manifesto` | o banco mudou depois do export. Nada foi apagado. Exportar de novo (`--refazer`) e remover. Pode ser a prova dos ausentes (E9, a cada 20 minutos), que grava `competitor_missing_baseline` para um vídeo do canal recém-pausado: nada se perde, é exportar de novo |
| `tabela_sem_export` | existe tabela do canal que o export não cobre. Nada pode ser exportado nem removido até uma migration recriar `obs_archive_registry()`: pedir ao agente |
| `sobrou_linha`, `apagou_alem_do_arquivo` | a operação foi desfeita sozinha; nada apagado. Exportar de novo e avisar o agente |
| `lote_ja_apagado` | usar outro nome em `--lote` |
| `demorou_demais` | nada foi apagado; o canal continua pausado e a exportação continua confirmada; remover pelo comando. Vem do tempo da instrução (`57014`) e da espera por trava (`55P03`, quando algo está escrevendo no canal) |
| `banco_mudou` (no `conferir`, só em `competitor_video_comments`, depois das 03:00) | esperado: é a anulação de identidade (LGPD) das 03:00, que rodou entre o export e a conferência. Rodar `exportar --refazer` e conferir de novo. Não é falha |
| `sem_direito` | só quem administra o site (`--por` com o e-mail dele) |
| `pausa_sem_remendo` | a MG6 não está completa: alguma função da coleta não conhece a pausa. Nada foi pausado |
| `schema_ausente` | a MG6 não foi aplicada neste banco |
| `inesperado` | a causa foi registrada; tentar de novo mais tarde |

## 5. Como voltar atrás

- Pausado por engano: `despausar --canal <canal> --por <e-mail>` (a exportação aberta é encerrada com motivo `despausado`).
- Antes da remoção, tudo se desfaz: reexportar com `--refazer`, ou despausar.
- Depois da remoção, só recarregando o arquivo (seção 6).
- **Dívida conhecida: `--refazer` apaga a exportação antiga antes de a nova existir.** Se a nova falhar no meio (miniaturas, disco, banco), o lote antigo segue registrado e conferido no banco, mas os arquivos locais sumiram; só a cópia do NAS resta. Gatilho para consertar: o primeiro `--refazer` de um lote já copiado ao NAS. Conserto previsto: gravar o novo numa pasta `<lote>.novo` e renomear no fim. Até lá, **antes de um `--refazer` de lote já copiado ao NAS, confirmar que a cópia do NAS passa no `sha256sum -c`.**
- **Lote encerrado pode sair do disco.** Uma exportação com motivo `despausado` é de um canal que continua vivo no banco online; a pasta dela (no Mac e, se já copiada, no NAS) guarda texto de comentários e miniaturas de terceiros sem servir de arquivo de nada. `estado` lista as encerradas com a pasta; o dono apaga quando quiser (escrita no NAS: do dono).
- **Canal apagado pela fila com exportação aberta** (resposta "apagar" da fila Saíram do YouTube, E9): a exportação fecha com `closed_reason = 'canal_apagado'`. `select batch, channel_ref from public.obs_archive_batches where closed_reason = 'canal_apagado'` lista o que ainda está no NAS e na pasta local. **Nem este plano nem o da E9 apagam do NAS nem da pasta local o que já foi exportado**: o dono apaga à mão (pergunta R-B do documento de reconciliação).
- Um "apagar" da fila não alcança o arquivo: a tela da E9 avisa quando existe exportação do canal.

## 6. Recarregar um arquivo num Postgres

`npx tsx --tsconfig apps/web/tsconfig.json scripts/obs-arquivo.ts comandos-recarga --lote <exportação> [--site <uuid>]` (M9b: **precisa de `OBS_ARQUIVO_DB_URL`**, porque consulta `obs_archive_channel_is_removed` antes de imprimir; canal com a decisão `apagar` é recusado com `canal_apagado` e nenhum `\copy` sai; `guardar` imprime; `sem_destino` imprime com um aviso, para não quebrar lote anterior à M3b) imprime as linhas `\copy <tabela> (<colunas do manifesto>) from program 'gzip -dc <arquivo>' csv header`, na ordem pai antes de filho. **Nunca usar o `\copy` sem a lista de colunas.** Ensaio de recarga (reduzido): `.superpowers/sdd/a5-e10/recarga-prova.sql` e `recarga-prova-saida.txt`: 0 linhas de diferença nos dois sentidos; nulo e texto vazio continuam distintos.

**Site e banco da recarga (conserto 1 do M9b, 30/10).** A consulta usa o site do **manifesto do lote** (`manifesto.site`), nunca o site único do banco; `--site` que diverge do manifesto é recusado e nada é impresso. Só `comandos-recarga` resolve a conexão antes de tudo: sem `OBS_ARQUIVO_DB_URL` ela recusa (código 2). **Banco restaurado por migrations** (recém-criado, sem as linhas de `obs_archive_channel_removals`): o canal que o banco não conhece sai como `sem_destino` e imprime com aviso; o canal que já existe no banco (`removido: false`) também imprime. Só decisão `apagar` recusa, e decisão fora de `guardar`/`sem_destino` também recusa. A função só tem grant a `service_role`: a `OBS_ARQUIVO_DB_URL` precisa ser de um papel que a execute (conferir antes).

**Sequências (setval).** Depois dos `\copy`, `comandos-recarga` imprime um `select setval(pg_get_serial_sequence('public.<tabela>', 'id'), greatest((select max(id) from public.<tabela>), (select last_value from public.<tabela>_id_seq)));` por tabela com coluna `id` gerada (o `greatest` impede que a recarga baixe a sequência de um banco vivo abaixo de um id já entregue). Rodar todos antes de qualquer gravação nova; sem isso o próximo insert repete um `id` carregado e quebra na chave primária. **Recarga em banco vivo: com os crons de coleta parados** durante a recarga (um insert entre o `\copy` e o `setval` pega um id que o arquivo também traz).

**Chave estrangeira na recarga.** `competitor_video_comments.featured_channel_id` pode apontar para um canal que não existe mais: o `\copy` quebra na chave estrangeira. Recarregar essa coluna como nula (`\copy` para uma tabela temporária e depois `insert ... select ..., null`), ou recarregar antes o canal destacado.

**Rastro sem teto (M-14).** A remoção grava no `audit_log` o rastro dos comentários destacados que apontavam para o canal (`featured_refs`), cerca de 100 B por comentário destacado, sem teto de tamanho. Conhecido e aceito; olhar o tamanho se um canal tiver muitos destaques.

## 7. O sinal de limite do banco (500 MB do plano gratuito)

- Medido **uma vez por dia**, a partir das 05:00 de São Paulo, pela tarefa `tamanho_do_banco` da agenda (registrada pela Tarefa 9 do plano). Guarda uma linha por dia em `obs_db_size_daily`.
- Cor pelo **inteiro mostrado**: amarelo a partir de 70%, vermelho a partir de 85% do limite (`RULES.dbSize`); "acima do limite" é decidido pelos bytes. Também fica vermelho quando a reta dos últimos 28 dias (mínimo 14 dias de medida) chega ao limite em menos de 90 dias.
- **Amarelo:** olhar `estado` e a sugestão de canais parados (`competitor_archive_suggestions`); planejar exportar e remover os candidatos. **Vermelho:** exportar e remover agora; o plano gratuito não tem folga para esperar. O cron **não** fica vermelho por banco amarelo ou vermelho (a condição dura meses e esconderia outras falhas): a frase vai em `acao_do_dono` a cada disparo e sai um e-mail (um por mês no amarelo, um por semana no vermelho).
- **Linhas de medida ilegíveis** (`obs_db_size_daily` com `db_bytes` nulo ou negativo, dia futuro): se não sobra nenhuma linha legível, o estado é "Sem leitura" com a frase "N linhas de medida ilegíveis" (nunca "Ainda sem medida", que diria que nada foi tentado). Ver as linhas: `select day, db_bytes from public.obs_db_size_daily order by day desc limit 40`.
- **"Sem leitura":** nunca é verde. Banco nunca medido: "Ainda sem medida do tamanho do banco do site." mais o motivo (agenda desligada, ou agenda ligada há mais de 72 h sem a medida). O cron fica vermelho se a medida falta há mais de 72 h.
- **Interruptor:** `OBS_AGENDA_TASKS_OFF=tamanho_do_banco` (pede redeploy) desliga **duas coisas**: a medida e a nova tentativa de apagar as miniaturas pendentes; esta só roda no disparo em que a medida deu certo. Por isso o interruptor deixa o cron vermelho em 72 h.
- **Com a agenda desligada (`OBS_AGENDA=off`) ou a MG10 falhando**, as linhas do banco e do arquivo não estão em `acao_do_dono`: estão em `acao_do_dono_arquivo`, e o estado em `banco`, na mesma resposta do cron.
- C2 pendente: comparar `db_bytes` com o painel do Supabase (Settings, Usage). Se o painel mostrar a soma de todos os bancos, `RULES.dbSize.limitMb` desce proporcionalmente.

### Quando o banco cruza os limites (OP-9, **ESTIMATIVA**, refazer com a reta medida na conferência `e10-d28`)

Fórmula da seção 9.6 do spec: base 102,7 MB depois da dieta, 31 MB por ano do resto do site, por canal e por ano 7,4, 8,2 e 9,0 MB mais 5,2 MB da leitura horária crua. Mês contado de outubro de 2026. Nenhum número é medido. Antes da dieta (`yt_own_video_daily` com 68,7 MB) o banco está em 170,7 MB, e o amarelo chega cerca de 4 meses antes.

| Canais | Cruza 500 MB (mês) | Cruza 350 MB, amarelo (mês) |
|---|---|---|
| 15 (hoje são 13) | 21 a 22 | 13 a 14 |
| 20 | 17 | 10 a 11 |
| 30 | 12 | 7 a 8 |
| 50 | 8 | 5 |
| 75 (teto `RULES.channelLimit`) | 5 | 3 a 4 |
| 100 | 4 | 2 a 3 |
| 200 | 2 | 1 a 2 |

## 8. Miniaturas pendentes no Blob

Depois de remover, as miniaturas do canal são apagadas do Blob (só sob `observatorio/thumbs/`, decidido pelo caminho da URL). O que falha fica em `blob_urls_pending` e a nova tentativa diária apaga até 200 por dia (`RULES.archive.blobRetryMaxPerDay`), dentro da tarefa `tamanho_do_banco`.

- **"N miniatura(s) ainda públicas há D dias":** N caindo de um dia para o outro = a fila anda, nada a fazer. Um canal com mais de 600 miniaturas leva mais de 3 dias sem haver falha (a frase traz "faltam K dias"). N parado por dois dias = está falhando: olhar o `detalhe` da tarefa `tamanho_do_banco`: `miniaturas_nao_tentadas` = token do Blob ausente; `miniaturas_sem_tempo` = Blob lento. **Não há comando para esvaziar na hora nesta etapa** (seria um segundo caminho de apagamento no Blob, fora da lista fechada); se a C8 mostrar canal com mais de 600 miniaturas, o que muda é a constante `RULES.archive.blobRetryMaxPerDay`.
- Nova tentativa: ignora lotes cujo `blob_urls_pending` é `'{}'` (o banco grava vazio, nunca nulo, ao zerar); antes desse filtro, a partir do 51º canal removido as pendências novas nunca eram tentadas.
- **"N fora do prefixo"** (`miniaturas_fora_do_prefixo`): URL que não está sob `observatorio/thumbs/`; hoje não tem como nascer (só existe um `put`, com o prefixo). O código nunca a apaga e ela fica na pendência. Ver quais: `select batch, channel_ref, u from public.obs_archive_batches, unnest(blob_urls_pending) u where deleted_at is not null and u not like '%/observatorio/thumbs/%';`. O dono decide; baixar a pendência é pedido ao agente, em migration ou comando próprio, nunca à mão.
- **"Exportações de canais que não existem mais"** é histórico, não pendência: é o número de exportações abertas cujo canal foi removido por fora do caminho com arquivo. Nunca desce, e não há o que fazer com ele além de saber.
- Com `OBS_E2E=1` (Playwright) o Blob nunca é tocado: a pendência fica.

- **Canal em erro e pausado** (M-4, dívida): `competitor_capture_health` ainda não conhece a pausa. Um canal que estava com `sync_status='error'` antes de ser pausado segue contado em "N canal(is) em erro há mais de 3 dias" e em `canais_total`, embora `acao_do_dono` não o liste. É conhecido; a correção é uma condição na função de saúde, na próxima migration da fila.

## 9. Cópia, disco e remoção pelo comando

- **O NAS é cópia única.** Uma segunda cópia é decisão do dono, a anotar aqui: ______.
- **A pasta local `~/Workspace/arquivo-observatorio/<exportação>/` não tem prazo.** Ela guarda texto de comentários e miniaturas de terceiros no Mac do dono. O dono decide e anota aqui se ela é a segunda cópia (fica) ou se sai depois do `sha256sum -c` no NAS: ______. A resposta "apagar" da fila (E9) tem de alcançar esta pasta também.
- **Remover pelo comando não limpa o cache do CMS.** O canal removido pode continuar aparecendo na tela por até 15 minutos (o pacote vale 900 s). Não é falha, e não é para remover de novo.
- Nada nesta etapa exporta ou remove o **canal próprio**, nem exporta por idade (isso é a fase de manutenção).
- A limpeza do bruto dos relatórios **não** foi reaberta: `yt_reporting_blobs_purge` continua devolvendo 0 (MG13), e o teste da lista fechada afirma isso.

## 10. Tempos medidos

Medida local (`E10_MEDIR=1`, em segundo plano, com a saída em arquivo; sem a variável ela é pulada e os tempos ficam "não medidos"), no `bythiago_int` do Mac, com 200 vídeos, 365 dias de série por vídeo (73.000 linhas), 14 dias de horária (67.200) e 2.000 comentários: `obs_archive_register` 29 ms, `obs_archive_verify` 28 ms, `competitor_archive_suggestions` 2 ms, `competitor_channel_remove_archived` 96 ms. **Ordem de grandeza local, não de produção.** Tempo real do ensaio em produção (item 82): `exportar` ______, `conferir` ______, `remover` ______.

## 11. Ensaio com o dono (item 82)

**Adiado (dono, 02/11/2026):** o ensaio não foi feito; a conferência `e10-ensaio` vence em 01/12 e entra na etapa E10 do passo 19 da M9b, depois da selagem de 28/11. Até aqui ser preenchido, **nenhum canal real é removido**: download das miniaturas do Blob, `rsync` e `sha256sum -c` no NAS, tempos reais e o endereço do banco seguem sem prova.

Espaço para o resultado: data ______; canal ______; endereço do banco que funcionou ______; o que recusou e por quê ______; tempos (seção 10) ______.

## 12. Lista fechada do que apaga

Testes `test/youtube/observatorio/lista-fechada-do-que-apaga.test.ts` (estático, na CI) e `test/integration/observatorio-a5-e10-lista-fechada.test.ts` (catálogo do banco). Todo `delete` novo no Observatório precisa de uma linha lá, de propósito. **O que nenhum dos dois vê:** as funções temporárias das migrations destrutivas (MG15, MG16 e a função de dieta da MG17) são criadas e apagadas no mesmo arquivo; não estão no catálogo no fim nem no TypeScript. Os pares delas ficam declarados no ledger comum (`.superpowers/sdd/a5/fila-do-db-push.md`), com a linha de 9.2 de cada um.

## 13. Soma da hora no mapa: conferências (E15 parte 2)

Plano: `docs/superpowers/plans/2026-12-31-soma-da-hora.md`. A tarefa da agenda é `soma_do_mapa`; nenhuma tela lê o mapa, então mapa errado não aparece sozinho. **Rodar antes de retirar qualquer mês da hora** (e em D+1 e D+3 do envio): as consultas que leem o bruto só funcionam com o mês anexado.

**Como rodar.** Uma consulta por vez: salvar o bloco num arquivo e, em qualquer terminal, `bash ~/Workspace/handoff/bythiagofigueiredo/.conferir-prod.sh -f consulta.sql`. É só leitura. As consultas trazem o mês no começo (`date '2026-10-01'`): trocar ali. A S1 e a S4 listam os três meses. De janeiro em diante: na S1, trocar os meses da lista e a data do `aguardando`; a S4 não tem valor esperado, vale a S6.

**No envio à main:** preencher `SOMA_DA_HORA_DEPLOY` (`apps/web/src/lib/conferencias.ts`) no commit do envio; sem isso as conferências de D+1 e D+3 não existem.

**Como ler.** Só `ok` é certo.

- `falhou`: não retirar nem descartar o mês; seguir o "se falhar" da consulta.
- `aguardando` (só na S1): esperar e rodar de novo.
- `nao_conferido` (não há dado para comparar), erro na leitura (inclusive coluna ou tabela ausente), tempo estourado ou resposta sem linha: **não conferido**. Não preencher `feitaEm`, não retirar, não descartar.

### S1. Par sem soma

Esperado: `ok` em outubro e novembro. Dezembro fica `aguardando` até 03/01/2027 06:00 (os 3 últimos dias esperam a leitura seguinte). Com a coleta parada o par pode esperar até 30 dias depois do fechamento: aí a linha sai `falhou` sem ser defeito, e o mês continua sem poder sair. Se falhar: conferir se a tarefa está desligada (`OBS_AGENDA_TASKS_OFF`) ou em `erro` na agenda.

```sql
with meses(mes) as (values (date '2026-10-01'), (date '2026-11-01'), (date '2026-12-01')),
c as (
  select m.mes, count(h.video_id) as leituras,
         count(h.video_id) filter (where l.video_id is null) as leituras_sem_soma,
         count(distinct (h.video_id, (h.hour_slot at time zone 'America/Sao_Paulo')::date))
           filter (where h.video_id is not null and l.video_id is null) as pares_sem_soma
    from meses m
    left join public.competitor_video_hourly h
      on h.hour_slot >= (m.mes::timestamp at time zone 'America/Sao_Paulo')
     and h.hour_slot < ((m.mes + interval '1 month') at time zone 'America/Sao_Paulo')
    left join public.competitor_hour_fold_log l
      on l.video_id = h.video_id and l.day = (h.hour_slot at time zone 'America/Sao_Paulo')::date
   group by m.mes
)
select case when leituras = 0 then 'nao_conferido'
            when leituras_sem_soma = 0 then 'ok'
            when mes = date '2026-12-01' and now() < timestamptz '2027-01-03 06:00-03' then 'aguardando'
            else 'falhou' end as situacao,
       mes, leituras, leituras_sem_soma, pares_sem_soma
  from c order by mes
```

### S2. Conservação: o mapa contra o bruto

Casas + longo + negativo = soma das diferenças do bruto, por canal e formato. Precisa do mês e do seguinte no banco (a leitura que fecha o último dia está no mês seguinte).

Se falhar, olhar a coluna `lado`:

- `bruto_maior` (leitura atrasada ou defeito de regra): somar o mês de novo pela seção 14, só se a S3 estiver `ok`.
- `mapa_maior` (inclui linha só no mapa): **não somar de novo**; falta dado original, como o de um vídeo apagado. O dono decide; o mês só segue pela exceção de "Antes de retirar um mês", com todas as condições de lá.

Antes de concluir que falhou por defeito, conferir se a data (`published_at` ou `live_actual_start_at`) de um vídeo do canal mudou depois de `folded_at`: a idade muda e o bruto deixa de bater.

```sql
with p as (select date '2026-10-01' as mes),
r as (
  select h.video_id, h.taken_at, (h.hour_slot at time zone 'America/Sao_Paulo')::date as d,
         lead(h.views) over w - h.views as dv, lead(h.likes) over w - h.likes as dl, lead(h.comments) over w - h.comments as dc
    from public.competitor_video_hourly h window w as (partition by h.video_id order by h.taken_at)
), bruto as (
  select v.competitor_channel_id as canal, case when (l.fases & 4) <> 0 then 'short' else 'longo' end as formato,
         coalesce(sum(r.dv), 0) as v, coalesce(sum(r.dl), 0) as l, coalesce(sum(r.dc), 0) as c
    from p
    join r on date_trunc('month', r.d)::date = p.mes
    join public.competitor_hour_fold_log l on l.video_id = r.video_id and l.day = r.d and (l.fases & 16) = 0
    join public.competitor_videos v on v.id = r.video_id
   where r.dv is not null
     and r.taken_at >= greatest(v.published_at, v.live_actual_start_at)
     and r.taken_at <= greatest(v.published_at, v.live_actual_start_at) + interval '14 days'
   group by 1, 2
), mapa as (
  select m.competitor_channel_id as canal, m.format as formato,
         sum((select sum(x) from unnest(m.views_sum) x) + m.long_views + m.neg_views_sum) as v,
         sum((select sum(x) from unnest(m.likes_sum) x) + m.long_likes + m.neg_likes_sum) as l,
         sum((select sum(x) from unnest(m.comments_sum) x) + m.long_comments + m.neg_comments_sum) as c
    from p join public.competitor_channel_hour_map m on m.month = p.mes group by 1, 2
), lido as (
  select count(*) filter (where h.hour_slot < ((p.mes + interval '1 month') at time zone 'America/Sao_Paulo')) > 0
     and count(*) filter (where h.hour_slot >= ((p.mes + interval '1 month') at time zone 'America/Sao_Paulo')) > 0 as inteiro
    from p join public.competitor_video_hourly h
      on h.hour_slot >= (p.mes::timestamp at time zone 'America/Sao_Paulo')
     and h.hour_slot < ((p.mes + interval '2 months') at time zone 'America/Sao_Paulo')
), dif as (
  select formato, canal,
         case when coalesce(m.v,0) > coalesce(b.v,0) or coalesce(m.l,0) > coalesce(b.l,0) or coalesce(m.c,0) > coalesce(b.c,0)
                or b.v is null then 'mapa_maior' else 'bruto_maior' end as lado,
         b.v as bruto_v, m.v as mapa_v, b.l as bruto_l, m.l as mapa_l, b.c as bruto_c, m.c as mapa_c
    from bruto b full join mapa m using (canal, formato)
   where (coalesce(b.v,0), coalesce(b.l,0), coalesce(b.c,0)) is distinct from (coalesce(m.v,0), coalesce(m.l,0), coalesce(m.c,0))
)
select 'falhou' as situacao, formato, canal, lado, bruto_v, mapa_v, bruto_l, mapa_l, bruto_c, mapa_c
  from dif where (select inteiro from lido)
union all
select case when (select inteiro from lido) and exists (select 1 from bruto) then 'ok' else 'nao_conferido' end,
       null, null, null, null, null, null, null, null, null
 where not (select inteiro from lido) or not exists (select 1 from dif)
```

### S3. Mapa contra registro

Intervalos do mapa = intervalos do registro, por canal e formato. Se falhar (qualquer linha): **não somar de novo** e não retirar, mesmo que a S2 dê o bruto maior, salvo a exceção de "Antes de retirar um mês" (para somar de novo, só a exceção da seção 14). A S3 prova que mapa e registro batem, não que o bruto está inteiro: leitura apagada de um vídeo vivo só a S2 acusa.

```sql
with p as (select date '2026-10-01' as mes),
reg as (
  select v.competitor_channel_id as canal, case when (l.fases & 4) <> 0 then 'short' else 'longo' end as formato,
         sum(l.intervals_clean + l.intervals_long) as n
    from p
    join public.competitor_hour_fold_log l on date_trunc('month', l.day)::date = p.mes
    join public.competitor_videos v on v.id = l.video_id
   group by 1, 2
), mapa as (
  select m.competitor_channel_id as canal, m.format as formato,
         sum((select sum(x) from unnest(m.n_intervals) x) + m.long_intervals) as n
    from p join public.competitor_channel_hour_map m on m.month = p.mes group by 1, 2
), dif as (
  select formato, canal, r.n as registro_n, m.n as mapa_n
    from reg r full join mapa m using (canal, formato)
   where coalesce(r.n, 0) is distinct from coalesce(m.n, 0)
)
select 'falhou' as situacao, formato, canal, registro_n, mapa_n from dif
union all
select case when exists (select 1 from reg) then 'ok' else 'nao_conferido' end, null, null, null, null
 where not exists (select 1 from dif)
```

### S4. Dias de vídeo completos (valores medidos no bruto em 31/12)

Esperado (views / curtidas / comentários): outubro **402 / 302 / 125**, novembro **1.730 / 1.220 / 482**, iguais. Dezembro é piso (2.245 / 1.383 / 565 até o dia 30; o dia 31 soma mais). Se falhar em outubro ou novembro: parar, não retirar, salvo canal removido (exceção de "Antes de retirar um mês"). Em dezembro, abaixo do piso com a S1 ainda `aguardando` é só falta de soma.

```sql
with esperado(mes, v, l, c) as (values (date '2026-10-01', 402, 302, 125), (date '2026-11-01', 1730, 1220, 482), (date '2026-12-01', 2245, 1383, 565)),
medido as (
  select month as mes, sum(video_days_views) as v, sum(video_days_likes) as l, sum(video_days_comments) as c,
         sum(long_intervals) as longos from public.competitor_channel_hour_map group by 1
)
select case when m.mes is null then 'nao_conferido'
            when e.mes < date '2026-12-01' and (m.v, m.l, m.c) = (e.v, e.l, e.c) then 'ok'
            when e.mes = date '2026-12-01' and m.v >= e.v and m.l >= e.l and m.c >= e.c then 'ok'
            else 'falhou' end as situacao,
       e.mes, m.v, e.v as esperado_v, m.l, e.l as esperado_l, m.c, e.c as esperado_c, m.longos
  from esperado e left join medido m using (mes) order by e.mes
```

### S5. Curtida e comentário ocultos (antes de **retirar** cada mês)

Esperado: `ok` (0 e 0). Depois de retirado, o mês sai da tabela-mãe e a consulta dá `nao_conferido`. O mapa conta o nulo como 0 medido (`n_intervals` é um só para os três contadores). Se falhar: não retirar nem descartar o mês até o mapa ter `null_likes_n` e `null_comments_n`. A mesma condição vale antes da tela do mapa.

```sql
with p as (select date '2026-10-01' as mes)
select case when count(h.video_id) = 0 then 'nao_conferido'
            when count(*) filter (where h.likes is null or h.comments is null) = 0 then 'ok'
            else 'falhou' end as situacao,
       count(h.video_id) as leituras,
       count(h.video_id) filter (where h.likes is null) as curtidas_nulas,
       count(h.video_id) filter (where h.comments is null) as comentarios_nulos
  from p left join public.competitor_video_hourly h
    on h.hour_slot >= (p.mes::timestamp at time zone 'America/Sao_Paulo')
   and h.hour_slot < ((p.mes + interval '1 month 1 day') at time zone 'America/Sao_Paulo')
```

### S6. Casas, todas

Esperado: `ok`. A S2, a S3 e a S4 são totais e não veem casa trocada (fuso errado, por exemplo). Esta compara as 168 casas de todos os canais, formatos e fases (intervalos, views, curtidas, comentários) com o bruto; quando falha, sai uma linha por canal e formato. Precisa do mês e do seguinte no banco: rodar só com a S2 conferida. Se falhar: não retirar; defeito de regra, seção 14.

```sql
with p as (select date '2026-10-01' as mes),
r as (
  select h.video_id, h.taken_at, (h.hour_slot at time zone 'America/Sao_Paulo')::date as d, lead(h.taken_at) over w as fim,
         lead(h.views) over w - h.views as dv, lead(h.likes) over w - h.likes as dl, lead(h.comments) over w - h.comments as dc
    from public.competitor_video_hourly h window w as (partition by h.video_id order by h.taken_at)
), bruto as (
  select v.competitor_channel_id as canal, case when (l.fases & 4) <> 0 then 'short' else 'longo' end as formato,
         case when r.taken_at <= b.base + interval '72 hours' then 'lancamento' else 'depois' end as fase,
         (extract(dow from r.taken_at at time zone 'America/Sao_Paulo') * 24
          + extract(hour from r.taken_at at time zone 'America/Sao_Paulo'))::integer + 1 as pos,
         count(*) as n, sum(greatest(r.dv, 0)) as v, coalesce(sum(greatest(r.dl, 0)), 0) as l, coalesce(sum(greatest(r.dc, 0)), 0) as c
    from p
    join r on date_trunc('month', r.d)::date = p.mes
    join public.competitor_hour_fold_log l on l.video_id = r.video_id and l.day = r.d and (l.fases & 24) = 0
    join public.competitor_videos v on v.id = r.video_id
   cross join lateral (select greatest(v.published_at, v.live_actual_start_at) as base) b
   where r.taken_at >= b.base and r.taken_at <= b.base + interval '14 days'
     and r.taken_at - date_trunc('hour', r.taken_at) <= interval '5 minutes'
     and r.fim - r.taken_at between interval '50 minutes' and interval '70 minutes'
   group by 1, 2, 3, 4
), mapa as (
  select m.competitor_channel_id as canal, m.format as formato, m.phase as fase, u.pos::integer as pos, u.n, u.v, u.l, u.c
    from p join public.competitor_channel_hour_map m on m.month = p.mes
   cross join lateral unnest(m.n_intervals, m.views_sum, m.likes_sum, m.comments_sum) with ordinality u(n, v, l, c, pos)
), dif as (
  select canal, formato,
         count(*) filter (where (coalesce(b.n,0), coalesce(b.v,0), coalesce(b.l,0), coalesce(b.c,0))
                   is distinct from (coalesce(m.n,0), coalesce(m.v,0), coalesce(m.l,0), coalesce(m.c,0))) as casas_diferentes,
         count(b.n) as casas_com_bruto, count(m.n) as casas_do_mapa
    from bruto b full join mapa m using (canal, formato, fase, pos)
   group by canal, formato
), total as (
  select coalesce(sum(casas_com_bruto), 0) > 0 and coalesce(sum(casas_do_mapa), 0) > 0 as tem from dif
)
select 'falhou' as situacao, formato, canal, casas_diferentes, casas_com_bruto, casas_do_mapa
  from dif where casas_diferentes > 0 and (select tem from total)
union all
select case when (select tem from total) then 'ok' else 'nao_conferido' end, null, null, null, null, null
 where not (select tem from total) or not exists (select 1 from dif where casas_diferentes > 0)
```

### Antes de retirar um mês

1. Ensaio de restauração de `competitor_video_hourly` (o portão responde `restauracao_vencida` sem ele, mesmo com a soma pronta). O comando está em construção (`docs/superpowers/plans/2026-12-30-ensaiar-restauracao.md`): `npx tsx scripts/obs-arquivo.ts ensaiar-restauracao --classe horaria --mes 2026-10 --por <seu e-mail>`.
2. S1, S2, S3, S4, S5 e S6 `ok` e o resultado anotado. Única exceção: a de baixo.
3. Retirar outubro, depois novembro, depois dezembro, cada um com as mesmas conferências; descartar 7 dias depois de retirar. A data mais cedo é a do portão (`ainda_na_janela` traz `pode_sair_em`). Com a janela de 3 meses, a de produção em 31/12/2026: outubro 01/02, novembro 01/03, dezembro 01/04/2027. Com a de 2 meses (`docs/superpowers/plans/2026-12-30-encurtar-banco-do-site.md`, ainda não aplicada): 01/01, 01/02 e 01/03. Conferir antes: `select window_months, wait_days from public.obs_archive_policy() where class = 'horaria'`.

Meta: outubro a dezembro somados até 15/02/2027. Sem a soma, decidir nesse dia a dispensa por mês (plano B, `.superpowers/sdd/onda-2312/L107-soma-da-hora.md`).

#### Exceção: vídeo apagado ou canal removido

Apagar um vídeo leva junto o bruto e o registro dele; o que ele somou fica no mapa, e a S2, a S3 e a S6 passam a falhar para sempre. Só vale com a decisão do dono anotada e **todas** as condições:

- S2 só com linhas `mapa_maior`, e em nenhuma delas o bruto é maior que o mapa em contador nenhum;
- S3 só com `mapa_n` maior que `registro_n`, em todos os canais e formatos que a S2 mostrar (canal só na S3 também vale, com as mesmas condições). `registro_n` maior que `mapa_n` nunca é exceção;
- S6, se falhar, só nos canais e formatos da S3;
- a consulta de vídeos e canais apagados (abaixo) mostra vídeo apagado em cada um desses canais depois do começo da soma (`soma_comecou`);
- a consulta "Registro contra bruto" (abaixo) dá `ok`. Sem ela, uma leitura perdida de um vídeo vivo do mesmo canal se esconderia atrás do apagado.

S4 abaixo do esperado só se aceita com canal removido (`kind = 'canal'`) na consulta de apagados. S1 e S5 não têm exceção.

Vídeos e canais apagados:

`select kind, competitor_channel_id, count(*) as apagados, max(decided_at) as ultimo, (select min(folded_at) from public.competitor_hour_fold_log) as soma_comecou from public.competitor_removed_items group by 1, 2`

Registro contra bruto: em cada (vídeo, dia) somado, o bruto ainda tem pelo menos os intervalos que o registro contou. `falhou` = sem exceção enquanto não explicado: ou sumiu leitura de vídeo vivo, ou a data (`published_at`, `live_actual_start_at`) do vídeo mudou depois de `folded_at`; conferir qual, pelo `video_id` da linha.

```sql
with p as (select date '2026-10-01' as mes),
r as (
  select h.video_id, h.taken_at, (h.hour_slot at time zone 'America/Sao_Paulo')::date as d, lead(h.views) over w is not null as fechado
    from public.competitor_video_hourly h window w as (partition by h.video_id order by h.taken_at)
), bruto as (
  select r.video_id, r.d as day, count(*) as n
    from p
    join r on date_trunc('month', r.d)::date = p.mes
    join public.competitor_videos v on v.id = r.video_id
   where r.fechado
     and r.taken_at >= greatest(v.published_at, v.live_actual_start_at)
     and r.taken_at <= greatest(v.published_at, v.live_actual_start_at) + interval '14 days'
   group by 1, 2
), reg as (
  select v.competitor_channel_id as canal, l.video_id, l.day, l.intervals_clean + l.intervals_long as n
    from p
    join public.competitor_hour_fold_log l on date_trunc('month', l.day)::date = p.mes and (l.fases & 16) = 0
    join public.competitor_videos v on v.id = l.video_id
), dif as (
  select reg.canal, reg.video_id, reg.day, reg.n as registro_n, coalesce(b.n, 0) as bruto_n
    from reg left join bruto b on b.video_id = reg.video_id and b.day = reg.day
   where reg.n > coalesce(b.n, 0)
)
select 'falhou' as situacao, canal, video_id, day, registro_n, bruto_n from dif
union all
select case when exists (select 1 from reg) then 'ok' else 'nao_conferido' end, null, null, null, null, null
 where not exists (select 1 from dif)
```

### Quando a tarefa acusa

- A agenda fica vermelha sem sucesso há mais de 36 h. **Desligada aparece `desligada`, nunca atrasada:** quem acusa é o portão (`dia_nao_somado`) e a S1.
- `par_recusado` com `feitas = 0` em dois disparos = defeito de regra ou de contrato; não aumentar as idas. O Sentry traz quantos pares, o primeiro (vídeo, dia) e, entre parênteses, a causa: `lote_invalido` = contrato entre o cálculo e a função; 22xxx ou 23xxx = valor ou restrição do banco; `calculo` = o cálculo falhou antes de gravar. Reproduzir esse par num teste.
- `congelados` maior que 0: descongelar (`archive_frozen_at = null`, contagens do arquivo nulas), somar e congelar de novo. Já retirado (`archive_dropped_at`): só a dispensa por mês. Escrita em produção: do dono.

## 14. Soma da hora: voltar atrás

- **Desligar:** acrescentar `soma_do_mapa` à lista de `OBS_AGENDA_TASKS_OFF` no Vercel (separada por vírgula), sem apagar o que já está (dono; pede redeploy). Nada é apagado, e o bruto não sai por idade: a volta soma o atraso.
- **Mês retirado não se refaz** (só a partir do NAS, sem leitor hoje). Nunca apagar registro ou mapa dele.
- A coluna `fases` e as funções podem ficar; não atrapalham o código antigo.

**Soma errada:** reverter o código e, por migration nova, somar **o mês inteiro** de novo, nesta ordem:

1. Desligar a tarefa, **esperar o redeploy terminar**, ver `desligada` na agenda e só então contar 5 minutos.
2. Rodar a consulta das partições (abaixo), a S2 e a S3 do mês. Parar se: a das partições não der `ok` (sem o mês seguinte o mapa sairia incompleto em verde); a S2 mostrar `mapa_maior` (não apagar nem refazer: o dono decide, e não descartar o mês antes disso); a S3 der `falhou`, mesmo com o bruto maior; qualquer uma der `nao_conferido` ou erro; há vídeo congelado (`archive_frozen_at` não nulo) com registro no mês (descongelar antes).
3. Migration, numa transação só: `pg_advisory_xact_lock(hashtext('competitor_hour_fold'))`; conferir de novo as duas partições e `raise exception` se não forem 2; apagar o mapa (`month = M`) e o registro (`day >= M` e `day < M + 1 mês`) **juntos**.
4. Se a regra mudou (`rule_version` novo): os passos 2 e 3 valem para **todos os meses ainda no banco, inclusive o corrente**, na mesma migration que troca a versão dentro de `competitor_hour_fold_aplicar` (a comparação e as duas gravações); senão ela recusa com `versao_misturada`. Para o mês corrente, a partição seguinte pode estar vazia: aí a S2 dá `nao_conferido`, e no lugar dela vale a consulta "Registro contra bruto" (seção 13) em `ok`. Mês já retirado fica com a versão antiga.
5. Publicar o código corrigido, religar e, no dia seguinte, S1 a S6 `ok` antes de retirar qualquer mês.

Única exceção ao passo 2 (S2 `mapa_maior` ou S3): defeito de regra reproduzido em teste **e** o dono confirma por escrito que nenhum vídeo do mês foi apagado; aí o roteiro pode apagar e somar de novo.

```sql
with p as (select date '2026-10-01' as mes)
select case when count(*) = 2 then 'ok' else 'falhou' end as situacao, count(*) as particoes_anexadas
  from p
  join pg_catalog.pg_inherits i on i.inhparent = 'public.competitor_video_hourly'::regclass
  join pg_catalog.pg_class c on c.oid = i.inhrelid
 where c.relname in ('competitor_video_hourly_' || to_char(p.mes, 'YYYYMM'),
                     'competitor_video_hourly_' || to_char(p.mes + interval '1 month', 'YYYYMM'))
```
