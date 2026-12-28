import { ref } from 'vue'
import { errorText } from '@/lib/errors'
import { toast, toastDone } from '@/lib/toast'

export function useRowConfirm({ action, done, failed, after }) {
  const confirm = ref({ open: false, loading: false, row: null })
  function ask(row) {
    confirm.value = { open: true, loading: false, row }
  }
  async function submit() {
    const { row } = confirm.value
    confirm.value.loading = true
    try {
      await action(row)
      confirm.value.open = false
      toastDone(done(row))
      after()
    } catch (err) {
      toast(errorText(err, failed))
    } finally {
      confirm.value.loading = false
    }
  }
  return { confirm, ask, submit }
}
