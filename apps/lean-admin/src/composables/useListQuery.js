import { ref, reactive, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { pageReady } from '@/lib/pageReady'

export function useListQuery({ defaults = {}, fetcher, pageSize = 20 }) {
  const route = useRoute()
  const router = useRouter()

  const read = () => {
    const q = {}
    for (const [k, v] of Object.entries(defaults)) q[k] = route.query[k] ?? v
    q.page = Math.max(1, Math.trunc(Number(route.query.page)) || 1)
    return q
  }
  const query = reactive(read())
  const list = ref([])
  const total = ref(0)
  const extra = ref({})
  const loading = ref(false)
  const failed = ref(false)

  let seq = 0
  async function refresh() {
    const mine = ++seq
    loading.value = true
    failed.value = false
    try {
      const res = await fetcher({ ...read(), page_size: pageSize })
      if (mine !== seq) return
      list.value = res.results
      total.value = res.count
      extra.value = res
      query.page = res.page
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
    const q = { ...route.query }
    for (const [k, v] of Object.entries(defaults)) {
      const val = typeof query[k] === 'string' ? query[k].trim() : query[k]
      if (val !== v && val !== '' && val !== null && val !== undefined) q[k] = String(val)
      else delete q[k]
    }
    if (query.page > 1) q.page = String(query.page)
    else delete q.page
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
  let loaded
  watch(
    () => route.query,
    () => {
      if (route.name !== name) return
      const next = read()
      for (const [k, v] of Object.entries(next)) {
        if (typeof query[k] === 'string' && typeof v === 'string' && query[k].trim() === v) continue
        query[k] = v
      }
      loaded = refresh()
    },
    { immediate: true },
  )

  return { ready: pageReady(loaded), query, list, total, extra, loading, failed, refresh, onSearch, onPageChange, pageSize }
}
