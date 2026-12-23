/** Roteiro, seções C e E: log do servidor sem stack, e a trava de rede carregada nos dois servidores. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const LOGS = resolve(__dirname, '../../test-results/cms-junto-logs')

export default function globalTeardown() {
  const rede = readFileSync(process.env.TRAVA_LOG!, 'utf-8').split('\n')
  const carregadas = rede.filter((l) => l.startsWith('carregada'))
  const bloqueados = [...new Set(rede.filter((l) => l.startsWith('BLOQUEADO') && !l.endsWith(' example.com')))]
  console.log(`trava de rede: ${carregadas.length} processo(s); tentativas barradas: ${bloqueados.join(', ') || 'nenhuma'}`)

  const falhas: string[] = []
  if (!carregadas.some((l) => /next start/.test(l))) falhas.push('trava não carregou no next start')
  if (!carregadas.some((l) => /src\/index\.ts/.test(l))) falhas.push('trava não carregou na API')
  for (const nome of ['web.log', 'api.log']) {
    const stack = readFileSync(resolve(LOGS, nome), 'utf-8')
      .split('\n')
      .filter((l) => /^\s+at .+:\d+:\d+|⨯|"level":(50|60)/.test(l))
    if (stack.length) falhas.push(`${nome} tem ${stack.length} linha(s) de erro/stack, a 1ª: ${stack[0]!.trim().slice(0, 200)}`)
  }
  if (falhas.length) throw new Error(falhas.join('\n'))
}
