import { ref } from 'vue'
import { fetchCsrf, memberMe, memberLogin, memberLogout } from '@/api'

const member = ref(null)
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
