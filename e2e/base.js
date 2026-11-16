// 每一支 E2E 都從這裡 import：import { test, expect } from './base.js'
// 每一支開始之前，E2E 那一套（infra/docker-compose.e2e.yml）的資料庫清空、重灌同一份種子資料（後端 manage.py e2e_reset），
// 所以每一支都從同一份種子資料開始，不互相干擾，連跑兩次也一樣；先準備的資料只用種子裡有的。
// 清的只有 E2E 那一套自己的資料庫：你本機開發那一套（docker-compose.local.yml）自己建的資料不會動。
import { test as base, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { compose, PROJECT } from './stack.js'

export function resetData() {
  try {
    execFileSync('docker', compose('exec', '-T', 'backend', 'uv', 'run', 'python', 'manage.py', 'e2e_reset'), { stdio: 'pipe' })
  } catch (e) {
    throw new Error(`E2E 開始前重設資料沒成功（compose 專案 ${PROJECT}）：${String(e.stderr || e.message).slice(-300)}`)
  }
}

export const test = base.extend({
  // 每一支開始之前自動重設，spec 裡不用寫
  resetToSeed: [async ({}, use) => { resetData(); await use() }, { auto: true }],
})
export { expect }
