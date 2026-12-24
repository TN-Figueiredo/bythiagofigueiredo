// Os auxiliares de banco da api recusam host que não é local, sem imprimir URL nem senha. A recusa não acontece no import.
import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  localSupabaseUrl, localDbUrl, supabaseUrlDoTeste, dbUrlDoTeste, exigeBancoLocalNoAmbiente,
} from './helpers/db-skip'

const SENHA = 'segredo-que-nao-pode-sair'
const REMOTOS = [
  'https://exemplo.invalid',
  'http://127.0.0.1.exemplo.invalid:54321',
  'http://127.0.0.1@exemplo.invalid',
  `postgresql://postgres:${SENHA}@127.0.0.1:54322/postgres?host=exemplo.invalid`,
  'postgresql:///postgres',
  `nao e url ${SENHA}`,
]

describe('banco local (api): host remoto é recusado', () => {
  afterEach(() => vi.unstubAllEnvs())

  it.each(REMOTOS.map((u, i) => [i, u] as const))('remoto %i recusado, sem vazar o valor', (_i, url) => {
    for (const fn of [() => localSupabaseUrl({ SUPABASE_URL: url }), () => localDbUrl({ SUPABASE_DB_URL: url })]) {
      let msg = ''
      try { fn() } catch (e) { msg = `${(e as Error).message} ${JSON.stringify(e)}` }
      expect(msg).toContain('não é local')
      expect(msg).not.toContain(SENHA)
      expect(msg).not.toContain('exemplo.invalid')
    }
  })

  it('variável ausente: padrão; local de outra porta: a variável', () => {
    expect(localSupabaseUrl({})).toBe('http://127.0.0.1:54321')
    expect(localDbUrl({})).toBe('postgresql://postgres:postgres@127.0.0.1:54322/postgres')
    expect(localSupabaseUrl({ SUPABASE_URL: 'http://[::1]:54421' })).toBe('http://[::1]:54421')
    expect(localDbUrl({ SUPABASE_DB_URL: 'postgresql://localhost:54422/postgres' })).toBe('postgresql://localhost:54422/postgres')
  })

  it('constante de módulo e setup', () => {
    const env = { SUPABASE_URL: 'https://exemplo.invalid', SUPABASE_DB_URL: 'postgresql://exemplo.invalid/x' }
    for (const fn of [supabaseUrlDoTeste, dbUrlDoTeste]) {
      expect(new URL(fn(env)).hostname).toBe('recusado-banco-nao-local.invalid')
      expect(() => fn({ ...env, HAS_LOCAL_DB: '1' })).toThrow('não é local')
    }
    expect(() => exigeBancoLocalNoAmbiente(env)).not.toThrow()
    expect(() => exigeBancoLocalNoAmbiente({ ...env, HAS_LOCAL_DB: '1' })).toThrow('não é local')
  })

  it('sem banco, importar local-supabase com host remoto passa', async () => {
    vi.resetModules()
    vi.stubEnv('HAS_LOCAL_DB', '')
    vi.stubEnv('SUPABASE_URL', 'https://exemplo.invalid')
    vi.stubEnv('SUPABASE_DB_URL', 'postgresql://exemplo.invalid/x')
    const m = await import('./helpers/local-supabase')
    expect(new URL(m.SUPABASE_URL).hostname).toBe('recusado-banco-nao-local.invalid')
    expect(new URL(m.PG_URL).hostname).toBe('recusado-banco-nao-local.invalid')
  })
})

describe('banco local: API e banco da mesma pilha', () => {
  const API = 'SUPABASE_URL'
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
    let msg = ''
    try { rodar(a, b)() } catch (e) { msg = `${(e as Error).message} ${JSON.stringify(e)}` }
    expect(msg).toContain(`falta exportar ${falta}`)
    expect(msg).not.toContain(SENHA)
    expect(msg).not.toMatch(/127\.0\.0\.1:|544\d\d/)
  })

  it('sem HAS_LOCAL_DB não confere', () => {
    expect(() => exigeBancoLocalNoAmbiente({ [API]: api(54421) })).not.toThrow()
  })
})
