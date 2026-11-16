// E2E（瀏覽器在真的畫面上從登入一路做到結果）：一個要驗的地方一支，放在這個資料夾（專案最上層的 e2e/），檔名照系統架構網頁驗收頁那一列。
//   意圖 e2e_intent_<第幾件>.spec.js、流程 e2e_flow_<資料 id>.spec.js、看得到哪幾筆有限制的頁 e2e_scope_<頁 id>.spec.js。
// 放在最上層、不放在哪個前端底下：一支 E2E 可能從前台走到後台，跨好幾個網站。
// 跑在 E2E 專用的那一套（infra/docker-compose.e2e.yml，自己一個資料庫）：global-setup.js 先把它起起來，
//   每一支開始前 base.js 把那一套的資料庫重設成種子資料（seed_demo），你本機開發那一套的資料不動。
//   往外送的 LINE、信看寄件匣（outbox.js）。
//   全部跑：cd e2e && npm run e2e（第一次先 npm install、npx playwright install chromium）
//   跑一支給人看：npx playwright test e2e_flow_employee.spec.js --headed（或 --ui，旁邊列每一步）
//   跑完那一套留著；要關：npm run down
import { defineConfig, devices } from '@playwright/test'
import { URL } from './stack.js'

export default defineConfig({
  testDir: '.',
  testMatch: /e2e_.*\.spec\.js$/,
  globalSetup: './global-setup.js',
  // 一支走一條路，步驟有先後；同一套資料庫，一次跑一支
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: URL,
    locale: 'zh-TW',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
