// 每一支 E2E 都從這裡 import：import { test, expect } from './base.js'
// 每一支開始之前，本機那套的資料庫清空、重灌同一份種子資料（後端 manage.py e2e_reset，只在 DEBUG 跑得動），
// 所以每一支都從同一份種子資料開始，不互相干擾，連跑兩次也一樣；先準備的資料只用種子裡有的。本機資料庫裡自己建的東西會被清掉。
// 本機那套用哪個 compose 專案名起的，照 ./ops 的找法：label working_dir 是這個 repo 的 infra/；找不到就用 compose 檔寫的 lean-stack。
//   要指定：LEAN_E2E_PROJECT=<專案名> npm run e2e
import { test as base, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const COMPOSE = path.join(ROOT, 'infra', 'docker-compose.local.yml')

function project() {
  if (process.env.LEAN_E2E_PROJECT) return process.env.LEAN_E2E_PROJECT
  try {
    const out = execFileSync('docker', ['ps', '--filter', `label=com.docker.compose.project.working_dir=${path.join(ROOT, 'infra')}`,
      '--format', '{{.Label "com.docker.compose.project"}}'], { encoding: 'utf8' })
    return out.split('\n').find(Boolean) || 'lean-stack'
  } catch {
    return 'lean-stack'
  }
}

export function resetData() {
  const proj = project()
  try {
    execFileSync('docker', ['compose', '-p', proj, '-f', COMPOSE, 'exec', '-T', 'backend', 'uv', 'run', 'python', 'manage.py', 'e2e_reset'], { stdio: 'pipe' })
  } catch (e) {
    throw new Error(`E2E 開始前重設資料沒成功（compose 專案 ${proj}）：整套要起著（docker compose -f infra/docker-compose.local.yml up --build -d），後端要是 DEBUG。${String(e.stderr || '').slice(-300)}`)
  }
}

export const test = base.extend({
  // 每一支開始之前自動重設，spec 裡不用寫
  resetToSeed: [async ({}, use) => { resetData(); await use() }, { auto: true }],
})
export { expect }
