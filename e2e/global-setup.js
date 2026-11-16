// 跑 E2E 之前：把 E2E 那一套（infra/docker-compose.e2e.yml）起起來，等到從瀏覽器那個網址打得到後端（/api）和後台（/admin/）。
// 已經起著就只是確認一下（up -d 不會重建沒改過的容器）。第一次起要 build 後端、npm install 前端，約 1 到 3 分鐘。
// 跑完不關，下次比較快；要關：npm run down。
import { execFileSync } from 'node:child_process'
import { compose, PORT, URL } from './stack.js'

export default async function globalSetup() {
  try {
    execFileSync('docker', compose('up', '-d', '--build'), { stdio: 'pipe', env: { ...process.env, LEAN_E2E_PORT: PORT } })
  } catch (e) {
    throw new Error(`E2E 那一套起不來（docker 有開嗎？埠 ${PORT} 被佔了就設 LEAN_E2E_PORT 換一個）：${String(e.stderr || e.message).slice(-400)}`)
  }
  // 前台的 vite 起好、後端 migrate 完、後台的 vite 起好（各自第一次要 npm install），三個都通才開始
  const ready = async (path) => { try { return (await fetch(`${URL}${path}`)).ok } catch { return false } }
  for (let i = 0; i < 90; i++) {
    if ((await ready('/api/v1/health')) && (await ready('/admin/')) && (await ready('/'))) return
    await new Promise((ok) => setTimeout(ok, 2000))
  }
  throw new Error(`等了 3 分鐘，${URL} 還打不到後端或後台：docker ${compose('logs', 'web', 'admin', 'backend').join(' ')} 看錯在哪`)
}
