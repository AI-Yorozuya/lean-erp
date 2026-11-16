// 登入的會員（誰在逛）。只有一份，殼、路由守衛、各頁都讀這裡。
// 真相在後端 session；前端這份只是快取，開站先問一次 /member/me（沒登入回 401，就是訪客）。
import { ref } from 'vue'
import { fetchCsrf, memberMe, memberLogin, memberLogout } from '@/api'

const member = ref(null) // { name, email, created_at } 或 null（訪客）
// 開站問的那一次：殼和路由守衛同時要問，共用同一個請求，等它回來再判斷（不然後問的那個會先拿到「還沒登入」）
let checking = null

export function useSession() {
  function ensure() {
    checking ??= (async () => {
      try {
        await fetchCsrf()
        member.value = await memberMe()
      } catch {
        member.value = null
      }
    })()
    return checking.then(() => !!member.value)
  }
  async function login(email, password) {
    await fetchCsrf()
    member.value = await memberLogin(email, password)
  }
  async function logout() {
    await memberLogout()
    member.value = null
  }
  return { member, ensure, login, logout }
}
