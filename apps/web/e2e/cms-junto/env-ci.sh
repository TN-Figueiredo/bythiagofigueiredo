#!/usr/bin/env bash
# Só para a CI: grava apps/web/.env.test com as chaves do Supabase LOCAL recém-subido, mascaradas no log.
set -euo pipefail
cd "$(dirname "$0")/../.."
[ "${CI:-}" = true ] || { echo "PAREI: só roda na CI (sobrescreveria o seu .env.test)" >&2; exit 1; }
status=$(npx --yes supabase@2.98.2 status -o env)
pega() { sed -n "s/^$1=\"\{0,1\}\([^\"]*\)\"\{0,1\}\$/\1/p" <<<"$status"; }
anon=$(pega ANON_KEY)
service=$(pega SERVICE_ROLE_KEY)
[ -n "$anon" ] && [ -n "$service" ] || { echo "PAREI: supabase status não devolveu as chaves" >&2; exit 1; }
echo "::add-mask::$anon"
echo "::add-mask::$service"
cat > .env.test <<FIM
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=$anon
SUPABASE_SERVICE_ROLE_KEY=$service
HAS_LOCAL_DB=1
NEXT_PUBLIC_DEV_SITE_HOSTNAME=localhost
NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA
TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
NEXT_PUBLIC_LGPD_BANNER_ENABLED=true
CRON_SECRET=e2e-cron-local
FIM
