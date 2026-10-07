// 現在登入的人是什麼角色。管理員（系統架構・角色 admin）什麼都做得到。
import { computed } from 'vue'
import { useSession } from '@/session'

export function useRole() {
  const { user } = useSession()
  const role = computed(() => user.value?.role ?? null)
  const can = (...roles) => role.value === 'admin' || roles.includes(role.value)
  return { role, can, user }
}
