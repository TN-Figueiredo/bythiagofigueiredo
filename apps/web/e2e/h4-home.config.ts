/**
 * Config própria do e2e da home nova (H4). Separada da playwright.config.ts porque:
 *  - o servidor NUNCA é reaproveitado (um servidor já de pé leria o .env.local, com SES real);
 *  - o SES é desviado para um servidor falso em 127.0.0.1 e as chaves AWS são falsas;
 *  - cada fase (H4_FASE) sobe o próprio servidor, com o data cache apagado antes (ver rodar.sh).
 * H4_FASE: base | dados | vazio. H4_SERVIDOR: dev (padrão) | start (contra `next build`).
 */
import { defineConfig, devices } from '@playwright/test'
import { ENV_SERVIDOR, APP_PORT, APP_URL } from './h4-home/env'

// homepage.spec.ts importa @axe-core/playwright, que não está no package.json: sem o pacote o arquivo derruba
// a carga da suíte inteira. Só entra quando o pacote existir; a falta é avisada em toda execução.
const temAxe = (() => {
  try {
    require.resolve('@axe-core/playwright')
    return true
  } catch {
    console.warn('AVISO: homepage.spec.ts FORA da fase base: @axe-core/playwright não está instalado')
    return false
  }
})()

const FASES = {
  base: [
    'tests/public/home-redesenho.spec.ts',
    'tests/public/ads-consent.spec.ts',
    ...(temAxe ? ['tests/public/homepage.spec.ts'] : []),
  ],
  dados: ['h4-home/dados.spec.ts'],
  vazio: ['h4-home/vazio.spec.ts'],
}

const fase = (process.env.H4_FASE ?? 'base') as keyof typeof FASES
if (!FASES[fase]) throw new Error(`H4_FASE inválida: ${fase}`)
const modo = process.env.H4_SERVIDOR === 'start' ? 'start' : 'dev'

export default defineConfig({
  testDir: '.',
  testMatch: FASES[fase],
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: `../test-results/h4-${fase}-${modo}`,
  use: { ...devices['Desktop Chrome'], baseURL: APP_URL, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  globalSetup: './fixtures/global-setup.ts',
  globalTeardown: './fixtures/global-teardown.ts',
  webServer: {
    command: `next ${modo} -p ${APP_PORT}`,
    cwd: '..',
    // `port` (e não `url`): a sonda não pode visitar a home antes da semente e encher o cache.
    port: APP_PORT,
    reuseExistingServer: false,
    timeout: 180_000,
    env: ENV_SERVIDOR,
  },
})
