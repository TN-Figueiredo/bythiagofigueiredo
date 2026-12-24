// @vitest-environment node
// Os auxiliares de banco recusam host que não é local ANTES de abrir conexão, sem imprimir URL nem senha. A recusa não
// acontece no import: sem HAS_LOCAL_DB a suíte passa mesmo com a variável de um banco remoto no ambiente.
import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  localSupabaseUrl, localDbUrl, supabaseUrlDoTeste, dbUrlDoTeste, exigeBancoLocalNoAmbiente,
} from '../helpers/db-skip'

const SENHA = 'segredo-que-nao-pode-sair'
const REMOTOS = [
  'https://exemplo.invalid',
  'http://127.0.0.1.exemplo.invalid:54321',
  'http://localhost.exemplo.invalid',
  'http://127.0.0.1@exemplo.invalid',
  `postgresql://localhost:${SENHA}@exemplo.invalid:5432/postgres`,
  `postgresql://postgres:${SENHA}@127.0.0.1:54322/postgres?host=exemplo.invalid`,
  `postgresql://postgres:${SENHA}@127.0.0.1:54322/postgres?hostaddr=203.0.113.1`,
  'postgresql:///postgres',
  '/var/run/postgresql',
  `nao e url ${SENHA}`,
]
const LOCAIS = [
  'http://127.0.0.1:54421',
  'http://localhost:54321',
  'http://LOCALHOST:54321',
  'http://[::1]:54321',
  'postgresql://postgres:postgres@127.0.0.1:54422/postgres',
  'postgres://postgres:postgres@[::1]:54422/postgres',
]

function mensagemDe(fn: () => unknown): string {
  try { fn() } catch (e) { return `${(e as Error).message} ${String((e as Error).cause ?? '')} ${JSON.stringify(e)}` }
  throw new Error('não recusou')
}

describe('banco local: host remoto é recusado', () => {
  it.each(REMOTOS.map((u, i) => [i, u] as const))('remoto %i recusado nas duas variáveis, sem vazar o valor', (_i, url) => {
    for (const [fn, nome] of [
      [() => localSupabaseUrl({ NEXT_PUBLIC_SUPABASE_URL: url }), 'NEXT_PUBLIC_SUPABASE_URL'],
      [() => localDbUrl({ SUPABASE_DB_URL: url }), 'SUPABASE_DB_URL'],
    ] as const) {
      const msg = mensagemDe(fn)
      expect(msg).toContain(nome)
      expect(msg).toContain('não é local')
      expect(msg).not.toContain(SENHA)
      expect(msg).not.toContain('exemplo.invalid')
      expect(msg).not.toContain('203.0.113.1')
    }
  })

  it.each(LOCAIS)('local aceito: %s', (url) => {
    expect(localSupabaseUrl({ NEXT_PUBLIC_SUPABASE_URL: url })).toBe(url)
    expect(localDbUrl({ SUPABASE_DB_URL: url })).toBe(url)
  })

  it('variável ausente ou vazia: padrão 54321 e 54322', () => {
    expect(localSupabaseUrl({})).toBe('http://127.0.0.1:54321')
    expect(localDbUrl({})).toBe('postgresql://postgres:postgres@127.0.0.1:54322/postgres')
    expect(localDbUrl({ SUPABASE_DB_URL: '' })).toBe('postgresql://postgres:postgres@127.0.0.1:54322/postgres')
  })

  it('para constante de módulo: sem HAS_LOCAL_DB devolve um endereço que não resolve; com HAS_LOCAL_DB=1 recusa', () => {
    const env = { NEXT_PUBLIC_SUPABASE_URL: 'https://exemplo.invalid', SUPABASE_DB_URL: 'postgresql://exemplo.invalid/x' }
    for (const fn of [supabaseUrlDoTeste, dbUrlDoTeste]) {
      expect(new URL(fn(env)).hostname).toBe('recusado-banco-nao-local.invalid')
      expect(() => fn({ ...env, HAS_LOCAL_DB: '1' })).toThrow('não é local')
    }
  })

  it('setup: só confere com HAS_LOCAL_DB=1, e confere as três variáveis', () => {
    for (const nome of ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_URL', 'SUPABASE_DB_URL']) {
      expect(() => exigeBancoLocalNoAmbiente({ [nome]: 'https://exemplo.invalid' })).not.toThrow()
      expect(() => exigeBancoLocalNoAmbiente({ HAS_LOCAL_DB: '1', [nome]: 'https://exemplo.invalid' })).toThrow(nome)
    }
    expect(() => exigeBancoLocalNoAmbiente({ HAS_LOCAL_DB: '1' })).not.toThrow()
  })
})

describe('sem banco e com a variável de um host remoto: importar passa, conectar recusa', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('db-seed e limpa-cena', async () => {
    vi.resetModules()
    vi.stubEnv('HAS_LOCAL_DB', '')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://exemplo.invalid')
    vi.stubEnv('SUPABASE_DB_URL', `postgresql://postgres:${SENHA}@exemplo.invalid:5432/postgres`)
    const seed = await import('../helpers/db-seed')
    const limpa = await import('../helpers/limpa-cena')
    expect(new URL(seed.SUPABASE_URL).hostname).toBe('recusado-banco-nao-local.invalid')
    await expect(seed.q('select 1')).rejects.toThrow('SUPABASE_DB_URL')
    await expect(seed.insertAuthUser('a@exemplo.invalid')).rejects.toThrow('não é local')
    await expect(seed.deleteAuthUser('x')).rejects.toThrow('não é local')
    await expect(limpa.apagarSitesDeTeste('false')).rejects.toThrow('não é local')
    await expect(limpa.apagarCanaisDeTeste('false')).rejects.toThrow('não é local')
    // chamado no corpo de `describe` (roda mesmo pulado): não lança, e o cliente aponta para o endereço que não resolve
    expect(() => seed.clienteServico()).not.toThrow()
    await expect(seed.seedDraftPost({} as never)).rejects.toThrow('não é local')
  })
})

describe('banco local: API e banco da mesma pilha', () => {
  const API = 'NEXT_PUBLIC_SUPABASE_URL'
  const rodar = (api?: string, db?: string) => () => exigeBancoLocalNoAmbiente({ HAS_LOCAL_DB: '1', [API]: api, SUPABASE_DB_URL: db })
  const api = (porta: number) => `http://127.0.0.1:${porta}`
  const db = (porta: number) => `postgresql://postgres:${SENHA}@127.0.0.1:${porta}/postgres`

  it('passam: nenhuma exportada (CI), 54321+54322 (CI) e 54421+54422 (bythiago_int)', () => {
    expect(rodar()).not.toThrow()
    expect(rodar(api(54321), db(54322))).not.toThrow()
    expect(rodar(api(54421), db(54422))).not.toThrow()
  })

  it.each([
    ['só a API', api(54421), undefined, 'SUPABASE_DB_URL'],
    ['só o banco', undefined, db(54422), API],
    ['API de outra pilha, banco padrão', api(54421), db(54322), 'SUPABASE_DB_URL'],
    ['API padrão, banco de outra pilha', api(54321), db(54422), API],
  ])('recusa %s e diz qual variável falta, sem o valor', (_caso, a, b, falta) => {
    const msg = mensagemDe(rodar(a, b))
    expect(msg).toContain(`falta exportar ${falta}`)
    expect(msg).not.toContain(SENHA)
    expect(msg).not.toMatch(/127\.0\.0\.1:|544\d\d/)
  })

  it('sem HAS_LOCAL_DB não confere', () => {
    expect(() => exigeBancoLocalNoAmbiente({ [API]: api(54421) })).not.toThrow()
  })
})
