/**
 * L103 (ensaiar-restauracao), T4: leitura dos arquivos `.csv.gz` baixados do B2. Puro, só `node:`/relativo.
 * Todo defeito é uma recusa nomeada (`ArquivoRecusado.motivo`): nunca sai uma leitura parcial.
 * O cabeçalho contra o catálogo da produção e as contagens são conferidos por quem chama; a saída (`linhas`) entra
 * direto no `carregar` de `./banco`.
 */
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { CsvInvalido, lerCsv } from '../csv'

export type MotivoDaRecusa = 'truncado' | 'sha_errado' | 'parte_faltando' | 'cabecalho_diferente' | 'formato_invalido'

export class ArquivoRecusado extends Error {
  constructor(readonly motivo: MotivoDaRecusa, detalhe: string) {
    super(detalhe)
    this.name = 'ArquivoRecusado'
  }
}

export interface ArquivoLido { colunas: string[]; linhas: Array<Array<string | null>> }

/** `sha256` em hexadecimal, o dos bytes do arquivo como está no B2 (comprimido). */
export function conferirSha(bytes: Uint8Array, sha256: string): void {
  const lido = createHash('sha256').update(bytes).digest('hex')
  if (lido !== sha256) throw new ArquivoRecusado('sha_errado', 'o sha256 do arquivo não é o do registro')
}

function descomprimir(bytes: Uint8Array): Buffer {
  if (bytes.byteLength === 0) throw new ArquivoRecusado('truncado', 'arquivo vazio')
  try {
    return gunzipSync(bytes)
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code === 'Z_BUF_ERROR') throw new ArquivoRecusado('truncado', 'o gzip acaba antes do fim')
    throw new ArquivoRecusado('formato_invalido', 'o gzip está estragado')
  }
}

export function lerArquivo(bytes: Uint8Array): ArquivoLido {
  const cru = descomprimir(bytes)
  // toda linha do arquivo termina em `\n` (inclusive o cabeçalho): sem ele, a última linha veio cortada
  if (cru.byteLength === 0 || cru[cru.byteLength - 1] !== 0x0a) throw new ArquivoRecusado('truncado', 'o CSV acaba no meio de uma linha')
  let texto: string
  try {
    texto = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(cru)
  } catch {
    throw new ArquivoRecusado('formato_invalido', 'o CSV não é UTF-8')
  }
  try {
    return lerCsv(texto)
  } catch (erro) {
    if (erro instanceof CsvInvalido) throw new ArquivoRecusado('formato_invalido', erro.message)
    throw erro
  }
}

/** `partes` já lidas, na ordem do número da parte; `esperadas` é o `units.parts` do registro. */
export function juntarPartes(partes: ReadonlyArray<ArquivoLido>, esperadas: number): ArquivoLido {
  const [primeira] = partes
  if (primeira === undefined || partes.length !== esperadas) {
    throw new ArquivoRecusado('parte_faltando', `o registro tem ${esperadas} parte(s); vieram ${partes.length}`)
  }
  const { colunas } = primeira
  for (const p of partes) {
    if (p.colunas.length !== colunas.length || p.colunas.some((c, i) => c !== colunas[i])) {
      throw new ArquivoRecusado('cabecalho_diferente', 'as partes têm cabeçalhos diferentes')
    }
  }
  return { colunas: [...colunas], linhas: partes.flatMap(p => p.linhas) }
}
