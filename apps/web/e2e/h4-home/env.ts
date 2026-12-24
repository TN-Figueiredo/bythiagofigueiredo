/** Ambiente do servidor do e2e da home. Lê o .env.test, recusa banco remoto e falsifica tudo que sai da máquina. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const APP_PORT = 3097
export const SES_PORT = 3098
export const APP_URL = `http://localhost:${APP_PORT}`

for (const line of readFileSync(resolve(__dirname, '../../.env.test'), 'utf-8').split('\n')) {
  const m = /^\s*([A-Z0-9_]+)\s*=(.*)$/.exec(line)
  if (m && !(m[1]! in process.env)) process.env[m[1]!] = m[2]!.trim()
}

const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(sbUrl)) {
  throw new Error('e2e da home só roda contra o Supabase local: confira NEXT_PUBLIC_SUPABASE_URL no .env.test')
}

const DO_ENV_TEST = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'NEXT_PUBLIC_TURNSTILE_SITE_KEY',
  'TURNSTILE_SECRET_KEY',
  'NEXT_PUBLIC_DEV_SITE_HOSTNAME',
  'NEXT_PUBLIC_LGPD_BANNER_ENABLED',
] as const

export const ENV_SERVIDOR: Record<string, string> = {
  ...Object.fromEntries(DO_ENV_TEST.map((k) => [k, process.env[k] ?? ''])),
  NEXT_PUBLIC_APP_URL: APP_URL,
  CRON_SECRET: 'e2e-cron-local',
  // E-mail simulado: chaves falsas E endpoint local. Variável já presente vence o .env.local no Next.
  EMAIL_PROVIDER: 'ses',
  AWS_SES_REGION: 'sa-east-1',
  AWS_SES_ACCESS_KEY_ID: 'LOCALDUMMY',
  AWS_SES_SECRET_ACCESS_KEY: 'localdummy',
  AWS_ENDPOINT_URL_SESV2: `http://127.0.0.1:${SES_PORT}`,
  SES_DEFAULT_CONFIG_SET: 'e2e',
  SES_TRANSACTIONAL_CONFIG_SET: 'e2e',
  SES_MARKETING_CONFIG_SET: 'e2e',
  NTFY_URL: 'http://127.0.0.1:9',
  SENTRY_DSN: '',
  NEXT_PUBLIC_SENTRY_DSN: '',
  SENTRY_AUTH_TOKEN: '',
  YOUTUBE_API_KEY: '',
  META_APP_SECRET: '',
  BLOB_READ_WRITE_TOKEN: '',
  ALLOW_LOCAL_NEWSLETTER_SEND: '',
  LGPD_CRON_SWEEP_ENABLED: '',
  SOCIAL_MASTER_KEY: '',
  NEXT_PUBLIC_API_URL: 'http://127.0.0.1:9',
}
