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
echo "Disparo às $HORA"
RESP=$(curl -sS -w '\n%{http_code}' -H "Authorization: Bearer $CRON_SECRET" "https://bythiagofigueiredo.com/api/cron/sync-youtube?mode=metrics")
CODE=$(echo "$RESP" | tail -1)
BODY=$(echo "$RESP" | sed '$d')
echo "HTTP $CODE"
echo "$BODY"
if [ "$CODE" != "200" ]; then echo "ERRO: status $CODE (esperado 200)"; exit 1; fi
if echo "$BODY" | grep -Eq '"(skipped|locked)"'; then
  echo "ERRO: resposta com skipped/locked (rodada agendada segurando o lock). Repita o script."
  exit 1
fi

cat <<SQL

Rode a consulta C-2 no SQL Editor até $LIMITE (30 min):

select c.locale, c.handle, c.showcase, count(v.*) total, count(*) filter (where v.privacy_status='public') publicos, count(*) filter (where v.privacy_status is null) nulos, count(*) filter (where v.privacy_checked_at is null) nunca_vistos, count(*) filter (where v.privacy_checked_at < now() - interval '1 hour') antigos_1h, min(v.privacy_checked_at) mais_velho from youtube_channels c left join youtube_videos v on v.channel_id=c.id where c.sync_enabled group by 1,2,3 order by 1,2;

select privacy_status, privacy_checked_at from youtube_videos where youtube_video_id='KPn2fK55x-8';

Esperado: nunca_vistos = 0, antigos_1h = 0, mais_velho >= $HORA; PT total = 36 e publicos = 35; EN total = 0 está certo; KPn2fK55x-8 = unlisted com data de hoje.
SQL
