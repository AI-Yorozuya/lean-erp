<script setup>
// 客人（＝後端 Member；預約第一次來順手建檔）。規則見 intents/會員管理.md。
// 這頁是「客戶帳」的入口（第五幕播種的鉤子）：對預約店，重點不是 email——
// 是**來過幾次、上次什麼時候、爽約幾次**（常爽約的客人看得出來＝訂金升級鉤的證據）。
// 仍刻意留白：沒有新增/編輯/停用、沒有操作欄——那些是「你試」的缺口，學員指名讓 AI 補。
import { computed, onMounted, ref } from 'vue'
import { Search } from '@lucide/vue'
import { listMembers } from '@/api/member'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import DataTable from '@/components/DataTable.vue'
import Pagination from '@/components/Pagination.vue'
import { TableCell } from '@/components/ui/table'

const members = ref([])
const searchInput = ref('')
const loading = ref(false)
const errorMsg = ref('')

// 欄位定義（餵給 DataTable）。姓名吃剩餘寬度。email 拿掉了——預約客人不註冊，那欄永遠是空的。
const columns = [
  { label: '姓名' },
  { label: '電話', width: 'w-36' },
  { label: '來過幾次', width: 'w-24', align: 'center' },
  { label: '爽約', width: 'w-20', align: 'center' },
  { label: '上次預約', width: 'w-28', align: 'center' },
  { label: '建檔日期', width: 'w-28', align: 'center' },
]

// 分頁（客戶端；整包載入後切頁）。每頁筆數可調（分頁最右邊的選單）。
const page = ref(1)
const pageSize = ref(20)
const totalPages = computed(() => Math.max(1, Math.ceil(members.value.length / pageSize.value)))
const pagedMembers = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return members.value.slice(start, start + pageSize.value)
})
function goPage(p) {
  page.value = Math.min(Math.max(1, p), totalPages.value)
}
function setPageSize(n) { pageSize.value = n; page.value = 1 } // 改每頁筆數 → 回第一頁

async function load() {
  loading.value = true
  errorMsg.value = ''
  try {
    members.value = (await listMembers({ pageSize: 100, search: searchInput.value })).items
    page.value = 1 // 每次搜尋後回第一頁
  } catch (e) {
    errorMsg.value = '載入失敗,請稍後再試'
    console.error(e)
  } finally {
    loading.value = false
  }
}
onMounted(load)
</script>

<template>
  <div class="flex h-full flex-col">
    <h1 class="shrink-0 text-lg font-semibold leading-none tracking-tight">客人</h1>

    <div class="mt-5 flex min-h-0 flex-1 flex-col rounded-lg border bg-card p-5 shadow-sm">
      <p v-if="errorMsg" class="text-destructive mb-3 shrink-0 text-sm">{{ errorMsg }}</p>

      <!-- 工具列：只有搜尋。新增/狀態/篩選都留白＝「你試」的缺口。 -->
      <div class="mb-4 flex shrink-0 items-center gap-2">
        <div class="flex w-56">
          <Input v-model="searchInput" placeholder="搜尋客人姓名…" class="relative rounded-r-none focus-visible:z-10" @keyup.enter="load" />
          <Button variant="outline" size="icon" class="shrink-0 rounded-l-none border-l-0" title="搜尋" @click="load"><Search class="size-4" /></Button>
        </div>
      </div>

      <!-- 表格：客戶帳一眼看（沒有操作欄；編輯/停用是「你試」的缺口）。 -->
      <DataTable :items="pagedMembers" :columns="columns" :loading="loading">
        <template #row="{ item: m }">
          <TableCell class="font-medium">{{ m.name }}</TableCell>
          <TableCell class="tabular-nums">{{ m.phone || '—' }}</TableCell>
          <TableCell class="text-center tabular-nums">{{ m.visit_count || '—' }}</TableCell>
          <TableCell class="text-center tabular-nums">
            <span :class="m.no_show_count ? 'text-destructive font-medium' : 'text-muted-foreground'">
              {{ m.no_show_count || '—' }}
            </span>
          </TableCell>
          <TableCell class="text-center tabular-nums">{{ m.last_booking_at || '—' }}</TableCell>
          <TableCell class="text-center tabular-nums">{{ m.registered_at }}</TableCell>
        </template>
        <template #empty>還沒有客人——有人在預約頁約了第一格，這裡就會有人</template>
      </DataTable>

      <!-- 分頁（釘在卡底）-->
      <div class="mt-4 shrink-0">
        <Pagination :page="page" :total-pages="totalPages" :page-size="pageSize" @update:page="goPage" @update:page-size="setPageSize" />
      </div>
    </div>
  </div>
</template>
