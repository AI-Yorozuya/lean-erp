import { computed, ref, watch } from 'vue'
import { listLastPrices } from '@/api'
import { toast } from '@/lib/toast'

export function useLastPrices(form, editable) {
  const lastPrices = ref({})
  const wanted = computed(() => {
    const ids = [...new Set(form.value.items.map((i) => i.item_id).filter(Boolean))].sort((a, b) => a - b)
    return editable.value && form.value.customer_id && ids.length ? `customer_id=${form.value.customer_id}&item_ids=${ids}` : ''
  })
  watch(
    wanted,
    async (query) => {
      lastPrices.value = {}
      if (!query) return
      try {
        const found = await listLastPrices(Object.fromEntries(new URLSearchParams(query)))
        if (query === wanted.value) lastPrices.value = Object.fromEntries(found.map((p) => [p.item_id, p]))
      } catch {
        if (query === wanted.value) toast('上次報的價載入失敗，重新整理再試一次')
      }
    },
    { immediate: true },
  )
  return lastPrices
}
