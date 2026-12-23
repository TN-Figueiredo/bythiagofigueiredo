/**
 * E2E logado do CMS (roteiro de 23/12, seção C, passos 1-7, 10 e 12). Roda contra `next build` + `next start`.
 * Pré-requisitos: Supabase local deste repo (com gotrue) e semeado, apps/web/.env.test, sem .env.local,
 * e o shell com `source e2e/cms-junto/ambiente.sh` (é dele que os servidores herdam o ambiente e a trava de rede).
 */
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, devices } from '@playwright/test'

const WEB = resolve(__dirname, '..')
const LOGS = resolve(WEB, 'test-results/cms-junto-logs')
mkdirSync(LOGS, { recursive: true })

export default defineConfig({
  testDir: './cms-junto',
  // um banco só, e os passos 6 e 7 esperam o cache do resolver
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: [['list'], ['html', { outputFolder: '../playwright-report', open: 'never' }]],
  outputDir: '../test-results/cms-junto',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:3997',
    timezoneId: 'America/Sao_Paulo',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    actionTimeout: 15_000,
  },
  projects: [
    { name: 'login', testMatch: 'login.spec.ts' },
    {
      name: 'passos',
      testMatch: 'passos.spec.ts',
      dependencies: ['login'],
      use: { storageState: resolve(WEB, 'e2e/.auth/cms-junto.json') },
    },
  ],
  globalSetup: './cms-junto/global-setup.ts',
  globalTeardown: './cms-junto/global-teardown.ts',
  webServer: [
    {
      command: `npx tsx src/index.ts > "${LOGS}/api.log" 2>&1`,
      cwd: resolve(WEB, '../api'),
      port: 3333,
      reuseExistingServer: false,
      env: {
        SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
        SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
        WEB_URL: 'http://localhost:3997',
        PORT: '3333',
      },
    },
    {
      command: `npx next start -p 3997 > "${LOGS}/web.log" 2>&1`,
      cwd: WEB,
      port: 3997,
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
})
