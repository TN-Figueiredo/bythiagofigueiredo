/**
 * Returns true when tests should SKIP because there's no local Supabase available.
 * Used with vitest's `describe.skipIf(skipIfNoLocalDb())`.
 *
 * Local dev: `npm run db:start && HAS_LOCAL_DB=1 npm test`
 * CI:        `npm test` → HAS_LOCAL_DB unset → tests skip.
 */
export function skipIfNoLocalDb(): boolean {
  return process.env.HAS_LOCAL_DB !== '1'
}

/**
 * Returns true when tests should SKIP because GoTrue (Supabase Auth) is not running.
 * Use for suites that need the live auth admin API — e.g. `auth.admin.createUser` AND
 * an adapter that internally calls `getUserById` (a hand-inserted auth.users row fails
 * GoTrue's loader, so those suites genuinely require the service, not just a DB row).
 *
 * CI starts Supabase with `--exclude gotrue` and sets SUPABASE_EXCLUDE_GOTRUE=true, so
 * these suites skip there; locally (full `supabase start`) the var is unset → they run.
 */
export function skipIfNoGoTrue(): boolean {
  return skipIfNoLocalDb() || process.env.SUPABASE_EXCLUDE_GOTRUE === 'true'
}

/**
 * Resolves the local Supabase JWT secret. Priority:
 *   1. process.env.SUPABASE_JWT_SECRET (explicit override, CI-friendly)
 *   2. The stable CLI default ('super-secret-jwt-token-with-at-least-32-characters-long')
 */
export function getLocalJwtSecret(): string {
  if (process.env.SUPABASE_JWT_SECRET) return process.env.SUPABASE_JWT_SECRET
  return 'super-secret-jwt-token-with-at-least-32-characters-long'
}

const HOSTS_LOCAIS = new Set(['127.0.0.1', 'localhost', '[::1]'])
/** `.invalid` nunca resolve: quem usar este endereço falha sem sair da máquina. */
const URL_RECUSADA = 'http://recusado-banco-nao-local.invalid'
const DB_URL_RECUSADA = 'postgresql://recusado-banco-nao-local.invalid:1/postgres'

type Env = Record<string, string | undefined>

/**
 * Recusa endereço de banco que não seja desta máquina (os `.env.local` podem apontar para produção). A mensagem leva só o
 * nome da variável: nunca a URL, o host ou a senha. `?host=` é recusado porque o `pg` o prefere ao host da URL.
 */
function exigeHostLocal(url: string, variavel: string): string {
  let u: URL | null = null
  try { u = new URL(url) } catch { /* o erro do parser carrega a URL inteira: não repassar */ }
  const local = u !== null
    && ['http:', 'https:', 'postgres:', 'postgresql:'].includes(u.protocol)
    && HOSTS_LOCAIS.has(u.hostname.toLowerCase())
    && !u.searchParams.has('host') && !u.searchParams.has('hostaddr')
  if (!local) throw new Error(`banco de teste recusado: o host de ${variavel} não é local (só 127.0.0.1, localhost ou ::1)`)
  return url
}

/** Para constante de módulo: o import não quebra a suíte sem banco; com HAS_LOCAL_DB=1 recusa de uma vez. */
function seguraNoImport(ler: () => string, recusada: string, env: Env): string {
  try { return ler() } catch (e) {
    if (env.HAS_LOCAL_DB === '1') throw e
    return recusada
  }
}

/** Padrão do `supabase start` local. */
export const LOCAL_SUPABASE_URL_DEFAULT = 'http://127.0.0.1:54321'
export const LOCAL_DB_URL_DEFAULT = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'

/**
 * URL da API do banco local dos testes de integração. Vem de NEXT_PUBLIC_SUPABASE_URL (a mesma variável que o código sob
 * teste lê, ver `test/setup.ts`), para um banco de outra porta (`bythiago_int`, 54421) funcionar; sem ela, o padrão.
 */
export function localSupabaseUrl(env: Env = process.env): string {
  return exigeHostLocal(env.NEXT_PUBLIC_SUPABASE_URL || LOCAL_SUPABASE_URL_DEFAULT, 'NEXT_PUBLIC_SUPABASE_URL')
}

/** Conexão direta do banco local (SUPABASE_DB_URL; sem ela, o padrão). Recusa host remoto. */
export function localDbUrl(env: Env = process.env): string {
  return exigeHostLocal(env.SUPABASE_DB_URL || LOCAL_DB_URL_DEFAULT, 'SUPABASE_DB_URL')
}

export function supabaseUrlDoTeste(env: Env = process.env): string {
  return seguraNoImport(() => localSupabaseUrl(env), URL_RECUSADA, env)
}

export function dbUrlDoTeste(env: Env = process.env): string {
  return seguraNoImport(() => localDbUrl(env), DB_URL_RECUSADA, env)
}

/**
 * Chamado por `test/setup.ts`: com HAS_LOCAL_DB=1 os testes de banco vão rodar, e o código sob teste lê estas variáveis
 * direto (não passa pelos auxiliares). Sem HAS_LOCAL_DB não confere nada.
 */
export function exigeBancoLocalNoAmbiente(env: Env = process.env): void {
  if (env.HAS_LOCAL_DB !== '1') return
  for (const nome of ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_URL', 'SUPABASE_DB_URL']) {
    const v = env[nome]
    if (v) exigeHostLocal(v, nome)
  }
  exigeMesmaPilha(env)
}

/**
 * Uma URL sozinha (ou par trocado) mandaria a outra metade para a pilha padrão, que nesta máquina pode ser o banco de outro
 * projeto. Ou as duas ficam na pilha padrão (54321 e 54322, a CI), ou nenhuma. A mensagem leva só o nome da variável.
 */
function exigeMesmaPilha(env: Env): void {
  const apiPadrao = new URL(env.NEXT_PUBLIC_SUPABASE_URL || LOCAL_SUPABASE_URL_DEFAULT).port === new URL(LOCAL_SUPABASE_URL_DEFAULT).port
  const dbPadrao = new URL(env.SUPABASE_DB_URL || LOCAL_DB_URL_DEFAULT).port === new URL(LOCAL_DB_URL_DEFAULT).port
  if (apiPadrao === dbPadrao) return
  const falta = apiPadrao ? 'NEXT_PUBLIC_SUPABASE_URL' : 'SUPABASE_DB_URL'
  throw new Error(`banco de teste recusado: API e banco de pilhas diferentes; falta exportar ${falta} (ausente ou na porta padrão)`)
}
