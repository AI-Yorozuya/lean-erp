import { ref, watch } from 'vue'
import { listLastPrices } from '@/api'
import { toast } from '@/lib/toast'

export function useLastPrice(customerId, itemId, quoteId) {
  const last = ref(null)
  watch(
    [customerId, itemId],
    async ([customer, item], _, onCleanup) => {
      let stale = false
      onCleanup(() => (stale = true))
      last.value = null
      if (!customer || !item) return
      try {
        const [found] = await listLastPrices({ customer_id: customer, item_ids: item, quote_id: quoteId() || undefined })
        if (!stale) last.value = found ?? null
      } catch {
        if (!stale) toast('上次報的價載入失敗，重新整理再試一次')
      }
    },
    { immediate: true },
  )
  return last
}
