// @vitest-environment node
// Guardian for the temporal-rot class of test bugs (see CLAUDE.md "Regras
// anti-regressão de testes"): a hardcoded future date in a fixture silently
// becomes "expiring"/"expired" when the wall clock catches up and breaks CI
// with no code change (happened 2026-07-01 with Q2 fixtures, and 3 social
// suites were armed with '2027-06-01' expiries). Fixtures that interact with
// expiry logic must be relative (Date.now() + N days) or run under fake timers.
import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

// e2e (Playwright *.spec) is outside vitest but its fixtures rot the same way.
const TEST_ROOTS = ['test', 'src', 'lib', 'e2e']
const APP_ROOT = join(__dirname, '..', '..')

// Dynamic floor: anything dated next year onwards is "future". Current-year
// fixtures are allowed — they don't rot forward the way future expiries do,
// and files pinning "now" (fake timers) legitimately use them. Computing the
// floor from the wall clock keeps this guardian itself from rotting.
const FUTURE_YEAR_FLOOR = new Date().getUTCFullYear() + 1

// ISO-ish dates anywhere in the line (quotes, template literals, mid-string),
// plus numeric constructors: new Date(2027, …) / Date.UTC(2027, …).
const ISO_DATE = /\b(20\d{2})-\d{2}-\d{2}/g
const NUMERIC_CTOR = /(?:new\s+Date|Date\.UTC)\(\s*(20\d{2})\s*,/g

function futureYearsIn(line: string): number[] {
  const years: number[] = []
  for (const re of [ISO_DATE, NUMERIC_CTOR]) {
    re.lastIndex = 0
    for (let m = re.exec(line); m !== null; m = re.exec(line)) {
      const y = Number(m[1])
      if (y >= FUTURE_YEAR_FLOOR) years.push(y)
    }
  }
  return years
}

// Files verified to use future dates inertly (no wall-clock comparison on the
// consuming path). Re-verify before adding to this list.
const ALLOWLIST = new Set([
  // C1 (OAuth do Observatório): datas de 2027 são entrada de funções puras de calendário de SP
  // (`diaDeVencimentoSp`, `entradaDeConferencia`) e retorno simulado de rpc; nenhuma compara com o relógio
  'test/youtube/observatorio/acesso-ia-vencimento.test.ts',
  // C1 T21b: relógio fixo (AGORA 2026-11-12; fake timers na página, `agoraMs` explícito no estado); 2027 é só o vencimento simulado
  'test/youtube/observatorio/acesso-ia-estado-da-pessoa.test.ts',
  'test/app/cms-conectar-ia-page.test.tsx',
  'test/youtube/observatorio/acesso-ia-liberacao.test.ts',
  // C1: 2031 é o balde simulado (`p_now` explícito) que o próprio teste cria e apaga na limpeza
  'test/integration/c1-teto-e-taxa.test.ts',
  // F2b T5: `hoje` é parâmetro de gatilhoD2 (nunca o relógio); 2027-09-08 é a fronteira do placebo de
  // impressões (regra do spec), e as datas de 2027 só exercitam os dois lados dela
  'test/youtube/observatorio/sinais/medida/estimador.test.ts',
  // M6a: relógio simulado do arquivo (`obs_archive.agora`/`hoje` por set_config, `relogio`/`relogioSessao`
  // nos testes de integração; `hojeSP`/`agora` passados às funções puras). Os únicos Date.now() são medida
  // de duração (corridas) ou relógio falso do vitest (ações); nenhum compara com a data real
  'test/integration/manutencao-m6-corridas.test.ts',
  'test/integration/manutencao-m6-descarte.test.ts',
  'test/integration/manutencao-m6-destaque.test.ts',
  'test/integration/manutencao-m6-portao.test.ts',
  'test/integration/manutencao-m6-saida-estado.test.ts',
  'test/integration/manutencao-m6-teste-encerrado.test.ts',
  // M8 (L103): o mesmo relógio simulado da M6
  'test/integration/manutencao-m8-portao.test.ts',
  // L105 B: o mesmo relógio simulado da M6 (as datas de 2027 entram em `obs_archive.agora` e em `missing_since`)
  'test/integration/manutencao-series-portao-piso.test.ts',
  'test/youtube/observatorio/arquivo-estado-do-mes.test.ts',
  'test/youtube/observatorio/arquivo-frases-saida.test.ts',
  'test/youtube/observatorio/arquivo-interruptor.test.ts',
  'test/youtube/observatorio/arquivo-mensal-frases-remocao.test.ts',
  'test/youtube/observatorio/arquivo-pecas-saida.test.tsx',
  'test/youtube/observatorio/arquivo-saida-acoes.test.ts',
  'test/youtube/observatorio/arquivo-saida-encaixar.test.tsx',
  // M3b: relógio simulado do arquivo (`obs_archive.agora` por set_config e AGORA
  // passado como argumento); nem teste nem código leem Date.now()
  'test/integration/manutencao-m3b-b2.test.ts',
  'test/youtube/observatorio/arquivo-mensal-estado.test.ts',
  // M5: o mesmo relógio simulado (`obs_archive.hoje`/`agora`). Os `now()` do arquivo
  // são só marcas de presença (sealed_at, lost_at, detached_at); dívida: trocar pelo
  // relógio simulado antes de 2027-01-15 (ledger da M5, Tarefa 16)
  'test/integration/manutencao-m5-leitores.test.ts',
  // M5 Tarefa 4: relógio explícito (AGORA passado ao carregador); o único Date.now()
  // é de um teste de fiação em que a data de 2027 só é repassada e comparada por igualdade
  'test/youtube/observatorio/carregador-online-desde.test.ts',
  'test/youtube/observatorio/online-desde.test.ts',
  // M5 Tarefa 5-6 (peça 1): funções puras com relógio explícito (`now`/`agoraMs`/`hojeSP` passados);
  // nenhum Date.now()/new Date() sem argumento nos arquivos, as datas de 2027 só entram como entrada
  'test/youtube/observatorio/eixo-arquivo.test.tsx',
  'test/youtube/observatorio/peca1.test.ts',
  'test/youtube/observatorio/peca1-canal.test.ts',
  'test/youtube/observatorio/peca1-telas.test.tsx',
  'test/youtube/observatorio/peca1-videos.test.tsx',
  // mocked refreshToken return value — only persisted via toISOString(), never
  // compared against Date.now() (verified in lib/social/workflows.ts)
  'test/lib/social/execute-with-retry.test.ts',
  // pure function with an explicit input date (getNextMonthRange('2026-12-01')
  // → 2027 range) — no wall clock involved
  'test/api/links/cron-partition-maintenance.test.ts',
  // '2099-06-01' is a deliberate far-future sentinel for the schedule
  // validator ("scheduledFor must be in the future") — rots in 2099
  'test/api/pipeline/publish-blog.test.ts',
  // pure date math over an explicit `from` input (leap-year slot expansion);
  // neither test nor source touches Date.now()
  'lib/newsletter/cadence-slots.test.ts',
  // confere a lista de produção (lib/conferencias.ts), cujas datas reais incluem 2027 (conferências de 90 e 180 dias da E20);
  // as funções puras do mesmo arquivo usam datas relativas a um AGORA com timers falsos, e nenhuma data aqui é
  // comparada com o relógio (a única comparação com "hoje" usa o relógio real, para feitaEm)
  'test/lib/conferencias.test.ts',
  // funções puras do calendário das medidas (E5a T1) com data de entrada explícita e datas de 2027 como resultado do cálculo
  // (viradas de ano e de fevereiro); nenhuma lê o relógio
  'test/youtube/observatorio/medidas-telas-calendario.test.ts',
  // Comparar (E5): hojeSP é ENTRADA explícita das funções puras ('2027-12-01' = "depois das datas fixas do calendário das medidas");
  // nada aqui lê o relógio, e uma data relativa quebraria o sentido do teste (precisa ser posterior às marcas fixas de 2027)
  'test/youtube/observatorio/comparar-e5-medidas.test.ts',
  'test/youtube/observatorio/comparar-e5-tela.test.tsx',
  'test/youtube/observatorio/comparar-longos-publicados.test.ts',
  'test/youtube/observatorio/contexto-ia-comparar.test.tsx',
  // página do canal (E5a T16/T18): hojeSP é ENTRADA explícita das funções puras (blocoDeDirecao, linhaDoTempo); datas de 2027 simulam
  // "hoje" depois das marcas fixas do calendário das medidas; nada aqui lê o relógio e uma data relativa quebraria o sentido do teste
  'test/youtube/observatorio/medidas-canal-direcao.test.ts',
  'test/youtube/observatorio/medidas-canal-linha-do-tempo.test.ts',
  // this guardian's own patterns
  'test/unit/test-hygiene.test.ts',
])

function collectTestFiles(dir: string): string[] {
  if (!existsSync(dir)) return []
  const entries = readdirSync(dir, { withFileTypes: true, recursive: true })
  return entries
    .filter((e) => e.isFile() && /\.(test|spec)\.[cm]?[jt]sx?$/.test(e.name))
    .map((e) => join(e.parentPath, e.name))
}

describe('test-suite hygiene', () => {
  it('no hardcoded future-year date literals in test fixtures (temporal rot)', () => {
    const offenders: string[] = []
    for (const root of TEST_ROOTS) {
      for (const file of collectTestFiles(join(APP_ROOT, root))) {
        const rel = relative(APP_ROOT, file)
        if (ALLOWLIST.has(rel)) continue
        const lines = readFileSync(file, 'utf8').split('\n')
        lines.forEach((line, i) => {
          if (futureYearsIn(line).length > 0) offenders.push(`${rel}:${i + 1}  ${line.trim()}`)
        })
      }
    }
    expect(
      offenders,
      `Hardcoded future dates rot into expiry zones and break CI on wall clock.\n` +
        `Use relative dates (new Date(Date.now() + N * 864e5).toISOString()) or\n` +
        `vi.useFakeTimers({ now, toFake: ['Date'] }). If genuinely inert, add the\n` +
        `file to the ALLOWLIST in ${relative(APP_ROOT, __filename)} with a rationale.\n\n` +
        offenders.join('\n'),
    ).toEqual([])
  })
})
