import { ref } from 'vue'
import { me, login as apiLogin, logout as apiLogout } from '@/api'

const user = ref(null)
let checked = false

export function useSession() {
  async function ensure() {
    if (checked) return !!user.value
    checked = true
    try {
      user.value = await me()
    } catch {
      user.value = null
    }
    return !!user.value
  }
  async function login(username, password) {
    user.value = await apiLogin(username, password)
  }
  async function logout() {
    await apiLogout()
    user.value = null
  }
  return { user, ensure, login, logout }
}
