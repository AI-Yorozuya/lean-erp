import { defineConfig, devices } from '@playwright/test'
import { URL } from './stack.js'

export default defineConfig({
  testDir: '.',
  testMatch: /e2e_.*\.spec\.js$/,
  globalSetup: './global-setup.js',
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
