// E2E（瀏覽器在真的畫面上從登入一路做到結果）：一個要驗的地方一支，放在 e2e/，檔名照系統架構網頁驗收頁那一列。
//   意圖 e2e_intent_<第幾件>.spec.js、流程 e2e_flow_<資料 id>.spec.js、看得到哪幾筆有限制的頁 e2e_scope_<頁 id>.spec.js。
// 跑之前整套要起著（docker compose -f infra/docker-compose.local.yml up --build -d）。每一支開始前 e2e/base.js 把資料庫重設成種子資料（seed_demo），
//   每一支都從同一份資料開始（spec 從 ./base.js import test）；往外送的 LINE、信看寄件匣（e2e/outbox.js）。
//   全部跑：npm run e2e
//   跑一支給人看：npx playwright test e2e/e2e_flow_employee.spec.js --headed（或 --ui，旁邊列每一步）
//   前台不在 5174（同一台開了好幾套）：LEAN_E2E_URL=http://localhost:5184 npm run e2e
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  testMatch: /e2e_.*\.spec\.js$/,
  // 一支走一條路，步驟有先後；同一套資料庫，一次跑一支
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: process.env.LEAN_E2E_URL || 'http://localhost:5174',
    locale: 'zh-TW',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
