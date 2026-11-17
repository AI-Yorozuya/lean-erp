import { execFileSync } from 'node:child_process'
import { compose, PORT, URL } from './stack.js'

export default async function globalSetup() {
  try {
    execFileSync('docker', compose('up', '-d', '--build'), { stdio: 'pipe', env: { ...process.env, LEAN_E2E_PORT: PORT } })
  } catch (e) {
    throw new Error(`E2E 那一套起不來（docker 有開嗎？埠 ${PORT} 被佔了就設 LEAN_E2E_PORT 換一個）：${String(e.stderr || e.message).slice(-400)}`, { cause: e })
  }
  const ready = async (path) => { try { return (await fetch(`${URL}${path}`)).ok } catch { return false } }
  for (let i = 0; i < 90; i++) {
    if ((await ready('/api/v1/health')) && (await ready('/admin/')) && (await ready('/'))) return
    await new Promise((ok) => setTimeout(ok, 2000))
  }
  throw new Error(`等了 3 分鐘，${URL} 還打不到後端或後台：docker ${compose('logs', 'web', 'admin', 'backend').join(' ')} 看錯在哪`)
}
