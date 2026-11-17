import { computed } from 'vue'
import { useSession } from '@/session'

export function useRole() {
  const { user } = useSession()
  const role = computed(() => user.value?.role ?? null)
  const can = (...roles) => role.value === 'admin' || roles.includes(role.value)
  return { role, can, user }
}
