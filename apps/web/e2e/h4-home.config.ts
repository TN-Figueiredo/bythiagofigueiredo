/**
 * Config própria do e2e da home nova (H4). Separada da playwright.config.ts porque:
 *  - o servidor NUNCA é reaproveitado (um servidor já de pé leria o .env.local, com SES real);
 *  - o SES é desviado para um servidor falso em 127.0.0.1 e as chaves AWS são falsas;
 *  - cada fase (H4_FASE) sobe o próprio servidor, com o data cache apagado antes (ver rodar.sh).
 * H4_FASE: base | ads | dados | vazio. H4_SERVIDOR: dev (padrão) | start (contra `next build`).
 */
import { defineConfig, devices } from '@playwright/test'
import { ENV_SERVIDOR, APP_PORT, APP_URL } from './h4-home/env'

const FASES = {
  base: ['tests/public/home-redesenho.spec.ts', 'tests/public/homepage.spec.ts'],
  // fase própria: visita "/" sem semente, e o data cache cheio esconderia os posts semeados pela base
  ads: ['tests/public/ads-consent.spec.ts'],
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
  // a 1ª compilação do `next dev` com o Mac carregado passa dos 30 s padrão
  timeout: 90_000,
  retries: 0,
  reporter: [['list'], ['./h4-home/reporter-pulados.ts']],
  // uma pasta por volta: a repetição seguinte não apaga o trace da que reprovou
  outputDir: `../test-results/h4-${fase}-${modo}-${process.env.H4_VOLTA ?? '1'}`,
  use: { ...devices['Desktop Chrome'], baseURL: APP_URL, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  globalSetup: './h4-home/global-setup.ts',
  globalTeardown: './h4-home/global-teardown.ts',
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
