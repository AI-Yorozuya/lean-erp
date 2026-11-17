import { test as base, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { compose, PROJECT } from './stack.js'

export function resetData() {
  try {
    execFileSync('docker', compose('exec', '-T', 'backend', 'uv', 'run', 'python', 'manage.py', 'e2e_reset'), { stdio: 'pipe' })
  } catch (e) {
    throw new Error(`E2E 開始前重設資料沒成功（compose 專案 ${PROJECT}）：${String(e.stderr || e.message).slice(-300)}`, { cause: e })
  }
}

export const test = base.extend({
  resetToSeed: [async ({}, use) => { resetData(); await use() }, { auto: true }],
})
export { expect }
