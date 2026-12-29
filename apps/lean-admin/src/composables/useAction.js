import { ref } from 'vue'
import { errorText } from '@/lib/errors'
import { toast, toastDone } from '@/lib/toast'

export function useAction() {
  const busy = ref(false)
  async function run(action, message) {
    if (busy.value) return false
    busy.value = true
    try {
      await action()
      if (message) toastDone(message)
      return true
    } catch (err) {
      toast(errorText(err, '沒有成功，稍後再試一次'))
      return false
    } finally {
      busy.value = false
    }
  }
  return { busy, run }
}
