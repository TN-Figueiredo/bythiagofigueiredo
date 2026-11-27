#!/bin/bash
# Conferência C-2: dispara sync-youtube?mode=metrics em produção e imprime a consulta C-2.
# Rodar só depois do deploy do Commit A.
set -euo pipefail

ENVF=""
for f in /Users/figueiredo/Workspace/bythiagofigueiredo/apps/web/.env.local "$(git rev-parse --show-toplevel 2>/dev/null)/apps/web/.env.local" /Users/figueiredo/Workspace/bythiago-wt-h3db/apps/web/.env.local; do
  [ -f "$f" ] && ENVF="$f" && break
done
[ -n "$ENVF" ] || { echo "ERRO: apps/web/.env.local não encontrado"; exit 1; }
CRON_SECRET=$(grep -E '^CRON_SECRET=' "$ENVF" | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')
[ -n "$CRON_SECRET" ] || { echo "ERRO: CRON_SECRET vazio em $ENVF"; exit 1; }

HORA=$(date '+%H:%M')
LIMITE=$(date -v+30M '+%H:%M')
HORA_UTC=$(date -u '+%Y-%m-%d %H:%M')
echo "Disparo às $HORA (BRT) = $HORA_UTC UTC"
RESP=$(curl -sS --max-time 330 -w '\n%{http_code}' -H @<(printf 'Authorization: Bearer %s' "$CRON_SECRET") "https://bythiagofigueiredo.com/api/cron/sync-youtube?mode=metrics")
CODE=$(echo "$RESP" | tail -1)
BODY=$(echo "$RESP" | sed '$d')
echo "HTTP $CODE"
echo "$BODY"
if [ "$CODE" = "409" ]; then echo "Rodada agendada segurando o lock. Espere 2 min e repita."; exit 1; fi
if [ "$CODE" != "200" ]; then echo "ERRO: status $CODE (esperado 200)"; exit 1; fi
if echo "$BODY" | grep -Eq '"status" *: *"(error|failed|skipped)"|"locked"'; then
  echo "ERRO: a rodada voltou com erro, canal falho ou lock (ver JSON acima). Não siga para o Commit B."
  exit 1
fi

cat <<SQL

Rode a consulta C-2 no SQL Editor até $LIMITE (30 min):

select c.locale, c.handle, c.showcase, count(v.id) total, count(v.id) filter (where v.privacy_status='public') publicos, count(v.id) filter (where v.privacy_status is null) nulos, count(v.id) filter (where v.privacy_checked_at is null) nunca_vistos, count(v.id) filter (where v.privacy_checked_at < now() - interval '1 hour') antigos_1h, min(v.privacy_checked_at) mais_velho from youtube_channels c left join youtube_videos v on v.channel_id=c.id where c.sync_enabled group by 1,2,3 order by 1,2;

select privacy_status, privacy_checked_at from youtube_videos where youtube_video_id='KPn2fK55x-8';

O SQL Editor mostra timestamptz em UTC: compare mais_velho com $HORA_UTC UTC (disparo), não com $HORA. Esperado: nunca_vistos = 0, antigos_1h = 0, mais_velho >= $HORA_UTC UTC; PT total = 36 e publicos = 35; EN total = 0, nulos = 0, nunca_vistos = 0 e mais_velho vazio está certo (canal sem vídeo; contagens por v.id); KPn2fK55x-8 = unlisted com data de hoje (UTC).
SQL
