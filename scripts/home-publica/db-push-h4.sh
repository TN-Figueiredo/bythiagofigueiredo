#!/bin/bash
# Aplica a migration newsletter_types.is_internal (H4) em PROD, a partir da worktree onde ela existe.
# Uso: bash db-push-h4.sh <trecho do nome da migration> [--so-conferir]
# --so-conferir (em qualquer posição): faz os passos 1 a 3 e sai antes do db:push:prod.
set -euo pipefail

WT="${H4_WT:-/Users/figueiredo/Workspace/bythiago-wt-h4}"
ESPERADA=""
SO_CONFERIR=0
for a in "$@"; do
  case "$a" in
    --so-conferir) SO_CONFERIR=1;;
    *) [ -z "$ESPERADA" ] && ESPERADA="$a";;
  esac
done
[ -n "$ESPERADA" ] || { echo "uso: $0 <trecho_do_nome_da_migration> [--so-conferir]"; exit 2; }

# Decide o destino do diff de db:types (stdin = 'git diff -U0'; $1 = 1 se o arquivo já estava modificado antes).
# Código 0 = o agente commita; 1 = descartar (diff alheio); 2 = não descartar (edição pendente do dono).
decide_tipos() {
  local DIFF ADIC OUTRAS
  DIFF=$(cat)
  if [ -z "$DIFF" ]; then echo "db:types: sem diff (o arquivo não mudou); confira se os tipos já têm is_internal."; return 3; fi
  ADIC=$(echo "$DIFF" | grep -E '^\+[^+]' || true)
  if echo "$ADIC" | grep -qE '^\+\s+is_internal\??: boolean'; then
    OUTRAS=$(echo "$DIFF" | grep -E '^[+-][^+-]' | grep -vcE '\bis_internal\b' || true)
    if [ "$OUTRAS" = 0 ]; then echo "O diff traz só is_internal: o agente commita."
    else echo "O diff traz is_internal e mais $OUTRAS linha(s) alheia(s) (drift): o agente decide o que entra."; fi
    return 0
  fi
  if [ "${1:-0}" = 1 ]; then echo "AVISO: o arquivo já estava modificado antes do db:types e o diff não traz is_internal; nada descartado, o agente decide."; return 2; fi
  echo "db:types: diff sem is_internal descartado (alheio)."
  return 1
}

# Fecha o fluxo dos tipos. $1 = TIPOS_OK (0 se o db:types falhou), $2 = código do decide_tipos. Devolve o exit do script.
fecha_tipos() {
  if [ "$1" = 0 ]; then echo "ATENÇÃO: tipos NÃO regerados (a migration está OK em prod). Avise o agente."; return 4; fi
  [ "$2" = 2 ] && return 2
  return 0
}

# Testes (nunca tocam rede, git remoto nem produção):
#   H4_LISTA_TESTE=<arquivo>  lista no lugar de link/migration list; nunca roda push.
#   H4_REMOTAS_TESTE=<arquivo> nomes das migrations de origin/staging (um por linha) no lugar do fetch.
#   H4_CURL_TESTE=<arquivo>   corpo da resposta da conferência no lugar do curl.
#   H4_DIFF_TESTE=<arquivo>   (+ H4_SUJO_TESTE=0|1) só roda decide_tipos e sai com o código dela.
#   H4_TIPOS_OK_TESTE=0|1     (com H4_DIFF_TESTE) simula o resultado do db:types e sai com o código final.
# Variáveis de teste só valem em modo teste (H4_LISTA_TESTE; ou H4_SUJO_TESTE para o diff); fora dele, recusa.
if [ -n "${H4_CURL_TESTE:-}${H4_REMOTAS_TESTE:-}" ] && [ -z "${H4_LISTA_TESTE:-}" ]; then
  echo "ERRO: H4_CURL_TESTE/H4_REMOTAS_TESTE só valem em modo teste (H4_LISTA_TESTE). Rode 'unset H4_CURL_TESTE H4_REMOTAS_TESTE'."; exit 2
fi
if [ -n "${H4_DIFF_TESTE:-}${H4_TIPOS_OK_TESTE:-}" ] && [ -z "${H4_SUJO_TESTE:-}" ]; then
  echo "ERRO: H4_DIFF_TESTE/H4_TIPOS_OK_TESTE só valem em modo teste (H4_SUJO_TESTE). Rode 'unset H4_DIFF_TESTE H4_TIPOS_OK_TESTE'."; exit 2
fi
if [ -n "${H4_DIFF_TESTE:-}" ]; then
  rc=0; decide_tipos "${H4_SUJO_TESTE:-0}" < "$H4_DIFF_TESTE" || rc=$?
  if [ -n "${H4_TIPOS_OK_TESTE:-}" ]; then fecha_tipos "$H4_TIPOS_OK_TESTE" "$rc" || exit $?; exit 0; fi
  exit "$rc"
fi
# 1. precisa ser a worktree
cd "$WT" || { echo "ERRO: worktree $WT não existe"; exit 1; }
[ "$(git rev-parse --show-toplevel)" = "$WT" ] || { echo "ERRO: $WT não é a raiz de uma worktree"; exit 1; }

# 2. ordem das migrations contra origin/staging
if [ -n "${H4_LISTA_TESTE:-}" ]; then
  REMOTAS=$(sort "${H4_REMOTAS_TESTE:?H4_REMOTAS_TESTE obrigatório com H4_LISTA_TESTE}")
else
  git fetch origin staging
  REMOTAS=$(git ls-tree --name-only origin/staging supabase/migrations/ | xargs -n1 basename | sort)
fi
[ -n "$REMOTAS" ] || { echo "ERRO: lista de migrations de origin/staging vazia; sem ela o portão de ordem não decide. NÃO digite YES."; exit 1; }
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

# conferência de dono: lê newsletter_types pela API anon (a chave nunca é ecoada). DECIDE: devolve 0 só com prova.
conferencias() {
  local ENVF="${H4_ENV_FILE:-$WT/apps/web/.env.local}" U ANON R
  U=$(grep -E '^NEXT_PUBLIC_SUPABASE_URL=' "$ENVF" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"' || true)
  ANON=$(grep -E '^NEXT_PUBLIC_SUPABASE_ANON_KEY=' "$ENVF" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"' || true)
  if [ -z "$U" ] || [ -z "$ANON" ]; then
    echo "ERRO: sem NEXT_PUBLIC_SUPABASE_URL/ANON_KEY em $ENVF; conferência manual pendente (sem prova). Rode no SQL Editor: select id, is_internal from newsletter_types;"
    return 3
  fi
  echo
  echo "Conferência (newsletter_types):"
  if [ -n "${H4_CURL_TESTE:-}" ]; then R=$(cat "$H4_CURL_TESTE")
  else
    R=$(curl -sS --max-time 20 "$U/rest/v1/newsletter_types?select=id,is_internal&order=sort_order,id" -H "apikey: $ANON" -H "Authorization: Bearer $ANON") \
      || { echo "ERRO: curl falhou (rede?); sem prova. Se o push já rodou, a migration pode estar em prod: não rode de novo. Confira no SQL Editor: select id, is_internal from newsletter_types;"; return 1; }
  fi
  echo "$R"
  case "$R" in *'"42703"'*)
    echo "ERRO: is_internal NÃO existe em prod. Ou a migration não foi aplicada, ou a versão em prod é de OUTRA migration (o db push casa só a versão e pulou a nossa). NÃO rode de novo; avise o agente (regerar com npm run db:new após rebase)."
    return 1;; esac
  case "$R" in *'"is_internal"'*) ;; *) echo "ERRO: resposta inesperada da conferência; sem prova. Avise o agente."; return 1;; esac
  case "$R" in
    *'"id":"test-daily-validation","is_internal":true'*) echo "OK: tipo de teste marcado is_internal=true.";;
    *'test-daily-validation'*) echo "ERRO: test-daily-validation existe e NÃO está is_internal=true. Avise o agente."; return 1;;
    *) echo "OK parcial: a coluna existe, mas o update do tipo de teste não é verificável (tipo inativo, P12). Rode no SQL Editor: select id, is_internal from newsletter_types where id = 'test-daily-validation';";;
  esac
  cat <<'TXT'
-- esperado: 3 objetos; test-daily-validation com "is_internal":true, os outros false.
-- Se o tipo de teste estiver desativado (P12): 2 objetos (a policy só mostra active = true de site visível).
-- {"code":"42703"...} = migration NÃO aplicada.
TXT
  return 0
}

# filtros sobre a saída de 'migration list' (colunas: Local | Remote | Time)
filtra_so_remoto() { awk -F'|' 'NF>=3 { l=$1; r=$2; gsub(/[ \t]/,"",l); gsub(/[ \t]/,"",r); if (l=="" && r ~ /^[0-9]+$/) print r }'; }
filtra_maior_remoto() { awk -F'|' 'NF>=3 { r=$2; gsub(/[ \t]/,"",r); if (r ~ /^[0-9]+$/) print r }' | sort | tail -1; }
filtra_pendentes() { awk -F'|' 'NF>=3 { l=$1; r=$2; gsub(/[ \t]/,"",l); gsub(/[ \t]/,"",r); if (l ~ /^[0-9]+$/ && r=="") print l }'; }
filtra_aplicada() { awk -F'|' -v ts="$1" 'NF>=3 { r=$2; gsub(/[ \t]/,"",r); if (r==ts) print r }'; }

# 3. vincula (idempotente) e lista TODAS as migrations
if [ -n "${H4_LISTA_TESTE:-}" ]; then
  LISTA=$(cat "$H4_LISTA_TESTE")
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
    echo "Prod já tem a versão $TS_NOSSA. Conferência abaixo: se NÃO mostrar o esperado, pare e avise o agente."
    conferencias || { rc=$?; echo "A conferência NÃO provou o dado (código $rc)."; exit "$rc"; }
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
if [ "$SO_CONFERIR" = 1 ] || [ -n "${H4_LISTA_TESTE:-}" ]; then echo "(--so-conferir: saindo antes do db:push:prod)"; exit 0; fi
npm run db:push:prod

# 5. conferências antes dos tipos: a migration já está em prod
conferencias || { rc=$?; echo "A migration JÁ foi aplicada em prod; só a conferência falhou (código $rc). Não rode de novo; avise o agente."; exit "$rc"; }

# 6. tipos do banco; falha aqui não desfaz a migration
T=apps/web/src/types/database.types.ts
SUJO_ANTES=0; git diff --quiet -- "$T" || SUJO_ANTES=1
TIPOS_OK=1
npm run db:types || { TIPOS_OK=0; echo "AVISO: a migration JÁ ESTÁ aplicada em prod. Só os tipos falharam; não rode de novo, avise o agente."; }
echo "=== diff dos tipos (quem commita: o agente, não o dono) ==="
git --no-pager diff --stat -- "$T"
rc=0
git --no-pager diff -U0 -- "$T" | decide_tipos "$SUJO_ANTES" || rc=$?
case "$rc" in
  0) git --no-pager diff --stat -- "$T";;
  1) git checkout -- "$T";;
esac
fecha_tipos "$TIPOS_OK" "$rc"
