import { ref } from 'vue'
import { toast } from '@/lib/toast'

export function useDocHistory({ list, compare }) {
  const logs = ref([])
  const comparison = ref({ open: false, busy: false, result: null })

  async function load(id) {
    try {
      logs.value = await list(id)
    } catch {
      logs.value = []
      toast('異動紀錄載入失敗，重新整理再試一次')
    }
  }
  async function compareLogs(id, picked) {
    comparison.value.busy = true
    try {
      comparison.value = { open: true, busy: false, result: await compare(id, picked) }
    } catch {
      comparison.value.busy = false
      toast('版本比對載入失敗，再試一次')
    }
  }
  return { logs, comparison, load, compareLogs }
}
