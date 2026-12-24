/**
 * O reporter `list` conta os pulados sem dizer o motivo. Este acrescenta uma linha por teste pulado
 * no arquivo H4_PULADOS, que o rodar.sh imprime no resumo final.
 */
import { appendFileSync } from 'node:fs'
import type { Reporter, Suite } from '@playwright/test/reporter'

export default class ReporterPulados implements Reporter {
  private suite?: Suite

  onBegin(_config: unknown, suite: Suite) {
    this.suite = suite
  }

  onEnd() {
    const destino = process.env.H4_PULADOS
    if (!destino) return
    for (const t of this.suite?.allTests() ?? []) {
      // outcome, e não onTestEnd: inclui o que nem rodou (série interrompida por falha)
      if (t.outcome() !== 'skipped') continue
      const anotacoes = [...t.annotations, ...t.results.flatMap((r) => r.annotations)]
      const motivo = anotacoes.find((a) => (a.type === 'skip' || a.type === 'fixme') && a.description)?.description
      const fase = `${process.env.H4_FASE} ${process.env.H4_SERVIDOR}`
      const semTexto = anotacoes.some((x) => x.type === 'fixme') ? 'test.fixme' : 'sem motivo anotado (falha anterior na série?)'
      appendFileSync(destino, `[${fase}] ${t.title}: ${motivo ?? semTexto}\n`)
    }
  }
}
