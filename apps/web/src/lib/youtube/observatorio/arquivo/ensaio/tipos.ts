/**
 * L103 (ensaiar-restauracao): os tipos do acesso ao B2 (T5, `./b2`), que o núcleo (T6, `./comando`) recebe por injeção.
 */

export interface Rclone { executar(args: string[]): Promise<{ codigo: number; saida: string; erro: string }> }

export type RemotoConferido = { ok: true } | { ok: false; motivo: 'nao_e_b2' | 'sem_config' }

export interface ArquivoRemoto { id: string; filho: 'numerico' | 'texto'; caminho: string }

/**
 * Cada `id` pedido volta em UMA das quatro listas. O arquivo de cada `id` em `ok` está decifrado em
 * `join(destino, filho, caminho)` (o mesmo desenho do remoto).
 */
export type Baixados =
  | { ok: string[]; ausentes: string[]; estragados: string[]; naoAutentica: string[] }
  | { falha: 'sem_acesso' | 'nada_no_remoto' }

export type ConferirRemoto = (rclone: Rclone, remoto: string) => Promise<RemotoConferido>

export type Baixar = (rclone: Rclone, remoto: string, arquivos: ArquivoRemoto[], destino: string) => Promise<Baixados>
