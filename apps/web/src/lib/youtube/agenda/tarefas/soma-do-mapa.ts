import * as Sentry from '@sentry/nextjs'
import { somarPendentes } from '@/lib/youtube/horaria/somar'
import { DEFINICAO_SOMA_DO_MAPA } from '../definicoes'
import type { ResultadoTarefa, Tarefa } from '../tipos'

/** Quanto a soma pode gastar por disparo, contado do começo dela (leitura horária perdida pelas tarefas seguintes não volta). */
export const ORCAMENTO_DA_SOMA_MS = 10_000
/** Depois disto, contado de `t0`, não começa lote novo: sobra tempo para a última ida terminar antes do `fimAteMs`; reserva: com `comecaAteMs` de 50 s o orçamento acaba antes. */
export const SOMA_ATE_MS = 70_000

/**
 * `soma_do_mapa` (E15 parte 2, T4a): delega a `somarPendentes`, que já devolve só código de catálogo e número.
 * O lote é de 200 pares (`PARES_POR_LOTE`). Em produção, `aplicar(500)` levou em média 2,1 s (máximo 2,8 s) e uma ida passou dos
 * 5 s do site (`BANCO_MS`): a gravação entrou e a rodada saiu como erro.
 * A definição (rótulo, período, tolerância do vigia, tempos, frases) mora em `agenda/definicoes.ts`.
 */
export const somaDoMapa: Tarefa = {
  ...DEFINICAO_SOMA_DO_MAPA,
  rodar: async (c): Promise<ResultadoTarefa> => {
    const inicio = c.agora()
    const temTempo = (): boolean => c.agora() - inicio < ORCAMENTO_DA_SOMA_MS && c.agora() - c.t0 < SOMA_ATE_MS
    try {
      return await somarPendentes({ sb: c.sb, temTempo })
    } catch (err) {
      Sentry.captureMessage('soma_do_mapa: inesperado: ' + (err instanceof Error ? err.name : typeof err), 'error')
      return { estado: 'erro', feitas: 0, deixadas: null, motivo: 'inesperado' }
    }
  },
}
