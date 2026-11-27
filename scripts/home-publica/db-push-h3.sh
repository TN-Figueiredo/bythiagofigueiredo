#!/bin/bash
# Aplica a migration da home (vitrine por idioma e privacidade) em PROD, a partir da worktree onde ela existe.
# Uso: bash db-push-h3.sh <trecho do nome da migration> [--so-conferir]
# --so-conferir (em qualquer posição): faz os passos 1 a 3 e sai antes do db:push:prod.
set -euo pipefail

WT="${H3_WT:-/Users/figueiredo/Workspace/bythiago-wt-h3db}"
ESPERADA=""
SO_CONFERIR=0
for a in "$@"; do
  case "$a" in
    --so-conferir) SO_CONFERIR=1;;
    *) [ -z "$ESPERADA" ] && ESPERADA="$a";;
  esac
done
[ -n "$ESPERADA" ] || { echo "uso: $0 <trecho_do_nome_da_migration> [--so-conferir]"; exit 2; }

# Teste: H3_LISTA_TESTE=<arquivo> usa essa lista no lugar de link/migration list e nunca roda push.
# 1. precisa ser a worktree
cd "$WT" || { echo "ERRO: worktree $WT não existe"; exit 1; }
[ "$(git rev-parse --show-toplevel)" = "$WT" ] || { echo "ERRO: $WT não é a raiz de uma worktree"; exit 1; }

# 2. ordem das migrations contra origin/staging
git fetch origin staging
REMOTAS=$(git ls-tree --name-only origin/staging supabase/migrations/ | xargs -n1 basename | sort)
LOCAIS=$(ls supabase/migrations | sort)
CASAM=$(echo "$LOCAIS" | grep -F "$ESPERADA" || true)
[ -n "$CASAM" ] || { echo "ERRO: nenhuma migration local contém '$ESPERADA'"; exit 1; }
[ "$(echo "$CASAM" | wc -l | tr -d ' ')" = 1 ] || { echo "ERRO: mais de uma migration local contém '$ESPERADA':"; echo "$CASAM"; exit 1; }
NOSSA="$CASAM"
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

# conferências de dono (SQL Editor, só leitura); a da migration 1 só nela, a C-5 na da RLS
conferencias() {
  case "$NOSSA" in
    *home_vitrine_por_idioma*)
cat <<'SQL'

Cole no SQL Editor (só leitura):

select p.proname, pg_get_userbyid(p.proowner) dono, p.prosecdef from pg_proc p where p.proname in ('youtube_showcase_set','youtube_videos_privacy_apply');
-- esperado: postgres | t nas duas

select site_id, locale, count(*) from youtube_channels where showcase group by 1,2;
-- esperado: 1 por (site, idioma) que tem canal
SQL
;;
    *home_rls_anon_video_publico*)
cat <<'SQL'

Conferência C-5 (terminal; SUPABASE_URL e ANON do apps/web/.env.local):

curl "$SUPABASE_URL/rest/v1/youtube_videos?youtube_video_id=eq.KPn2fK55x-8&select=id" -H "apikey: $ANON"
-- esperado: []
SQL
;;
  esac
}

# filtros sobre a saída de 'migration list' (colunas: Local | Remote | Time)
filtra_so_remoto() { awk -F'|' 'NF>=3 { l=$1; r=$2; gsub(/[ \t]/,"",l); gsub(/[ \t]/,"",r); if (l=="" && r ~ /^[0-9]+$/) print r }'; }
filtra_maior_remoto() { awk -F'|' 'NF>=3 { r=$2; gsub(/[ \t]/,"",r); if (r ~ /^[0-9]+$/) print r }' | sort | tail -1; }
filtra_pendentes() { awk -F'|' 'NF>=3 { l=$1; r=$2; gsub(/[ \t]/,"",l); gsub(/[ \t]/,"",r); if (l ~ /^[0-9]+$/ && r=="") print l }'; }
filtra_aplicada() { awk -F'|' -v ts="$1" 'NF>=3 { r=$2; gsub(/[ \t]/,"",r); if (r==ts) print r }'; }

# 3. vincula (idempotente) e lista TODAS as migrations
if [ -n "${H3_LISTA_TESTE:-}" ]; then
  LISTA=$(cat "$H3_LISTA_TESTE")
else
  npm run db:link:prod </dev/null
  LISTA=$(npx supabase migration list --linked </dev/null)
fi
echo "$LISTA"

SO_REMOTO=$(echo "$LISTA" | filtra_so_remoto)
if [ -n "$SO_REMOTO" ]; then
  echo "ERRO: prod tem migration que esta worktree não tem: $SO_REMOTO. NÃO digite YES e NÃO rode 'migration repair'. Avise o agente."
  exit 1
fi
MAIOR_PROD=$(echo "$LISTA" | filtra_maior_remoto)
if [ -n "$MAIOR_PROD" ] && [ "$MAIOR_PROD" -gt "$TS_NOSSA" ]; then
  echo "ERRO: prod já tem $MAIOR_PROD, mais novo que $NOSSA. Regerar com npm run db:new. NÃO digite YES."
  exit 1
fi

PENDENTES=$(echo "$LISTA" | filtra_pendentes)
if [ -z "$PENDENTES" ]; then
  if [ -n "$(echo "$LISTA" | filtra_aplicada "$TS_NOSSA")" ]; then
    echo "Prod já tem a versão $TS_NOSSA. ATENÇÃO: a frente telegram (feat/telegram-ops) usa as mesmas versões 20261127000001/2/3."
    echo "Se a conferência abaixo NÃO mostrar o esperado, a versão em prod é a do telegram e a nossa foi PULADA: pare e avise o agente (regerar com npm run db:new)."
    conferencias
    exit 0
  fi
  echo "ERRO: nada pendente e $NOSSA não está em prod. Pare e avise o agente."
  exit 1
fi
if [ "$PENDENTES" != "$TS_NOSSA" ]; then
  echo "ERRO: pendente(s) além da nossa ($TS_NOSSA): $(echo $PENDENTES). Pare e pergunte. NÃO digite YES."
  exit 1
fi

# 4. aplica
echo "vai aplicar: $NOSSA"
if [ "$SO_CONFERIR" = 1 ] || [ -n "${H3_LISTA_TESTE:-}" ]; then echo "(--so-conferir: saindo antes do db:push:prod)"; exit 0; fi
npm run db:push:prod

# 5. conferências antes dos tipos: a migration já está em prod
conferencias

# 6. tipos do banco; falha aqui não desfaz a migration
npm run db:types || echo "AVISO: a migration JÁ ESTÁ aplicada em prod. Só os tipos falharam; não rode de novo, avise o agente."
echo "=== diff dos tipos (quem commita: o agente, não o dono) ==="
git --no-pager diff --stat -- apps/web/src/types/database.types.ts
git --no-pager diff -- apps/web/src/types/database.types.ts
