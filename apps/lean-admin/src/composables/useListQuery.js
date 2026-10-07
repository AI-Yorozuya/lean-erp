// 列表頁的查詢狀態（照 top-admin useListView 的用法），但正本放在網址：
// 重整、貼給別人、上一頁回來都是同一個畫面。換條件用 replace、換頁用 push；換條件一律回第 1 頁。
import { ref, reactive, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

export function useListQuery({ defaults = {}, fetcher, pageSize = 20 }) {
  const route = useRoute()
  const router = useRouter()

  const read = () => {
    const q = {}
    for (const [k, v] of Object.entries(defaults)) q[k] = route.query[k] ?? v
    q.page = Number(route.query.page) || 1
    return q
  }
  const query = reactive(read()) // 畫面綁這份（搜尋框打字時先不改網址）
  const list = ref([])
  const total = ref(0)
  const extra = ref({}) // 後端多回的東西（例：頁籤數字）
  const loading = ref(false)
  const failed = ref(false)

  async function refresh() {
    loading.value = true
    failed.value = false
    try {
      const res = await fetcher({ ...read(), page_size: pageSize })
      list.value = res.items
      total.value = res.count
      extra.value = res
    } catch {
      failed.value = true
      list.value = []
      total.value = 0
    } finally {
      loading.value = false
    }
  }

  function toUrl(push) {
    const q = {}
    for (const [k, v] of Object.entries(defaults)) {
      const val = typeof query[k] === 'string' ? query[k].trim() : query[k]
      if (val !== v && val !== '' && val !== null && val !== undefined) q[k] = String(val)
    }
    if (query.page > 1) q.page = String(query.page)
    ;(push ? router.push : router.replace)({ query: q })
  }
  const onSearch = () => {
    query.page = 1
    toUrl(false)
  }
  const onPageChange = (p) => {
    query.page = p
    toUrl(true)
  }

  const name = route.name
  watch(
    () => route.query,
    () => {
      if (route.name !== name) return // 正在離開這頁
      Object.assign(query, read())
      refresh()
    },
    { immediate: true },
  )

  return { query, list, total, extra, loading, failed, refresh, onSearch, onPageChange, pageSize }
}
