/** `next build` com o mesmo ambiente do servidor de teste (NEXT_PUBLIC_* entra no pacote no build). */
import { spawnSync } from 'node:child_process'
import { ENV_SERVIDOR } from './env'

process.exit(spawnSync('npx', ['next', 'build'], { stdio: 'inherit', env: { ...process.env, ...ENV_SERVIDOR } }).status ?? 1)
