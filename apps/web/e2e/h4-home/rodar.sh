#!/usr/bin/env bash
# Roda o e2e da home (H4). Pré-requisito: Supabase local DESTE repo de pé (54321/54322) e apps/web/.env.test.
# Uso: bash apps/web/e2e/h4-home/rodar.sh [dev|start|tudo]   (padrão: tudo)
# H4_REPETICOES=N repete as fases do modo start N vezes, com um build só.
# Portas: app 3097, SES falso 3098. Não mata processo nenhum.
set -euo pipefail
cd "$(dirname "$0")/../.."
MODO="${1:-tudo}"
# antes de tudo: o Chromium da versão do Playwright desta árvore tem de estar instalado (aqui nada é instalado)
instalar="cd $PWD && npx playwright install chromium"
pastas=$(npx --no-install playwright install --dry-run chromium | sed -n 's/^ *Install location: *//p' | grep '/chromium') || pastas=""
[ -n "$pastas" ] || { echo "PAREI: não deu para saber qual Chromium o Playwright exige. Instale com: $instalar" >&2; exit 1; }
while IFS= read -r d; do
  [ -f "$d/INSTALLATION_COMPLETE" ] || { echo "PAREI: Chromium não instalado ($d). Rode: $instalar" >&2; exit 1; }
done <<< "$pastas"
[ -f .env.test ] || { echo "PAREI: falta apps/web/.env.test" >&2; exit 1; }
for p in 3097 3098; do
  if lsof -nP -iTCP:$p -sTCP:LISTEN >/dev/null 2>&1; then echo "PAREI: porta $p em uso" >&2; exit 1; fi
done
bash e2e/h4-home/confere-banco.sh   # antes de qualquer gravação
curl -s -o /dev/null --max-time 5 http://127.0.0.1:54321/rest/v1/ || { echo "PAREI: Supabase local fora do ar (54321)" >&2; exit 1; }
# data cache do Next: sem apagar, uma fase vê o dado da anterior
limpa_cache() { rm -rf .next/cache/fetch-cache .next/dev/cache/fetch-cache; }
falhou=0
# cada fase anota os testes pulados (reporter-pulados.ts); o resumo sai no fim, mesmo com falha
export H4_PULADOS="$(mktemp "${TMPDIR:-/tmp}/h4-pulados.XXXXXX")"
resumo() {
  local n
  n=$(wc -l < "$H4_PULADOS" | tr -d ' ')
  echo "== Resumo: $n teste(s) pulado(s)"
  sed 's/^/  - /' "$H4_PULADOS"
  if grep -q 'a11y NÃO medida' "$H4_PULADOS"; then echo "AVISO: acessibilidade NÃO medida"; fi
  rm -f "$H4_PULADOS"
}
trap resumo EXIT
roda() { limpa_cache; H4_SERVIDOR="$1" H4_FASE="$2" npx playwright test -c e2e/h4-home.config.ts || falhou=1; }
if [ "$MODO" = dev ] || [ "$MODO" = tudo ]; then
  for f in base ads dados vazio; do roda dev $f; done
fi
if [ "$MODO" = start ] || [ "$MODO" = tudo ]; then
  # NEXT_PUBLIC_* entra no pacote no build: o ambiente do build é o mesmo do servidor de teste
  npx tsx e2e/h4-home/build.ts
  for volta in $(seq 1 "${H4_REPETICOES:-1}"); do
    echo "== start, volta $volta"
    for f in base ads dados vazio; do H4_VOLTA="$volta" roda start $f; done
  done
fi
exit $falhou
