// Chave SÓ DE LEITURA da Bancada (media-production, D03 T4b). ESCREVE NO BANCO DE PRODUÇÃO: só o dono roda.
//   bash apps/web/scripts/bancada-chave.sh                    (--seco da criação: só mostra)
//   bash apps/web/scripts/bancada-chave.sh --criar
//   bash apps/web/scripts/bancada-chave.sh --revogar <id>
// Com --seco junto, --criar e --revogar só mostram. A chave fica em ~/.config/media-production/cms.env (0600);
// nem a chave nem o hash são impressos, e nenhuma mensagem de erro do banco é repassada (pode trazer o hash).
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { createHash, randomBytes } from 'node:crypto'
import {
  accessSync, closeSync, constants, fchmodSync, fsyncSync, lstatSync, mkdirSync, openSync,
  readFileSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { parse } from 'dotenv'

const PROJETO = 'novkqtvcnsiwhkxihurk.supabase.co'
const DOMINIO = 'bythiagofigueiredo.com'
const PREFIXO = 'bancada-leitura-'
const DIAS = 180
const ESPERA_MS = 5000
// key_hash fica fora de propósito (nunca sai do banco): a troca do hash de outra linha não é vista por esta foto.
// last_used_at também fica fora: o CMS o muda a cada pedido.
const COLUNAS = 'id, site_id, name, permissions, expires_at, revoked_at, user_id, created_by'
const CAMPOS = ['site_id', 'name', 'permissions', 'expires_at', 'revoked_at', 'user_id', 'created_by'] as const

export interface Deps {
  db: Pick<SupabaseClient, 'from'>
  projetoUrl: string
  destino: string
  /** Caminho absoluto do .sh, para os comandos prontos dos avisos. */
  comando: string
  agora: () => number
  aleatorio: (n: number) => Buffer
  dormir: (ms: number) => Promise<unknown>
  dizer: (texto: string) => void
}

interface Linha {
  id: string
  site_id: string
  name: string
  permissions: string[]
  expires_at: string | null
  revoked_at: string | null
  user_id: string | null
  created_by: string | null
}

class Parou extends Error {}

type Pedido = { acao: 'criar'; seco: boolean } | { acao: 'revogar'; id: string; seco: boolean }

export function lerArgumentos(args: string[]): Pedido | null {
  let seco = false
  let criar = false
  let id: string | null = null
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--seco') seco = true
    else if (a === '--criar') criar = true
    else if (a === '--revogar' && id === null) {
      const v = args[++i]
      if (!v || v.startsWith('-')) return null
      id = v
    } else return null
  }
  if (criar && id !== null) return null
  if (id !== null) return { acao: 'revogar', id, seco }
  return { acao: 'criar', seco: seco || !criar }
}

/** Linha pronta para colar no zsh. */
function rodarSh(d: Deps, ...args: string[]): string {
  const caminho = /^[\w./-]+$/.test(d.comando) ? d.comando : `'${d.comando.replaceAll("'", "'\\''")}'`
  return ['bash', caminho, ...args].join(' ')
}

const sha256 = (t: string) => createHash('sha256').update(t).digest('hex')
const diaDeSaoPaulo = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(ms)

/** Consulta que não respondeu ou devolveu erro vira `falha` (só o código, nunca a mensagem). */
async function consultar(q: PromiseLike<unknown>): Promise<{ data: unknown; count: number | null; falha: string | null }> {
  try {
    const r = (await q) as { data: unknown; count?: number | null; error: { code?: string } | null }
    return { data: r.data, count: r.count ?? null, falha: r.error ? r.error.code || 'sem código' : null }
  } catch {
    return { data: null, count: null, falha: 'sem resposta' }
  }
}

async function conferirProjetoESite(d: Deps): Promise<string> {
  let url: URL | null = null
  try { url = new URL(d.projetoUrl) } catch { url = null }
  if (!url || url.protocol !== 'https:' || url.host !== PROJETO) {
    throw new Parou(`o projeto do banco não é o esperado (${PROJETO}).`)
  }
  const r = await consultar(d.db.from('sites').select('id').contains('domains', [DOMINIO]))
  if (r.falha) throw new Parou(`não consegui consultar o site (${r.falha}).`)
  const sites = (r.data ?? []) as { id: string }[]
  if (sites.length !== 1) throw new Parou(`o domínio ${DOMINIO} deu ${sites.length} sites; esperava exatamente um.`)
  d.dizer(`banco: ${PROJETO} | site: ${DOMINIO} (${sites[0]!.id})`)
  return sites[0]!.id
}

async function fotografar(d: Deps): Promise<Linha[]> {
  const r = await consultar(d.db.from('pipeline_api_keys').select(COLUNAS, { count: 'exact' }))
  if (r.falha) throw new Parou(`não consegui ler as chaves (${r.falha}); confira se a coluna expires_at existe.`)
  const linhas = (r.data ?? []) as Linha[]
  if (r.count !== linhas.length) throw new Parou(`a foto das chaves veio incompleta (${linhas.length} de ${r.count}).`)
  return linhas
}

const ativa = (l: Linha, agora: number) => l.revoked_at === null && (l.expires_at === null || !(Date.parse(l.expires_at) <= agora))

function mostrarFoto(d: Deps, linhas: Linha[]) {
  d.dizer(`chaves: total ${linhas.length}, ativas ${linhas.filter((l) => ativa(l, d.agora())).length}`)
  for (const l of linhas) {
    d.dizer(`  ${l.id} | ${l.name} | ${JSON.stringify(l.permissions)} | validade ${l.expires_at ?? 'sem'} | revogada ${l.revoked_at ?? 'não'}`)
  }
}

/** Linhas de `antes` que mudaram ou sumiram, e linhas que apareceram além de `esperadas`. */
function diferencas(antes: Linha[], depois: Linha[], esperadas: string[]): string[] {
  const out: string[] = []
  const agora = new Map(depois.map((l) => [l.id, l]))
  for (const a of antes) {
    const b = agora.get(a.id)
    if (!b) { out.push(`id ${a.id}: a linha sumiu`); continue }
    for (const c of CAMPOS) if (JSON.stringify(a[c]) !== JSON.stringify(b[c])) out.push(`id ${a.id}: mudou ${c}`)
  }
  const conhecidas = new Set([...antes.map((l) => l.id), ...esperadas])
  for (const b of depois) if (!conhecidas.has(b.id)) out.push(`id ${b.id}: linha nova que não é deste script`)
  return out
}

function existe(caminho: string): boolean {
  try { lstatSync(caminho); return true } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw new Parou(`não consegui conferir ${caminho}.`)
  }
}

function conferirDestino(destino: string) {
  if (existe(destino)) throw new Parou(`o arquivo ${destino} já existe; apague-o você mesmo antes de criar outra chave.`)
  let pasta = dirname(destino)
  while (!existe(pasta)) pasta = dirname(pasta)
  try {
    if (!statSync(pasta).isDirectory()) throw new Error('não é pasta')
    accessSync(pasta, constants.W_OK)
  } catch {
    throw new Parou(`não dá para gravar em ${pasta}.`)
  }
}

function gravarArquivo(destino: string, chave: string) {
  mkdirSync(dirname(destino), { recursive: true, mode: 0o700 })
  const fd = openSync(destino, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600)
  try {
    fchmodSync(fd, 0o600)
    writeFileSync(fd, `CMS_URL=https://${DOMINIO}\nCMS_CHAVE=${chave}\n`)
    fsyncSync(fd)
  } catch (e) {
    unlinkSync(destino)
    throw e
  } finally {
    closeSync(fd)
  }
}

async function criar(d: Deps, seco: boolean): Promise<void> {
  const site = await conferirProjetoESite(d)
  const antes = await fotografar(d)
  mostrarFoto(d, antes)
  const impede = antes.filter((l) => l.name.startsWith(PREFIXO) && ativa(l, d.agora()))
  if (impede.length) {
    const linhas = impede.map((l) => `id ${l.id}: ${rodarSh(d, '--revogar', l.id)}`)
    throw new Parou(`já há chave ativa da Bancada. Para trocar, revogue primeiro. ${linhas.join(' ; ')}`)
  }
  const nome = PREFIXO + diaDeSaoPaulo(d.agora()).replaceAll('-', '')
  const venceEm = d.agora() + DIAS * 86_400_000
  conferirDestino(d.destino)
  if (seco) {
    d.dizer(`SECO: eu criaria ${nome}, permissão ["read"], validade ${diaDeSaoPaulo(venceEm)} (${DIAS} dias), em ${d.destino}. nada foi gravado.`)
    return
  }

  const chave = 'pk_prod_' + d.aleatorio(32).toString('hex')
  const hash = sha256(chave)
  gravarArquivo(d.destino, chave)

  const conferir = `O arquivo ${d.destino} foi mantido. Rode ${rodarSh(d)} (sem opção, lista as chaves): se ${nome} aparecer ativa, `
    + `rode o comando de revogar que ele mostra, apague ${d.destino} e crie de novo; se não aparecer, só apague ${d.destino}`
  const insert = await consultar(d.db.from('pipeline_api_keys').insert({
    site_id: site, name: nome, key_hash: hash, permissions: ['read'], expires_at: new Date(venceEm).toISOString(),
  }))
  if (insert.falha) await d.dormir(ESPERA_MS)

  // A releitura é pelo hash do que está NO ARQUIVO: achar a linha prova que os dois batem.
  let doArquivo: string
  try {
    doArquivo = /^CMS_CHAVE=(.+)$/m.exec(readFileSync(d.destino, 'utf8'))?.[1] ?? ''
  } catch {
    throw new Parou(`não consegui reler o arquivo da chave ${nome}. ${conferir}`)
  }
  const releitura = await consultar(d.db.from('pipeline_api_keys').select('id').eq('key_hash', sha256(doArquivo)))
  if (releitura.falha) throw new Parou(`a releitura falhou (${releitura.falha}) depois de gravar ${nome}. ${conferir}`)
  const achadas = (releitura.data ?? []) as { id: string }[]
  if (achadas.length === 0 && insert.falha) {
    unlinkSync(d.destino)
    throw new Parou(`não achei a chave ${nome} após 5 s (${insert.falha}). Apaguei o arquivo. Daqui a 1 minuto, rode sem opção para confirmar: ${rodarSh(d)}`)
  }
  if (achadas.length !== 1) throw new Parou(`a releitura achou ${achadas.length} linhas para ${nome}. ${conferir}`)
  const id = achadas[0]!.id

  let depois: Linha[]
  try {
    depois = await fotografar(d)
  } catch (e) {
    if (!(e instanceof Parou)) throw e
    throw new Parou(`${e.message} A chave ${nome} (id ${id}) foi gravada e o arquivo ${d.destino} mantido. Para desfazer: ${rodarSh(d, '--revogar', id)}`)
  }
  const erros = diferencas(antes, depois, [id])
  if (depois.length !== antes.length + 1) erros.push(`total ${depois.length}, esperava ${antes.length + 1}`)
  const nova = depois.find((l) => l.id === id)
  if (!nova) erros.push(`id ${id}: não aparece na foto`)
  else {
    if (nova.name !== nome) erros.push(`id ${id}: errado name`)
    if (JSON.stringify(nova.permissions) !== '["read"]') erros.push(`id ${id}: errado permissions`)
    if (nova.site_id !== site) erros.push(`id ${id}: errado site_id`)
    if (nova.revoked_at !== null) erros.push(`id ${id}: errado revoked_at`)
    if (!nova.expires_at || Date.parse(nova.expires_at) !== venceEm) erros.push(`id ${id}: errado expires_at`)
  }
  if ((statSync(d.destino).mode & 0o777) !== 0o600) erros.push(`${d.destino}: modo diferente de 0600`)
  if (erros.length) {
    throw new Parou(`${erros.join('; ')}. Nada foi consertado sozinho. A chave nova (id ${id}) e o arquivo ${d.destino} foram mantidos. `
      + `Para desfazer: ${rodarSh(d, '--revogar', id)}`)
  }

  d.dizer(`CRIADA: id ${id} | nome ${nome} | vence em ${diaDeSaoPaulo(venceEm)} | arquivo ${d.destino} (0600)`)
  d.dizer(`Conferido: ${antes.length} outras chaves iguais à foto, total ${depois.length}.`)
}

async function revogar(d: Deps, id: string, seco: boolean): Promise<void> {
  const site = await conferirProjetoESite(d)
  const antes = await fotografar(d)
  mostrarFoto(d, antes)
  const alvo = antes.find((l) => l.id === id)
  if (!alvo) throw new Parou(`não há chave com id ${id}.`)
  if (!alvo.name.startsWith(PREFIXO)) throw new Parou(`a chave ${id} (${alvo.name}) não é da Bancada: o nome não começa com ${PREFIXO}.`)
  if (alvo.site_id !== site) throw new Parou(`a chave ${id} é de outro site.`)
  if (alvo.revoked_at !== null) throw new Parou(`a chave ${id} já está revogada em ${alvo.revoked_at}; não troco a data.`)
  if (seco) {
    d.dizer(`SECO: eu revogaria ${id} (${alvo.name}), preenchendo só revoked_at. nada foi gravado.`)
    return
  }

  const quando = d.agora()
  const update = await consultar(
    d.db.from('pipeline_api_keys').update({ revoked_at: new Date(quando).toISOString() }).eq('id', id).is('revoked_at', null),
  )
  if (update.falha) await d.dormir(ESPERA_MS)

  let depois: Linha[]
  try {
    depois = await fotografar(d)
  } catch (e) {
    if (!(e instanceof Parou)) throw e
    throw new Parou(`${e.message} Não sei se a chave ${id} foi revogada. Para conferir: ${rodarSh(d, '--revogar', id, '--seco')}`)
  }
  const erros = diferencas(antes.filter((l) => l.id !== id), depois, [id])
  const lida = depois.find((l) => l.id === id)
  if (!lida) erros.push(`id ${id}: a linha sumiu`)
  else {
    if (!lida.revoked_at || Date.parse(lida.revoked_at) !== quando) erros.push(`id ${id}: errado revoked_at`)
    for (const c of CAMPOS) {
      if (c !== 'revoked_at' && JSON.stringify(lida[c]) !== JSON.stringify(alvo[c])) erros.push(`id ${id}: mudou ${c}`)
    }
  }
  const outras = erros.length ? ` ${erros.join('; ')}. Nada foi consertado sozinho.` : ''
  if (lida && lida.revoked_at === null) {
    throw new Parou(`a chave ${id} CONTINUA ATIVA: o banco não gravou a revogação (${update.falha ?? 'nenhuma linha mudou'}). `
      + `Rode de novo: ${rodarSh(d, '--revogar', id)}${outras ? ` |${outras}` : ''}`)
  }
  if (outras) throw new Parou(`${lida ? `A chave ${id} ficou revogada.` : ''}${outras}`)

  d.dizer(`REVOGADA: id ${id} (${alvo.name}). Vale no próximo pedido. Conferido: as outras chaves iguais à foto.`)
  d.dizer(`Apague você o arquivo ${d.destino} (se for o desta chave).`)
}

export async function executar(args: string[], d: Deps): Promise<number> {
  const pedido = lerArgumentos(args)
  if (!pedido) {
    d.dizer('PAROU: opção não reconhecida. Uso: [--seco] | --criar [--seco] | --revogar <id> [--seco]')
    return 2
  }
  try {
    if (pedido.acao === 'criar') await criar(d, pedido.seco)
    else await revogar(d, pedido.id, pedido.seco)
    return 0
  } catch (e) {
    const texto = e instanceof Parou
      ? e.message
      : `erro inesperado (${e instanceof Error ? e.name : 'desconhecido'}); confira o arquivo ${d.destino} e liste as chaves: ${rodarSh(d)}`
    d.dizer(`PAROU: ${texto}`)
    return 1
  }
}

async function main(): Promise<number> {
  const comando = process.env.BANCADA_SH || resolve('apps/web/scripts/bancada-chave.sh')
  const arquivo = resolve(process.env.BANCADA_ENV_FILE || 'apps/web/.env.local')
  let env: Record<string, string>
  try {
    env = parse(readFileSync(arquivo))
  } catch {
    console.log(`PAROU: não consegui ler ${arquivo}.`)
    return 1
  }
  const url = env.NEXT_PUBLIC_SUPABASE_URL
  const servico = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !servico) {
    console.log(`PAROU: faltam NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY em ${arquivo}.`)
    return 1
  }
  console.log(`credencial do banco: ${arquivo}`)
  const db = createClient(url, servico, {
    auth: { persistSession: false },
    global: { fetch: (entrada, init) => fetch(entrada, { ...init, signal: AbortSignal.timeout(20_000) }) },
  })
  return executar(process.argv.slice(2), {
    db,
    comando,
    projetoUrl: url,
    destino: join(homedir(), '.config/media-production/cms.env'),
    agora: Date.now,
    aleatorio: randomBytes,
    dormir: (ms) => new Promise((r) => setTimeout(r, ms)),
    dizer: (t) => console.log(t),
  })
}

// Só roda quando chamado como script: o teste importa `executar` sem tocar em banco nenhum.
if (process.argv[1]?.endsWith('provision-bancada-read-key.ts')) {
  main().then((c) => { process.exitCode = c }, () => {
    console.log('PAROU: falha inesperada; rode o mesmo .sh sem opção para listar as chaves.')
    process.exitCode = 1
  })
}
