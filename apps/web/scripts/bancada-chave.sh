#!/usr/bin/env bash
# Chave só de leitura da Bancada. ESCREVE NO BANCO DE PRODUÇÃO (com --criar ou --revogar). Só o dono roda.
# Sem opção é --seco. Confere sozinho e para com PAROU; não pede Enter.
set -uo pipefail
parou() { echo "PAROU: $1" >&2; exit 1; }

cd "$(dirname "$0")/../../.." || parou "não achei a raiz do repositório"
[ -x node_modules/.bin/tsx ] || parou "falta node_modules nesta pasta ($(pwd))"

# A credencial é o apps/web/.env.local: o desta pasta ou, numa worktree sem ele, o da pasta principal.
arquivo="${BANCADA_ENV_FILE:-$(pwd)/apps/web/.env.local}"
if [ -z "${BANCADA_ENV_FILE:-}" ] && [ ! -f "$arquivo" ]; then
  comum="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || parou "não achei a pasta principal do git"
  arquivo="$(dirname "$comum")/apps/web/.env.local"
fi
[ -f "$arquivo" ] || parou "não achei $arquivo"

BANCADA_ENV_FILE="$arquivo" node_modules/.bin/tsx --tsconfig apps/web/tsconfig.json apps/web/scripts/provision-bancada-read-key.ts "$@"
codigo=$?
[ "$codigo" -eq 0 ] || parou "terminou com código $codigo; leia as linhas acima"
