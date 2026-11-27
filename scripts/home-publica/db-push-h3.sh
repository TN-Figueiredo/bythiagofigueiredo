#!/bin/bash
# Aplica a migration da home (vitrine por idioma e privacidade) em PROD, a partir da worktree onde ela existe.
# Uso: bash db-push-h3.sh <trecho do nome da migration> [--so-conferir]
# --so-conferir: faz os passos 1 a 3 e sai antes do db:push:prod.
set -euo pipefail

WT="${H3_WT:-/Users/figueiredo/Workspace/bythiago-wt-h3db}"
ESPERADA="${1:-}"
SO_CONFERIR=0
[ "${2:-}" = "--so-conferir" ] && SO_CONFERIR=1
[ -n "$ESPERADA" ] || { echo "uso: $0 <trecho_do_nome_da_migration> [--so-conferir]"; exit 2; }

# 1. precisa ser a worktree
cd "$WT" || { echo "ERRO: worktree $WT não existe"; exit 1; }
[ "$(git rev-parse --show-toplevel)" = "$WT" ] || { echo "ERRO: $WT não é a raiz de uma worktree"; exit 1; }

# 2. ordem das migrations contra origin/staging
git fetch origin staging
REMOTAS=$(git ls-tree --name-only origin/staging supabase/migrations/ | xargs -n1 basename | sort)
LOCAIS=$(ls supabase/migrations | sort)
NOSSA=$(echo "$LOCAIS" | grep -F "$ESPERADA" | tail -1 || true)
[ -n "$NOSSA" ] || { echo "ERRO: nenhuma migration local contém '$ESPERADA'"; exit 1; }
TS_NOSSA="${NOSSA%%_*}"
MAIOR_REMOTA=$(echo "$REMOTAS" | tail -1)
if [ "${MAIOR_REMOTA%%_*}" -gt "$TS_NOSSA" ]; then
  echo "ERRO: staging tem migration mais nova ($MAIOR_REMOTA) que a nossa ($NOSSA)."
  echo "Regerar a nossa com 'npm run db:new', copiando o corpo. NÃO digite YES."
  exit 1
fi
FALTA=$(comm -23 <(echo "$REMOTAS") <(echo "$LOCAIS") || true)
if [ -n "$FALTA" ]; then
  echo "ERRO: origin/staging tem migration que esta worktree não tem (worktree atrasada):"
  echo "$FALTA"
  exit 1
fi

# 3. vincula (idempotente) e lista TODAS as migrations
npm run db:link:prod
LISTA=$(npx supabase migration list --linked)
echo "$LISTA"
# pendente = linha com Local preenchido e Remote vazio
PENDENTES=$(echo "$LISTA" | awk -F'|' 'NF>=3 { l=$1; r=$2; gsub(/[ \t]/,"",l); gsub(/[ \t]/,"",r); if (l ~ /^[0-9]+$/ && r=="") print l }')
for p in $PENDENTES; do
  ARQ=$(ls supabase/migrations | grep "^$p" || true)
  case "$ARQ" in
    *"$ESPERADA"*) ;;
    *) echo "ERRO: pendente de outro terminal: ${ARQ:-$p}. Pare e pergunte. NÃO digite YES."; exit 1;;
  esac
done
[ -n "$PENDENTES" ] || { echo "ERRO: nada pendente (migration já aplicada?)"; exit 1; }

# 4. aplica
echo "vai aplicar: $NOSSA"
if [ "$SO_CONFERIR" = 1 ]; then echo "(--so-conferir: saindo antes do db:push:prod)"; exit 0; fi
npm run db:push:prod

# 5. tipos do banco, com diff
npm run db:types
echo "=== diff dos tipos (git diff --stat) ==="
git --no-pager diff --stat
git --no-pager diff

# 6. conferências de dono (SQL Editor, só leitura)
cat <<'SQL'

Cole no SQL Editor (só leitura):

select p.proname, pg_get_userbyid(p.proowner) dono, p.prosecdef from pg_proc p where p.proname in ('youtube_showcase_set','youtube_videos_privacy_apply');
-- esperado: postgres | t nas duas

select site_id, locale, count(*) from youtube_channels where showcase group by 1,2;
-- esperado: 1 por (site, idioma) que tem canal
SQL
