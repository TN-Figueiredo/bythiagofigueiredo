# Use com `source`, dentro do shell que vai subir o servidor. Não imprime valor nenhum.
# Parte do apps/web/.env.test (Supabase LOCAL) e falsifica o resto. A árvore servida NÃO pode ter .env.local.
_AQUI="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
set -a; source "$_AQUI/../../.env.test"; set +a
unset NODE_ENV SENTRY_DSN NEXT_PUBLIC_SENTRY_DSN SENTRY_AUTH_TOKEN SENTRY_READ_TOKEN YOUTUBE_API_KEY BLOB_READ_WRITE_TOKEN \
  GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET META_APP_ID META_APP_SECRET INSTAGRAM_APP_SECRET SOCIAL_MASTER_KEY \
  TELEGRAM_BOT_TOKEN TELEGRAM_WEBHOOK_SECRET OBS_ARQUIVO_DB_URL ALLOW_LOCAL_NEWSLETTER_SEND LGPD_CRON_SWEEP_ENABLED
export EMAIL_PROVIDER=ses AWS_SES_REGION=sa-east-1 AWS_SES_ACCESS_KEY_ID=LOCALDUMMY AWS_SES_SECRET_ACCESS_KEY=localdummy
export AWS_ENDPOINT_URL_SESV2=http://127.0.0.1:3098 SES_DEFAULT_CONFIG_SET=e2e SES_MARKETING_CONFIG_SET=e2e SES_TRANSACTIONAL_CONFIG_SET=e2e
export NTFY_URL=http://127.0.0.1:9 CRON_SECRET=e2e-cron-local NEXT_TELEMETRY_DISABLED=1
export NEXT_PUBLIC_APP_URL=http://localhost:3997 NEXT_PUBLIC_API_URL=http://localhost:3333 NEXT_PUBLIC_DEV_SITE_HOSTNAME=localhost
# sem site key o login não monta o widget do Turnstile: nenhuma chamada à Cloudflare
export NEXT_PUBLIC_TURNSTILE_SITE_KEY= TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
export TRAVA_LOG="${TRAVA_LOG:-/tmp/cms-junto-rede.log}"
export NODE_OPTIONS="--require $_AQUI/trava-rede.cjs"
