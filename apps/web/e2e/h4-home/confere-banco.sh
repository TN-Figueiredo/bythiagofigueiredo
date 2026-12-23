#!/usr/bin/env bash
# Prova, só lendo, que o Supabase em 54321/54322 é o DESTE repo (o tonagarantia usa as mesmas portas e chaves).
# Sai 1 na dúvida. Chamado pelo rodar.sh e pelo global-setup/teardown da config h4-home.
set -euo pipefail
cd "$(dirname "$0")/../.."
pare() { echo "PAREI: $1; nada foi gravado" >&2; exit 1; }

# a URL que os testes vão usar: a do shell vence a do .env.test (como no env.ts). O valor nunca é impresso.
if [ -n "${NEXT_PUBLIC_SUPABASE_URL+x}" ]; then
  url="$NEXT_PUBLIC_SUPABASE_URL"
else
  url=$(sed -n 's/^[[:space:]]*NEXT_PUBLIC_SUPABASE_URL[[:space:]]*=//p' .env.test | head -n 1 | tr -d '[:space:]')
fi
case "${url%/}" in
  http://127.0.0.1:54321 | http://localhost:54321) ;;
  *) pare "NEXT_PUBLIC_SUPABASE_URL não é o Supabase local na 54321" ;;
esac

# Docker de outra máquina listaria containers que não são os que atendem em 127.0.0.1
host="${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}' 2>/dev/null || true)}"
case "$host" in
  unix://*) ;;
  *) pare "o Docker ativo não é o desta máquina (ou não respondeu)" ;;
esac

lista=$(docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null) || pare "docker ps falhou"
grep -qE '^supabase_kong_bythiagofigueiredo .*:54321->' <<<"$lista" || pare "a API na 54321 não é a do bythiagofigueiredo"
grep -qE '^supabase_db_bythiagofigueiredo .*:54322->' <<<"$lista" || pare "o Postgres na 54322 não é o do bythiagofigueiredo"
