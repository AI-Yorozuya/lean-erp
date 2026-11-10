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

  // 搜尋框打字停一下就會查，請求變多：晚回來的舊回應要丟掉，不然舊結果會蓋掉新的
  // （.agents/skills/engineering-craft/前端出錯的經驗.md 第 23 條）。
  let seq = 0
  async function refresh() {
    const mine = ++seq
    loading.value = true
    failed.value = false
    try {
      const res = await fetcher({ ...read(), page_size: pageSize })
      if (mine !== seq) return
      list.value = res.items
      total.value = res.count
      extra.value = res
    } catch {
      if (mine !== seq) return
      failed.value = true
      list.value = []
      total.value = 0
    } finally {
      if (mine === seq) loading.value = false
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
      const next = read()
      // 網址存的是去掉頭尾空白的字。畫面上那一格去掉空白後跟網址一樣，就留著畫面上的：
      // 不然打「王 」停一下自動查完，剛打的空白被洗掉，接著打的字會黏上去。
      for (const [k, v] of Object.entries(next)) {
        if (typeof query[k] === 'string' && typeof v === 'string' && query[k].trim() === v) continue
        query[k] = v
      }
      refresh()
    },
    { immediate: true },
  )

  return { query, list, total, extra, loading, failed, refresh, onSearch, onPageChange, pageSize }
}
