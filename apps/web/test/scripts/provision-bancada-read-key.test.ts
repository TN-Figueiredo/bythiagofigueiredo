// @vitest-environment node
// Script que grava no banco de produção: aqui só banco de mentira, injetado. Nada de rede, nada de .env.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { executar, type Deps } from '../../scripts/provision-bancada-read-key'

type Linha = Record<string, unknown>
const AGORA = Date.parse('2026-12-23T15:00:00Z')
const SITE = 'site-1'
const PROJETO = 'https://novkqtvcnsiwhkxihurk.supabase.co'
const SH = '/repo/apps/web/scripts/bancada-chave.sh'
const linha = (id: string, extra: Linha = {}): Linha => ({
  id, site_id: SITE, name: `cowork-${id}`, permissions: ['read', 'write'], expires_at: null, revoked_at: null,
  user_id: null, created_by: null, created_at: '2026-01-01T00:00:00+00:00', last_used_at: null, key_hash: `hash-${id}`, ...extra,
})

interface Ganchos {
  insert?: 'sem-resposta-gravou' | 'sem-resposta-nao-gravou' | 'erro'
  releituraFalha?: boolean
  depoisDeGravar?: (linhas: Linha[]) => void
  semExpiresAt?: boolean
  updateFalha?: 'gravou' | 'nao-gravou' | 'erro'
  fotoDepoisFalha?: boolean
  contagemErrada?: boolean
}

function bancoDeMentira(linhas: Linha[], sites: Linha[] = [{ id: SITE, domains: ['bythiagofigueiredo.com'] }], g: Ganchos = {}) {
  const escritas: { op: string; valores: Linha; filtros: unknown[][] }[] = []
  const selects: string[] = []
  const from = (tabela: string) => {
    const filtros: unknown[][] = []
    let op = 'select'
    let valores: Linha = {}
    let colunas = ''
    const rodar = () => {
      const base = tabela === 'sites' ? sites : linhas
      const casa = (l: Linha) => filtros.every(([tipo, c, v]) =>
        tipo === 'contains' ? (v as string[]).every((x) => (l[c as string] as string[]).includes(x)) : (l[c as string] ?? null) === v)
      if (op === 'insert') {
        escritas.push({ op, valores, filtros })
        if (g.insert === 'erro') return { data: null, error: { code: '23505', message: `Key (key_hash)=(${String(valores.key_hash)})` } }
        if (g.insert !== 'sem-resposta-nao-gravou') {
          linhas.push(linha('nova', { ...valores }))
          g.depoisDeGravar?.(linhas)
        }
        if (g.insert) throw new Error(`timeout ${String(valores.key_hash)}`)
        return { data: null, error: null }
      }
      if (op === 'update') {
        escritas.push({ op, valores, filtros })
        if (g.updateFalha === 'erro') return { data: null, error: { code: '57014' } }
        if (g.updateFalha !== 'nao-gravou') {
          linhas.filter(casa).forEach((l) => Object.assign(l, valores))
          g.depoisDeGravar?.(linhas)
        }
        if (g.updateFalha) throw new Error('timeout')
        return { data: null, error: null }
      }
      selects.push(colunas)
      if (g.semExpiresAt && colunas.includes('expires_at')) return { data: null, error: { code: '42703' }, count: null }
      if (g.releituraFalha && filtros.some(([, c]) => c === 'key_hash')) return { data: null, error: { code: '57014' }, count: null }
      const foto = colunas.includes('expires_at')
      if (g.fotoDepoisFalha && foto && escritas.length) return { data: null, error: { code: '57P01' }, count: null }
      const achadas = base.filter(casa)
      const data = achadas.map((l) => Object.fromEntries(colunas.split(',').map((c) => [c.trim(), structuredClone(l[c.trim()] ?? null)])))
      return { data, error: null, count: achadas.length + (g.contagemErrada && foto ? 1 : 0) }
    }
    const q = {
      select(c: string) { colunas = c; return q },
      insert(v: Linha) { op = 'insert'; valores = v; return q },
      update(v: Linha) { op = 'update'; valores = v; return q },
      eq(c: string, v: unknown) { filtros.push(['eq', c, v]); return q },
      is(c: string, v: unknown) { filtros.push(['is', c, v]); return q },
      contains(c: string, v: unknown) { filtros.push(['contains', c, v]); return q },
      then(ok: (v: unknown) => unknown, falha?: (e: unknown) => unknown) {
        return new Promise((r) => r(rodar())).then(ok, falha)
      },
    }
    return q
  }
  return { db: { from } as unknown as Deps['db'], linhas, escritas, selects }
}

let pasta: string
let destino: string
let saida: string[]
let chaves: string[]
let esperas: number[]
beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'bancada-chave-'))
  destino = join(pasta, '.config', 'media-production', 'cms.env')
  saida = []
  chaves = []
  esperas = []
})
afterEach(() => rmSync(pasta, { recursive: true, force: true }))

async function rodar(args: string[], banco: ReturnType<typeof bancoDeMentira>, extra: Partial<Deps> = {}) {
  const codigo = await executar(args, {
    comando: SH,
    db: banco.db,
    projetoUrl: PROJETO,
    destino,
    agora: () => AGORA,
    aleatorio: (n) => { const b = randomBytes(n); chaves.push('pk_prod_' + b.toString('hex')); return b },
    dormir: async (ms) => { esperas.push(ms) },
    dizer: (t) => { saida.push(t) },
    ...extra,
  })
  // Nenhum PAROU (fora o de uso) pode mandar colar `<id>`: o zsh não aceita.
  if (codigo !== 2) for (const t of saida) if (t.startsWith('PAROU')) expect(t).not.toMatch(/<|>/)
  return codigo
}
const texto = () => saida.join('\n')
const chaveDoArquivo = () => /^CMS_CHAVE=(.+)$/m.exec(readFileSync(destino, 'utf8'))![1]!
const sha = (t: string) => createHash('sha256').update(t).digest('hex')
function semSegredo() {
  for (const c of chaves) {
    expect(texto()).not.toContain(c)
    expect(texto()).not.toContain(sha(c))
  }
  expect(texto()).not.toContain('pk_prod_')
  expect(texto()).not.toContain('hash-')
}

describe('criação', () => {
  it('sem opção é --seco: mostra e não grava nada', async () => {
    const b = bancoDeMentira([linha('a')])
    expect(await rodar([], b)).toBe(0)
    expect(b.escritas).toEqual([])
    expect(existsSync(join(pasta, '.config'))).toBe(false)
    expect(chaves).toEqual([])
    expect(texto()).toContain('nada foi gravado')
    expect(texto()).toContain('bancada-leitura-20261223')
    semSegredo()
  })

  it('--criar --seco também não grava', async () => {
    const b = bancoDeMentira([linha('a')])
    expect(await rodar(['--criar', '--seco'], b)).toBe(0)
    expect(b.escritas).toEqual([])
    expect(existsSync(destino)).toBe(false)
  })

  it('--criar grava só read, 180 dias, arquivo 0600 e nunca mostra chave nem hash', async () => {
    const b = bancoDeMentira([linha('a'), linha('b', { revoked_at: '2026-02-01T00:00:00+00:00' })])
    expect(await rodar(['--criar'], b)).toBe(0)
    expect(b.escritas).toHaveLength(1)
    expect(b.escritas[0]!.valores).toEqual({
      site_id: SITE,
      name: 'bancada-leitura-20261223',
      key_hash: sha(chaveDoArquivo()),
      permissions: ['read'],
      expires_at: new Date(AGORA + 180 * 86_400_000).toISOString(),
    })
    expect(chaveDoArquivo()).toMatch(/^pk_prod_[0-9a-f]{64}$/)
    expect(readFileSync(destino, 'utf8')).toContain('CMS_URL=https://bythiagofigueiredo.com\n')
    expect(statSync(destino).mode & 0o777).toBe(0o600)
    expect(texto()).toContain('nova')
    expect(texto()).toContain(destino)
    expect(b.selects.join()).not.toContain('key_hash')
    expect(esperas).toEqual([])
    semSegredo()
  })

  it.each([
    ['projeto errado', () => bancoDeMentira([]), { projetoUrl: 'http://127.0.0.1:54321' }],
    ['nenhum site', () => bancoDeMentira([], []), {}],
    ['dois sites', () => bancoDeMentira([], [
      { id: 's1', domains: ['bythiagofigueiredo.com'] }, { id: 's2', domains: ['bythiagofigueiredo.com'] },
    ]), {}],
    ['sem a coluna expires_at', () => bancoDeMentira([], undefined, { semExpiresAt: true }), {}],
    ['chave ativa do mesmo prefixo', () => bancoDeMentira([linha('velha', { name: 'bancada-leitura-20260101' })]), {}],
    ['ativa com validade futura', () => bancoDeMentira([linha('velha', { name: 'bancada-leitura-20260101', expires_at: '2027-01-01T00:00:00+00:00' })]), {}],
  ])('para: %s', async (_n, montar, extra) => {
    for (const args of [['--seco'], ['--criar']]) {
      saida = []
      const b = montar()
      expect(await rodar(args, b, extra)).toBe(1)
      expect(b.escritas).toEqual([])
      expect(existsSync(destino)).toBe(false)
      expect(texto()).toContain('PAROU')
      semSegredo()
    }
  })

  it('cada ativa que impede vem com o comando pronto de revogar', async () => {
    await rodar([], bancoDeMentira([
      linha('velha', { name: 'bancada-leitura-20260101' }), linha('outra', { name: 'bancada-leitura-20260201' }),
    ]))
    expect(texto()).toContain(`bash ${SH} --revogar velha`)
    expect(texto()).toContain(`bash ${SH} --revogar outra`)
  })

  it('vencida ou revogada do mesmo prefixo não impede', async () => {
    const b = bancoDeMentira([
      linha('v', { name: 'bancada-leitura-20260101', expires_at: '2026-07-01T00:00:00+00:00' }),
      linha('r', { name: 'bancada-leitura-20260201', revoked_at: '2026-03-01T00:00:00+00:00' }),
    ])
    expect(await rodar(['--criar'], b)).toBe(0)
  })

  it('arquivo que já existe para e não é tocado', async () => {
    mkdirSync(join(pasta, '.config', 'media-production'), { recursive: true })
    writeFileSync(destino, 'antigo\n')
    const b = bancoDeMentira([])
    expect(await rodar(['--criar'], b)).toBe(1)
    expect(b.escritas).toEqual([])
    expect(readFileSync(destino, 'utf8')).toBe('antigo\n')
    expect(texto()).toContain(destino)
  })

  it('insert sem resposta com a linha gravada: espera 5 s, relê e segue', async () => {
    const b = bancoDeMentira([linha('a')], undefined, { insert: 'sem-resposta-gravou' })
    expect(await rodar(['--criar'], b)).toBe(0)
    expect(esperas).toEqual([5000])
    expect(existsSync(destino)).toBe(true)
    semSegredo()
  })

  it.each(['sem-resposta-nao-gravou', 'erro'] as const)('insert %s: sem a linha, apaga o arquivo', async (insert) => {
    const b = bancoDeMentira([linha('a')], undefined, { insert })
    expect(await rodar(['--criar'], b)).toBe(1)
    expect(esperas).toEqual([5000])
    expect(existsSync(destino)).toBe(false)
    expect(texto()).toContain('não achei a chave bancada-leitura-20261223 após 5 s')
    expect(texto()).toContain(`bash ${SH}`)
    expect(texto()).not.toContain('nada foi criado')
    semSegredo()
  })

  it('releitura que falha mantém o arquivo e diz PAROU com o nome', async () => {
    const b = bancoDeMentira([linha('a')], undefined, { insert: 'sem-resposta-nao-gravou', releituraFalha: true })
    expect(await rodar(['--criar'], b)).toBe(1)
    expect(existsSync(destino)).toBe(true)
    expect(texto()).toMatch(/PAROU.*bancada-leitura-20261223/)
    expect(texto()).toContain(`bash ${SH}`)
    expect(texto()).toContain(`apague ${destino}`)
    semSegredo()
  })

  it('outra linha alterada dá PAROU com o id e o campo, sem conserto', async () => {
    const b = bancoDeMentira([linha('a')], undefined, { depoisDeGravar: (l) => { l[0]!.expires_at = '2030-01-01T00:00:00+00:00' } })
    expect(await rodar(['--criar'], b)).toBe(1)
    expect(texto()).toMatch(/PAROU.*a.*expires_at/)
    expect(texto()).toContain(`bash ${SH} --revogar nova`)
    expect(b.escritas).toHaveLength(1)
    semSegredo()
  })

  it('só last_used_at diferente não é mudança', async () => {
    const b = bancoDeMentira([linha('a')], undefined, { depoisDeGravar: (l) => { l[0]!.last_used_at = '2026-12-23T15:00:01+00:00' } })
    expect(await rodar(['--criar'], b)).toBe(0)
  })

  it.each([
    ['permissions', (l: Linha) => { l.permissions = ['read', 'write'] }],
    ['site_id', (l: Linha) => { l.site_id = 'outro' }],
    ['revoked_at', (l: Linha) => { l.revoked_at = '2026-12-23T15:00:00+00:00' }],
    ['expires_at', (l: Linha) => { l.expires_at = '2030-01-01T00:00:00+00:00' }],
    ['expires_at', (l: Linha) => { l.expires_at = new Date(Date.parse(l.expires_at as string) + 3_600_000).toISOString() }],
  ])('linha nova com %s errado dá PAROU', async (campo, estragar) => {
    const b = bancoDeMentira([], undefined, { depoisDeGravar: (l) => estragar(l[l.length - 1]!) })
    expect(await rodar(['--criar'], b)).toBe(1)
    expect(texto()).toMatch(new RegExp(`PAROU.*nova.*${campo}`))
  })

  it.each(['user_id', 'created_by'])('%s alterado em outra linha dá PAROU', async (campo) => {
    const b = bancoDeMentira([linha('a')], undefined, { depoisDeGravar: (l) => { l[0]![campo] = 'alguem' } })
    expect(await rodar(['--criar'], b)).toBe(1)
    expect(texto()).toMatch(new RegExp(`PAROU.*a.*mudou ${campo}`))
  })

  it('linha que sumiu dá PAROU', async () => {
    const b = bancoDeMentira([linha('a')], undefined, { depoisDeGravar: (l) => { l.shift() } })
    expect(await rodar(['--criar'], b)).toBe(1)
    expect(texto()).toMatch(/PAROU.*id a: a linha sumiu/)
  })

  it('foto de depois que falha: mantém o arquivo e traz id e comando', async () => {
    const b = bancoDeMentira([linha('a')], undefined, { fotoDepoisFalha: true })
    expect(await rodar(['--criar'], b)).toBe(1)
    expect(existsSync(destino)).toBe(true)
    expect(texto()).toContain('57P01')
    expect(texto()).toContain(`bash ${SH} --revogar nova`)
    semSegredo()
  })

  it('foto incompleta para antes de gravar', async () => {
    const b = bancoDeMentira([linha('a')], undefined, { contagemErrada: true })
    expect(await rodar(['--criar'], b)).toBe(1)
    expect(b.escritas).toEqual([])
    expect(texto()).toContain('incompleta')
  })

  it('total diferente de antes + 1 dá PAROU', async () => {
    const b = bancoDeMentira([linha('a')], undefined, { depoisDeGravar: (l) => { l.push(linha('intrusa')) } })
    expect(await rodar(['--criar'], b)).toBe(1)
    expect(texto()).toMatch(/PAROU.*intrusa/)
  })
})

describe('--revogar', () => {
  const alvo = () => linha('k1', { name: 'bancada-leitura-20260101', permissions: ['read'] })

  it('só muda revoked_at da linha pedida', async () => {
    const b = bancoDeMentira([alvo(), linha('a')])
    const antes = structuredClone(b.linhas)
    expect(await rodar(['--revogar', 'k1'], b)).toBe(0)
    expect(b.escritas).toEqual([{ op: 'update', valores: { revoked_at: new Date(AGORA).toISOString() }, filtros: [['eq', 'id', 'k1'], ['is', 'revoked_at', null]] }])
    expect(b.linhas).toEqual([{ ...antes[0], revoked_at: new Date(AGORA).toISOString() }, antes[1]])
    expect(texto()).toContain(destino)
    semSegredo()
  })

  it('--revogar com --seco não grava', async () => {
    const b = bancoDeMentira([alvo()])
    expect(await rodar(['--revogar', 'k1', '--seco'], b)).toBe(0)
    expect(b.escritas).toEqual([])
    expect(texto()).toContain('nada foi gravado')
  })

  it.each([
    ['id que não existe', 'zz', [alvo()], {}],
    ['nome de fora do prefixo', 'a', [linha('a')], {}],
    ['já revogada', 'k1', [linha('k1', { name: 'bancada-leitura-20260101', revoked_at: '2026-02-01T00:00:00+00:00' })], {}],
    ['de outro site', 'k1', [linha('k1', { name: 'bancada-leitura-20260101', site_id: 'outro' })], {}],
    ['projeto errado', 'k1', [alvo()], { projetoUrl: 'https://outro.supabase.co' }],
  ])('recusa: %s', async (_n, id, linhas, extra) => {
    const b = bancoDeMentira(linhas)
    expect(await rodar(['--revogar', id], b, extra)).toBe(1)
    expect(b.escritas).toEqual([])
    expect(texto()).toContain('PAROU')
  })

  it('outra linha alterada dá PAROU com id e campo', async () => {
    const b = bancoDeMentira([alvo(), linha('a')], undefined, { depoisDeGravar: (l) => { l[1]!.name = 'mudou' } })
    expect(await rodar(['--revogar', 'k1'], b)).toBe(1)
    expect(texto()).toMatch(/PAROU.*a.*name/)
  })

  it.each([['nao-gravou', 'sem resposta'], ['erro', '57014']] as const)('update %s: diz que CONTINUA ATIVA e traz o comando', async (updateFalha, motivo) => {
    const b = bancoDeMentira([alvo()], undefined, { updateFalha })
    expect(await rodar(['--revogar', 'k1'], b)).toBe(1)
    expect(esperas).toEqual([5000])
    expect(texto()).toMatch(/PAROU: a chave k1 CONTINUA ATIVA/)
    expect(texto()).toContain(motivo)
    expect(texto()).toContain(`bash ${SH} --revogar k1`)
  })

  it('update sem resposta com a linha já gravada: espera 5 s e confirma a revogação', async () => {
    const b = bancoDeMentira([alvo()], undefined, { updateFalha: 'gravou' })
    expect(await rodar(['--revogar', 'k1'], b)).toBe(0)
    expect(esperas).toEqual([5000])
    expect(texto()).toContain('REVOGADA: id k1')
  })

  it('outra linha alterada junto com revogação que não valeu: CONTINUA ATIVA e a diferença', async () => {
    const b = bancoDeMentira([alvo(), linha('a')])
    const original = b.db.from.bind(b.db)
    b.db.from = ((t: string) => {
      const q = original(t) as unknown as { update: (v: Linha) => unknown }
      q.update = () => { b.linhas[1]!.name = 'mudou'; return q }
      return q
    }) as unknown as Deps['db']['from']
    expect(await rodar(['--revogar', 'k1'], b)).toBe(1)
    expect(texto()).toMatch(/CONTINUA ATIVA.*nenhuma linha mudou.*id a: mudou name/)
  })

  it('outra linha alterada com a revogação valendo diz que ficou revogada', async () => {
    const b = bancoDeMentira([alvo(), linha('a')], undefined, { depoisDeGravar: (l) => { l[1]!.name = 'mudou' } })
    expect(await rodar(['--revogar', 'k1'], b)).toBe(1)
    expect(texto()).toContain('A chave k1 ficou revogada')
  })

  it('foto de depois que falha: não sabe, e traz o comando para conferir', async () => {
    const b = bancoDeMentira([alvo()], undefined, { fotoDepoisFalha: true })
    expect(await rodar(['--revogar', 'k1'], b)).toBe(1)
    expect(texto()).toContain(`bash ${SH} --revogar k1 --seco`)
  })

  it('dois sites para sem gravar', async () => {
    const b = bancoDeMentira([alvo()], [
      { id: 's1', domains: ['bythiagofigueiredo.com'] }, { id: 's2', domains: ['bythiagofigueiredo.com'] },
    ])
    expect(await rodar(['--revogar', 'k1'], b)).toBe(1)
    expect(b.escritas).toEqual([])
    expect(texto()).toContain('2 sites')
  })
})

describe('argumentos', () => {
  it.each([[['--apagar']], [['--revogar']], [['--revogar', '--seco']], [['--criar', '--revogar', 'k1']]])('recusa %j sem consultar o banco', async (args) => {
    const b = bancoDeMentira([])
    expect(await rodar(args, b)).toBe(2)
    expect(b.selects).toEqual([])
    expect(b.escritas).toEqual([])
  })
})
