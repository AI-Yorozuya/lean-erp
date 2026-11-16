// E2E 那一套（infra/docker-compose.e2e.yml）：跟你本機開發那一套分開，自己一個資料庫。
// global-setup.js、base.js、./ops 都從這裡拿：compose 指令、專案名、瀏覽器打的網址。
//   LEAN_E2E_PROJECT：compose 專案名（預設 lean-stack-e2e）；LEAN_E2E_PORT：對外的埠（預設 5274）。
//   同一台開了好幾份 checkout、各自要跑 E2E，兩個都換掉。
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const COMPOSE_FILE = path.join(ROOT, 'infra', 'docker-compose.e2e.yml')
export const PROJECT = process.env.LEAN_E2E_PROJECT || 'lean-stack-e2e'
export const PORT = process.env.LEAN_E2E_PORT || '5274'
// 瀏覽器打的網址：前台在 /、後台在 /admin/、後端在 /api/（跟正式環境一樣同一個網址）
export const URL = `http://localhost:${PORT}`
// docker compose -p <專案> -f infra/docker-compose.e2e.yml <args…>
export const compose = (...args) => ['compose', '-p', PROJECT, '-f', COMPOSE_FILE, ...args]
