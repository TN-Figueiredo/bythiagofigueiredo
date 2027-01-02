// @vitest-environment node
/**
 * L103 T7: a gravação do ensaio e a borda do subcomando. O banco, o terminal, o B2 e o núcleo são dublês: o que se prova
 * aqui é quando se escreve, o que se desfaz e o que a tela diz. O SQL real das funções é da integração (CI).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { PassThrough } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { interpretar, deveConectar, USO } from '@/lib/youtube/observatorio/arquivo/cli'
import {
  FRASE_DO_COFRE, PERGUNTA_DO_ENDERECO, perguntarNoTerminal, rodarEnsaio,
  type ConfigDoCliente, type DepsDoEnsaioCli, type LigacaoB2, type PedidoDoComando,
} from '@/lib/youtube/observatorio/arquivo/ensaio/cli'
import type { ResultadoDoEnsaio } from '@/lib/youtube/observatorio/arquivo/ensaio/comando'
import { CONFERENCIA } from '@/lib/youtube/observatorio/arquivo/ensaio/gravar'
import { lerSqlDoEnsaio } from '@/lib/youtube/observatorio/arquivo/ensaio/policy'

const RAIZ = join(__dirname, '../../../../..')
const URL_SECRETA = 'postgresql://postgres.ref:SENHA-SECRETA@pooler.example.test:5432/postgres'
const MANIFESTO = 'a'.repeat(64)
type Veredito = Extract<ResultadoDoEnsaio, { tipo: 'veredito' }>

const tabela = (nome: string, o: Partial<Veredito['tabelas'][number]> = {}) => ({ tabela: nome, units: 1, rows: 10, diff: 0, schemaFp: `fp-${nome}`, ...o })
const verde = (o: Partial<Veredito> = {}): Veredito => ({
  tipo: 'veredito', itens: [{ arquivo_id: 'u:1', resultado: 'ok' }, { arquivo_id: 'm:1', resultado: 'ok' }],
  tabelas: [tabela('competitor_video_daily'), tabela('competitor_video_early')],
  chaveNaoAutentica: false, manifestSha: MANIFESTO, puladas: [], problemas: [], ...o,
})
/** A última linha não vazia da tela: aplica `\r`, `\n`, cursor na coluna e os códigos de apagar linha e tela. */
function ultimaLinhaVisivel(bytes: string): string {
  const tela: string[] = ['']
  let l = 0
  let c = 0
  for (const [pedaco, n, cmd] of bytes.matchAll(/\x1b\[(\d*)([A-Za-z])|[\s\S]/g)) {
    const linha = tela[l] ?? ''
    if (cmd === 'G') c = Number(n || 1) - 1
    else if (cmd === 'K') tela[l] = n === '2' ? '' : linha.slice(0, c)
    else if (cmd === 'J') { tela[l] = linha.slice(0, c); tela.length = l + 1 }
    else if (cmd) continue
    else if (pedaco === '\r') c = 0
    else if (pedaco === '\n') { l += 1; c = 0; tela[l] ??= '' }
    else { tela[l] = linha.padEnd(c).slice(0, c) + pedaco + linha.slice(c + 1); c += 1 }
  }
  return tela.filter(t => t.trim() !== '').at(-1) ?? ''
}

const vermelho = (o: Partial<Veredito> = {}): Veredito => verde({
  itens: [{ arquivo_id: 'u:1', resultado: 'ausente' }, { arquivo_id: 'm:1', resultado: 'ok' }],
  tabelas: [tabela('competitor_video_daily', { diff: 10 }), tabela('competitor_video_early', { diff: 1 })],
  problemas: ['arquivo ausente: x.csv.gz'], ...o,
})

interface Falso {
  atestacao?: unknown
  restore?: (tabela: string, n: number) => unknown
  meses?: Array<Record<string, unknown>>
  falhar?: { em: RegExp; code?: string }
  conectar?: (n: number) => boolean
}

function mundo(veredito: ResultadoDoEnsaio, o: Falso & { deps?: Partial<DepsDoEnsaioCli> } = {}) {
  const consultas: Array<{ t: string; v?: unknown[] }> = []
  const configs: ConfigDoCliente[] = []
  const perguntas: string[] = []
  const pastas: string[] = []
  const ouvintes: Array<(e: Error) => void> = []
  let restores = 0
  const responder = (t: string, v?: unknown[]): unknown[] => {
    if (/select distinct site_id/.test(t)) return [{ site_id: 's1' }]
    if (/obs_archive_months/.test(t)) return o.meses ?? [{ manifesto: MANIFESTO, selado: true, reaberto: false }]
    if (/attest_b2_dono/.test(t)) {
      const ruim = String(v![4]).includes('ausente') || String(v![4]).includes('divergente')
      return [{ r: 'atestacao' in o ? o.atestacao : { ok: !ruim, faltam: [] } }]
    }
    if (/record_restore/.test(t)) return [{ r: o.restore ? o.restore(String(v![2]), ++restores) : { status: 'ok' } }]
    return []
  }
  const b2: LigacaoB2 = {
    rclone: { executar: async () => ({ codigo: 0, saida: '', erro: '' }) },
    conferirRemoto: async () => ({ ok: true }),
    baixar: async () => ({ falha: 'sem_acesso' }),
    protegerDestino: p => { pastas.push(p); return () => undefined },
  }
  const deps: DepsDoEnsaioCli = {
    url: URL_SECRETA, ehTerminal: true, b2,
    perguntar: async p => { perguntas.push(p); return FRASE_DO_COFRE },
    perguntarOculto: async p => { perguntas.push(p); return URL_SECRETA },
    criarCliente: c => {
      const n = configs.push(c)
      return {
        connect: async () => { if (o.conectar && !o.conectar(n)) throw new Error(`falha em ${c.connectionString}`) },
        query: async (t, v) => {
          consultas.push({ t, v })
          if (o.falhar?.em.test(t)) throw Object.assign(new Error(`erro cru ${URL_SECRETA}`), { code: o.falhar.code })
          return { rows: responder(t, v) }
        },
        end: async () => undefined,
        on: (_e, f) => { ouvintes.push(f) },
      }
    },
    lerSql: () => ({ policySql: '', hashSql: '' }),
    ensaiar: async () => veredito,
    ...o.deps,
  }
  const escritas = () => consultas.filter(c => /attest_b2_dono|record_restore/.test(c.t))
  return { deps, consultas, configs, perguntas, pastas, ouvintes, escritas }
}

const PEDIDO: PedidoDoComando = { classe: 'serie', mes: '2026-10', por: 'a@b.co', remoto: 'arq:', semGravar: false }
const txt = (r: { saida: string[] }) => r.saida.join('\n')
const comandos = (m: ReturnType<typeof mundo>) => m.consultas.map(c => c.t)

describe('ensaiar-restauracao: a gravação', () => {
  it('lote serie verde: uma atestação e um registro por tabela, na mesma transação, e só então "gravado"', async () => {
    const m = mundo(verde())
    const r = await rodarEnsaio(PEDIDO, m.deps)
    expect(r.codigo).toBe(0)
    expect(txt(r)).toBe([
      'conferido: competitor_video_daily 2026-10 1 unidades, 10 linhas, 0 diferença, gravado',
      'conferido: competitor_video_early 2026-10 1 unidades, 10 linhas, 0 diferença, gravado',
    ].join('\n'))
    expect(m.escritas().map(c => /attest/.test(c.t) ? 'a' : 'r')).toEqual(['a', 'r', 'r'])
    expect(m.escritas()[1]!.v).toEqual(['s1', 'serie', 'competitor_video_daily', '2026-10-01', 'fp-competitor_video_daily', 1, 10, 0, 'a@b.co'])
    const c = comandos(m)
    expect(c.indexOf('commit')).toBe(c.length - 1)
    expect(c.slice(c.indexOf('begin'), c.indexOf('begin') + 3)).toEqual(['begin', `set local lock_timeout = '10s'`, `set local statement_timeout = '60s'`])
    expect(c.find(t => /obs_archive_months/.test(t))).toMatch(/for update/)
    expect(m.configs.every(x => x.connectionTimeoutMillis === 15_000 && x.query_timeout === 90_000)).toBe(true)
  })

  it('lote vermelho: grava o vermelho em todas as tabelas, diz "falhou, registrado" e sai 1', async () => {
    const m = mundo(vermelho())
    const r = await rodarEnsaio(PEDIDO, m.deps)
    expect(r.codigo).toBe(1)
    expect(txt(r)).toContain('falhou, registrado')
    expect(txt(r)).toContain('arquivo ausente: x.csv.gz')
    expect(txt(r)).not.toMatch(/gravado|conferido/)
    expect(m.escritas().filter(c => /record_restore/.test(c.t)).map(c => c.v![7])).toEqual([10, 1])
    expect(comandos(m)).toContain('commit')
  })

  it('chave que não autentica: sem atestação, vermelho nas tabelas', async () => {
    const m = mundo(vermelho({ itens: [], chaveNaoAutentica: true }))
    const r = await rodarEnsaio(PEDIDO, m.deps)
    expect(r.codigo).toBe(1)
    expect(m.escritas().map(c => /attest/.test(c.t))).toEqual([false, false])
    expect(txt(r)).toContain('falhou, registrado')
  })

  it('tabela sem o que ensaiar não é gravada e é nomeada; a outra grava', async () => {
    const m = mundo(verde({
      tabelas: [tabela('competitor_video_daily'), tabela('competitor_video_early', { units: 0, rows: 0 })],
      puladas: [{ tabela: 'competitor_video_early', canal: 'c9', motivo: 'expurgada' }],
    }))
    const r = await rodarEnsaio(PEDIDO, m.deps)
    expect(r.codigo).toBe(0)
    expect(txt(r)).toContain('pulada: competitor_video_early sem o que ensaiar')
    expect(txt(r)).toContain('pulada: competitor_video_early, canal c9 (expurgada)')
    expect(m.escritas().filter(c => /record_restore/.test(c.t))).toHaveLength(1)
  })

  const desfeito: Array<[string, ResultadoDoEnsaio, Falso, RegExp]> = [
    ['o manifesto mudou', verde(), { meses: [{ manifesto: 'b'.repeat(64), selado: true, reaberto: false }] }, /o mês mudou, rode de novo/],
    ['o mês foi reaberto', verde(), { meses: [{ manifesto: MANIFESTO, selado: true, reaberto: true }] }, /o mês mudou/],
    ['o mês não está selado', verde(), { meses: [{ manifesto: MANIFESTO, selado: false, reaberto: false }] }, /o mês mudou, rode de novo/],
    ['o mês sumiu', verde(), { meses: [] }, /o mês mudou/],
    ['faltam arquivos sem item ruim', verde(), { atestacao: { ok: false, faltam: ['u:2'] } }, /o mês mudou/],
    ['a atestação não responde', verde(), { atestacao: undefined }, /não respondeu o esperado/],
    ['a atestação diz ok para item ruim', vermelho(), { atestacao: { ok: true, faltam: [] } }, /não respondeu o esperado/],
    ['o segundo registro é recusado', verde(), { restore: (_t, n) => n === 2 ? { status: 'recusado', codigo: 'contagem_divergente' } : { status: 'ok' } }, /recusou o registro de competitor_video_early \(contagem_divergente\)/],
    ['o registro não responde', verde(), { restore: () => undefined }, /sem resposta/],
    ['40P01', verde(), { falhar: { em: /attest_b2_dono/, code: '40P01' } }, /rode de novo/],
    ['55P03', verde(), { falhar: { em: /obs_archive_months/, code: '55P03' } }, /outra rotina está segurando este mês \(a forja ou uma saída\); nada foi gravado, rode de novo em alguns minutos/],
    ['o banco falha no 2º passo', verde(), { falhar: { em: /record_restore/, code: '57014' } }, /o banco falhou na gravação/],
  ]
  it.each(desfeito)('%s: rollback, sem commit, sem "gravado", sai 1', async (_n, veredito, falso, frase) => {
    const m = mundo(veredito, falso)
    const r = await rodarEnsaio(PEDIDO, m.deps)
    expect(r.codigo).toBe(1)
    expect(txt(r)).toMatch(frase)
    expect(txt(r)).toContain('nada gravado')
    expect(txt(r)).not.toMatch(/, gravado|registrado|SENHA|erro cru/)
    expect(comandos(m)).toContain('rollback')
    expect(comandos(m)).not.toContain('commit')
  })

  it('faltam sem item ruim: nenhum registro', async () => {
    const m = mundo(verde(), { atestacao: { ok: false, faltam: ['u:2'] } })
    await rodarEnsaio(PEDIDO, m.deps)
    expect(m.escritas().filter(c => /record_restore/.test(c.t))).toHaveLength(0)
  })

  it('falha no commit: "não sei se gravou", com o select de conferência, sai 1', async () => {
    const m = mundo(verde(), { falhar: { em: /^commit$/ } })
    const r = await rodarEnsaio(PEDIDO, m.deps)
    expect(r.codigo).toBe(1)
    expect(txt(r)).toContain('não sei se gravou')
    expect(txt(r)).toContain('from obs_archive_restores order by done_at desc limit 5')
    expect(txt(r)).not.toMatch(/, gravado|nada gravado|SENHA/)
  })

  it('a segunda conexão não abre: nada gravado', async () => {
    // conexões: 1 o site, 2 a gravação (o núcleo é dublê)
    const m = mundo(verde(), { conectar: n => n !== 2 })
    const r = await rodarEnsaio(PEDIDO, m.deps)
    expect(r.codigo).toBe(1)
    expect(txt(r)).toContain('nada foi gravado')
    expect(m.escritas()).toHaveLength(0)
    expect(txt(r)).not.toContain('SENHA')
  })

  it.each([
    ['sem tabela ensaiada', verde({ tabelas: [tabela('competitor_video_daily', { units: 0 })] })],
    ['sem itens e sem chave errada', verde({ itens: [] })],
    ['item ruim com diferença zero', verde({ itens: [{ arquivo_id: 'u:1', resultado: 'ausente' }] })],
    ['diferença sem item ruim', verde({ tabelas: [tabela('competitor_video_daily', { diff: 3 })] })],
  ])('veredito que não fecha (%s): zero conexão de escrita, nunca verde', async (_n, veredito) => {
    const m = mundo(veredito)
    const r = await rodarEnsaio(PEDIDO, m.deps)
    expect(r.codigo).toBe(1)
    expect(m.escritas()).toHaveLength(0)
    expect(txt(r)).not.toMatch(/conferido|, gravado/)
  })

  it('--sem-gravar não chama função de escrita nem abre transação', async () => {
    for (const [v, codigo] of [[verde(), 0], [vermelho(), 1]] as const) {
      const m = mundo(v)
      const r = await rodarEnsaio({ ...PEDIDO, semGravar: true }, m.deps)
      expect(r.codigo).toBe(codigo)
      expect(r.saida.at(-1)).toBe('nada gravado')
      expect(m.escritas()).toHaveLength(0)
      expect(comandos(m)).not.toContain('begin')
    }
  })

  it('recusa do núcleo (ex.: o formato mudou): nenhuma escrita', async () => {
    const m = mundo({ tipo: 'recusa', frase: 'o formato mudou desde a cópia' })
    const r = await rodarEnsaio(PEDIDO, m.deps)
    expect(r).toEqual({ codigo: 1, saida: ['o formato mudou desde a cópia', 'nada gravado'] })
    expect(m.escritas()).toHaveLength(0)
  })
})

describe('ensaiar-restauracao: a borda', () => {
  it('erro cru no download: sai 1, pasta apagada, nada do erro na saída', async () => {
    let pasta = ''
    const m = mundo(verde(), {
      deps: {
        ensaiar: async deps => {
          pasta = deps.destino
          writeFileSync(join(pasta, 'decifrado.csv'), 'x')
          throw new Error(`queda ${URL_SECRETA}`)
        },
      },
    })
    const r = await rodarEnsaio(PEDIDO, m.deps)
    expect(r).toEqual({ codigo: 1, saida: ['o ensaio falhou antes de gravar; nada foi gravado; avise o Claude'] })
    expect(m.pastas).toEqual([pasta])
    expect(existsSync(pasta)).toBe(false)
  })

  it.each([
    ['ENOSPC', ' (ENOSPC)'],
    ['42P01', ' (42P01)'],
    [`falha em ${URL_SECRETA}`, ''],
    [28, ''],
  ])('erro com código "%s": só um código bem formado vai à tela', async (code, sufixo) => {
    const m = mundo(verde(), { deps: { ensaiar: async () => { throw Object.assign(new Error(URL_SECRETA), { code }) } } })
    const r = await rodarEnsaio(PEDIDO, m.deps)
    expect(r.saida).toEqual([`o ensaio falhou antes de gravar; nada foi gravado; avise o Claude${sufixo}`])
  })

  it.each([
    ['sem sslmode', URL_SECRETA],
    ['sslmode=require', `${URL_SECRETA}?sslmode=require`],
    ['sslmode=no-verify', `${URL_SECRETA}?sslmode=no-verify`],
    ['ssl=0, sslrootcert e libpq', `${URL_SECRETA}?ssl=0&SSLMODE=disable&sslrootcert=x&uselibpqcompat=true`],
  ])('fora desta máquina (%s): cifrada, certificado conferido, sem ssl no endereço', async (_n, url) => {
    const m = mundo(verde(), { deps: { url } })
    await rodarEnsaio(PEDIDO, m.deps)
    expect(m.configs.length).toBeGreaterThan(0)
    for (const c of m.configs) {
      expect(c.ssl).toEqual({ rejectUnauthorized: true })
      expect(c.connectionString).toBe(URL_SECRETA)
    }
  })

  it.each([
    ['127.0.0.1:54422/postgres', false],
    ['localhost:54422/postgres?sslmode=require', false],
    ['[::1]:54422/postgres', false],
    ['localhost/postgres?host=banco.example.test', true],
    ['127.0.0.1/postgres?hostaddr=10.0.0.1', true],
    ['localhost.example.test/postgres', true],
  ])('alvo %s: TLS = %s', async (alvo, cifrada) => {
    const m = mundo(verde(), { deps: { url: `postgresql://u:s@${alvo}` } })
    await rodarEnsaio(PEDIDO, m.deps)
    expect(m.configs[0]!.ssl).toEqual(cifrada ? { rejectUnauthorized: true } : false)
    expect(m.configs[0]!.connectionString).not.toContain('sslmode')
  })

  it.each([
    ['certificado', { code: 'SELF_SIGNED_CERT_IN_CHAIN' }, /certificado do banco.*NODE_EXTRA_CA_CERTS=/],
    ['nome no certificado', { code: 'ERR_TLS_CERT_ALTNAME_INVALID' }, /certificado do banco/],
    ['sem TLS no servidor', { message: 'The server does not support SSL connections' }, /não aceitou conexão cifrada/],
    ['rede', { code: 'ECONNREFUSED' }, /não foi possível conectar ao banco; nada foi gravado\. Confira o endereço \(pooler, porta 5432, senha com caracteres especiais codificados\) e a rede, e rode de novo/],
  ])('a conexão não abre por %s: a frase diz o que houve, sem o erro cru', async (_n, erro, frase) => {
    const m = mundo(verde(), {
      deps: {
        criarCliente: () => ({
          connect: async () => { throw Object.assign(new Error(`cru ${URL_SECRETA}`), erro) },
          query: async () => ({ rows: [] }), end: async () => undefined, on: () => undefined,
        }),
      },
    })
    const r = await rodarEnsaio(PEDIDO, m.deps)
    expect(r.codigo).toBe(1)
    expect(txt(r)).toMatch(frase)
    expect(txt(r)).toContain('nada foi gravado')
    expect(txt(r)).not.toMatch(/SENHA|cru /)
  })

  it('remoto que não é o B2: o veredito traz a atenção; no B2 não', async () => {
    const atencao = 'atenção: este remoto não é o B2; isto não prova a cópia'
    const semGravar = { ...PEDIDO, semGravar: true }
    expect((await rodarEnsaio(semGravar, mundo(verde({ naoEB2: true })).deps)).saida).toContain(atencao)
    expect((await rodarEnsaio(semGravar, mundo(verde()).deps)).saida).not.toContain(atencao)
  })

  it('cada conexão tem ouvinte de erro', async () => {
    const m = mundo(verde())
    await rodarEnsaio(PEDIDO, m.deps)
    expect(m.ouvintes).toHaveLength(m.configs.length)
    expect(() => m.ouvintes[0]!(new Error('queda'))).not.toThrow()
  })

  it('sem a variável e com terminal: pergunta o endereço, oculto, e a saída não o contém', async () => {
    const m = mundo(verde(), { deps: { url: undefined } })
    const r = await rodarEnsaio(PEDIDO, m.deps)
    expect(r.codigo).toBe(0)
    expect(m.perguntas[0]).toBe(PERGUNTA_DO_ENDERECO)
    expect(m.configs[0]!.connectionString).toBe(URL_SECRETA)
    expect(txt(r)).not.toContain('SENHA')
  })

  it.each(['', '   ', 'colei outra coisa'])('endereço "%s" não conecta em lugar nenhum', async colado => {
    const m = mundo(verde(), { deps: { url: undefined, perguntarOculto: async () => colado } })
    const r = await rodarEnsaio(PEDIDO, m.deps)
    expect(r.codigo).toBe(2)
    expect(m.configs).toHaveLength(0)
  })

  it('sem terminal: sem a variável, a frase de hoje (2); com ela, recusa (1); nada é perguntado', async () => {
    const semUrl = mundo(verde(), { deps: { url: undefined, ehTerminal: false } })
    const a = await rodarEnsaio(PEDIDO, semUrl.deps)
    expect(a.codigo).toBe(2)
    expect(a.erros?.join('\n')).toContain('OBS_ARQUIVO_DB_URL não está definida')
    const comUrl = mundo(verde(), { deps: { ehTerminal: false } })
    const b = await rodarEnsaio(PEDIDO, comUrl.deps)
    expect(b.codigo).toBe(1)
    expect([...semUrl.configs, ...comUrl.configs, ...semUrl.perguntas, ...comUrl.perguntas]).toHaveLength(0)
  })

  it('sem o B2 ligado: diz que não baixa, sai 1, não pergunta nem conecta', async () => {
    const m = mundo(verde(), { deps: { b2: null, url: undefined } })
    const r = await rodarEnsaio(PEDIDO, m.deps)
    expect(r).toEqual({ codigo: 1, saida: ['esta versão ainda não baixa do B2', 'nada gravado'] })
    expect([...m.configs, ...m.perguntas]).toHaveLength(0)
  })

  it('sem a frase do cofre nada começa', async () => {
    const m = mundo(verde(), { deps: { perguntar: async () => 'sim' } })
    const r = await rodarEnsaio(PEDIDO, m.deps)
    expect(r.codigo).toBe(1)
    expect([...m.configs, ...m.pastas]).toHaveLength(0)
  })

  it('a pergunta oculta não ecoa a digitação; fim da entrada devolve vazio', async () => {
    const entrada = new PassThrough()
    const saida = new PassThrough()
    let tela = ''
    saida.on('data', d => { tela += String(d) })
    const resposta = perguntarNoTerminal(PERGUNTA_DO_ENDERECO, true, entrada, saida)
    entrada.write(`${URL_SECRETA}\r`)
    expect(await resposta).toBe(URL_SECRETA)
    expect(tela).toContain(PERGUNTA_DO_ENDERECO)
    expect(tela).not.toContain('SENHA')
    const fim = new PassThrough()
    const vazia = perguntarNoTerminal('?', true, fim, saida)
    fim.end()
    expect(await vazia).toBe('')
  })

  it.each([['visível', false], ['oculta', true]])('a pergunta continua na tela depois de toda a saída (resposta %s)', async (_nome, oculto) => {
    const entrada = new PassThrough()
    const saida = new PassThrough()
    let bytes = ''
    saida.on('data', d => { bytes += String(d) })
    const resposta = perguntarNoTerminal(PERGUNTA_DO_ENDERECO, oculto, entrada, saida)
    await new Promise(r => setImmediate(r))
    // o que o dono vê enquanto o programa espera
    expect(ultimaLinhaVisivel(bytes)).toContain(PERGUNTA_DO_ENDERECO)
    entrada.write('abc\r')
    await resposta
    expect(ultimaLinhaVisivel(bytes)).toContain(PERGUNTA_DO_ENDERECO)
  })

  it('o subcomando: argumentos, uso e conexão própria', () => {
    const argv = ['ensaiar-restauracao', '--classe', 'serie', '--mes', '2026-10', '--por', 'a@b.co']
    expect(interpretar(argv, {} as NodeJS.ProcessEnv)).toEqual({ nome: 'ensaiar-restauracao', classe: 'serie', mes: '2026-10', por: 'a@b.co', remoto: 'arq:', semGravar: false })
    expect(interpretar([...argv, '--remoto', 'x:', '--sem-gravar'], {} as NodeJS.ProcessEnv)).toMatchObject({ remoto: 'x:', semGravar: true })
    expect(interpretar(argv.with(2, 'texto'), {} as NodeJS.ProcessEnv)).toEqual({ erro: '--classe é horaria ou serie' })
    expect(interpretar(argv.with(4, '2026-13'), {} as NodeJS.ProcessEnv)).toEqual({ erro: '--mes é AAAA-MM' })
    expect(interpretar(argv.slice(0, 5), {} as NodeJS.ProcessEnv)).toEqual({ erro: 'falta --por' })
    expect(deveConectar('ensaiar-restauracao', URL_SECRETA)).toBe(false)
    expect(USO.join('\n')).toContain('ensaiar-restauracao --classe horaria|serie')
    expect(USO[0]).toContain('npx tsx --tsconfig apps/web/tsconfig.json scripts/obs-arquivo.ts')
  })

  it('o SQL do descartável sai do repositório', () => {
    const s = lerSqlDoEnsaio(RAIZ)
    expect(s.policySql).toContain('obs_archive_policy()')
    expect(s.hashSql).toBe(readFileSync(join(RAIZ, 'supabase/sql/obs-archive-hash.sql'), 'utf8'))
  })
})

describe('ensaiar-restauracao: sobras e sinal', () => {
  let raiz = ''
  afterEach(() => { vi.unstubAllEnvs(); rmSync(raiz, { recursive: true, force: true }) })

  it('apaga os obs-ensaio-* com mais de 24 h; os novos e os de outro nome ficam', async () => {
    raiz = mkdtempSync(join(tmpdir(), 'l103-sobras-'))
    const pasta = (nome: string, horas: number): string => {
      const p = join(raiz, nome)
      mkdirSync(p)
      writeFileSync(join(p, 'decifrado.csv'), 'x')
      const quando = new Date(Date.now() - horas * 60 * 60_000)
      utimesSync(p, quando, quando)
      return p
    }
    const velha = pasta('obs-ensaio-velha', 25)
    const recente = pasta('obs-ensaio-recente', 23)
    const alheia = pasta('outra-coisa', 48)
    vi.stubEnv('TMPDIR', raiz)
    await rodarEnsaio(PEDIDO, mundo(verde()).deps)
    expect([velha, recente, alheia].map(p => existsSync(p))).toEqual([false, true, true])
  })

  const de = (m: string): string => JSON.stringify(pathToFileURL(resolve(__dirname, '../../../src/lib/youtube/observatorio/arquivo/ensaio', m)).href)

  it.each([
    ['com o commit já enviado', false, `interrompido. Se já estava gravando, não sei se gravou; confira com: ${CONFERENCIA}`],
    ['com --sem-gravar', true, 'interrompido; nada gravado'],
  ])('SIGINT %s: sai 130 e o stderr diz o que se sabe', async (_n, semGravar, aviso) => {
    raiz = mkdtempSync(join(tmpdir(), 'l103-sinal-'))
    const marca = join(raiz, 'preso')
    const filho = join(raiz, 'comando.mjs')
    writeFileSync(filho, `
      import { writeFileSync } from 'node:fs'
      import { protegerDestino } from ${de('b2.ts')}
      import { rodarEnsaio, FRASE_DO_COFRE } from ${de('cli.ts')}
      const prender = () => { writeFileSync(${JSON.stringify(marca)}, 'x'); setInterval(() => {}, 1000); return new Promise(() => {}) }
      await rodarEnsaio(${JSON.stringify({ ...PEDIDO, semGravar })}, {
        url: 'postgresql://ninguem@banco.invalid:5432/x', ehTerminal: true,
        b2: { rclone: {}, conferirRemoto: async () => ({ ok: true }), baixar: async () => ({}), protegerDestino },
        perguntar: async () => FRASE_DO_COFRE, perguntarOculto: async () => '', lerSql: () => ({ policySql: '', hashSql: '' }),
        ensaiar: async () => ${semGravar} ? prender() : (${JSON.stringify(verde())}),
        criarCliente: () => ({
          connect: async () => {}, end: async () => {}, on: () => {},
          query: async t => {
            if (t === 'commit') return prender()
            if (/distinct site_id/.test(t)) return { rows: [{ site_id: 's1' }] }
            if (/obs_archive_months/.test(t)) return { rows: [{ manifesto: ${JSON.stringify(MANIFESTO)}, selado: true, reaberto: false }] }
            if (/attest_b2_dono/.test(t)) return { rows: [{ r: { ok: true, faltam: [] } }] }
            return { rows: [{ r: { status: 'ok' } }] }
          },
        }),
      })
    `)
    const p = spawn(process.execPath, ['--import', 'tsx', filho], {
      cwd: resolve(__dirname, '../../..'), env: { ...process.env, TMPDIR: raiz }, stdio: ['ignore', 'pipe', 'pipe'],
    })
    let erros = ''
    p.stderr.on('data', d => { erros += String(d) })
    const saiu = new Promise<number | null>(r => p.on('close', r))
    try {
      await vi.waitFor(() => expect(existsSync(marca)).toBe(true), { timeout: 30_000 })
      p.kill('SIGINT')
      expect(await saiu).toBe(130)
      expect(erros).toContain(aviso)
      expect(readdirSync(raiz).filter(n => n.startsWith('obs-ensaio-'))).toEqual([])
    } finally {
      p.kill('SIGKILL')
    }
  }, 60_000)
})

describe('ensaiar-restauracao: a linha que se cola no Terminal', () => {
  it('carrega na raiz e, sem terminal e sem a variável, sai 2 com a frase', () => {
    const env = { ...process.env }
    delete env.OBS_ARQUIVO_DB_URL
    const linha = 'npx tsx --tsconfig apps/web/tsconfig.json scripts/obs-arquivo.ts ensaiar-restauracao --classe serie --mes 2026-10 --por a@b.co'
    const r = spawnSync('/bin/sh', ['-c', linha], { cwd: RAIZ, env, encoding: 'utf8', timeout: 90_000 })
    expect(r.stderr).toContain('OBS_ARQUIVO_DB_URL não está definida')
    expect(r.status).toBe(2)
  }, 100_000)
})
