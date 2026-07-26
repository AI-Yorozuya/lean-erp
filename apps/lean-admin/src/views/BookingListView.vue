<script setup>
// 預約表，兩種看法（右上切換）：
//   ① 格子（預設）＝會議室預約那種看板：**Y 軸顧問 × X 軸時間**，一眼看完一天誰被約走。
//      格子的四種狀態（有人約／空著／公休關班／不排班）由後端算，前端只上色。點有人的格子就能處理。
//   ② 清單＝要找某個客人、翻歷史時用（狀態頁籤／顧問／日期範圍／搜尋／分頁，全部送後端）。
// 每筆的動作由後端 available_actions 決定——狀態機的真相在後端，前端只畫按鈕。
// 「班表」鈕：看每位顧問的週班表（可整段開關）＋加單日公休。
import { computed, onMounted, ref } from 'vue'
import {
  Search, Check, UserCheck, UserX, Ban, RotateCcw, CalendarCog, Trash2, Plus,
  ChevronLeft, ChevronRight, LayoutGrid, List,
} from '@lucide/vue'
import {
  listBookings,
  getDayGrid,
  transitionBooking,
  listRules,
  toggleRule,
  listClosedDates,
  createClosedDate,
  deleteClosedDate,
  getSlots,
} from '@/api/booking'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import Pagination from '@/components/Pagination.vue'
import DataTable from '@/components/DataTable.vue'
import DatePicker from '@/components/DatePicker.vue'
import { TableCell } from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'

// 欄位（備註省略 width = 吃剩餘寬度）。
const columns = [
  { label: '日期', width: 'w-36', align: 'center' },
  { label: '時間', width: 'w-20', align: 'center' },
  { label: '顧問', width: 'w-24' },
  { label: '客人', width: 'w-28' },
  { label: '電話', width: 'w-32' },
  { label: '狀態', width: 'w-24', align: 'center' },
  { label: '客人備註' },
  { label: '送出', width: 'w-28', align: 'center' },
]

// 送出時間在列表只需要「幾月幾號幾點」——年份省掉（同一年份的單看年沒資訊）。
const shortStamp = (s) => (s || '').slice(5)

// 狀態不用 tag，用文字樣式：要行動的（待確認/已預約）粗體黑字，結束的灰字。
const statusClass = (s) =>
  s === 'PENDING' || s === 'BOOKED' ? 'font-medium text-foreground' : 'text-muted-foreground'

// 每個動作長什麼樣（順序固定，只畫後端說合法的那幾顆）。
const ACTIONS = [
  { key: 'confirm', label: '確認', icon: Check },
  { key: 'arrive', label: '標記到店', icon: UserCheck },
  { key: 'no_show', label: '標記爽約', icon: UserX },
  { key: 'restore', label: '恢復（重新檢查有沒有撞班）', icon: RotateCcw },
  { key: 'cancel', label: '取消（格子放回去）', icon: Ban },
]
const rowActions = (b) => ACTIONS.filter((a) => b.available_actions.includes(a.key))

const bookings = ref([])
const loading = ref(false)
const errorMsg = ref('')

const statusTabs = [
  { key: 'all', label: '全部' },
  { key: 'PENDING', label: '待確認' },
  { key: 'BOOKED', label: '已預約' },
  { key: 'ARRIVED', label: '已到店' },
  { key: 'NO_SHOW', label: '爽約' },
  { key: 'CANCELLED', label: '已取消' },
]
const activeStatus = ref('all')
const searchInput = ref('')
const keyword = ref('')
const resourceFilter = ref('')
const dateFrom = ref('')
const dateTo = ref('')
const resources = ref([])

// ── 後端完整篩選＋伺服器端分頁 ──
const count = ref(0)
const statusCounts = ref({})
const pageSize = ref(20)
const page = ref(1)
const totalPages = computed(() => Math.max(1, Math.ceil(count.value / pageSize.value)))
const statusCount = (key) => statusCounts.value[key] ?? 0
const fmtCount = (n) => (n > 999 ? '999+' : n)

function selectStatus(key) { activeStatus.value = key; page.value = 1; load() }
function goPage(p) { page.value = Math.min(Math.max(1, p), totalPages.value); load() }
function setPageSize(n) { pageSize.value = n; page.value = 1; load() }
function search() { keyword.value = searchInput.value.trim(); page.value = 1; load() }
function selectResource(r) {
  resourceFilter.value = r
  page.value = 1
  load()
  if (viewMode.value === 'grid') loadGrid()   // 顧問篩選對兩種檢視都生效
}
function onDateChange() { page.value = 1; load() }
function clearFilters() {
  resourceFilter.value = ''; dateFrom.value = ''; dateTo.value = ''
  searchInput.value = ''; keyword.value = ''; page.value = 1; load()
}
const hasFilter = computed(() => !!(resourceFilter.value || dateFrom.value || dateTo.value || keyword.value))

async function load() {
  loading.value = true
  errorMsg.value = ''
  try {
    const res = await listBookings({
      page: page.value,
      pageSize: pageSize.value,
      search: keyword.value,
      status: activeStatus.value,
      resource: resourceFilter.value,
      dateFrom: dateFrom.value,
      dateTo: dateTo.value,
    })
    bookings.value = res.items
    count.value = res.count
    statusCounts.value = res.status_counts || {}
  } catch (e) {
    errorMsg.value = '載入失敗,請稍後再試'
    console.error(e)
  } finally {
    loading.value = false
  }
}

// ══ 格子看板（Y 軸顧問 × X 軸時間，會議室預約那種）══
// 日常排班用這個（一眼看完一天）；要翻歷史、找某個客人才切「清單」。
const viewMode = ref('grid')          // grid | list
const gridDate = ref(isoToday())
const grid = ref({ date: '', weekday: '', times: [], rows: [], closed_note: '' })
const gridLoading = ref(false)
const cellBooking = ref(null)         // 點開的那一格（有人約的才點得開）

function isoToday() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function shiftDay(n) {
  const [y, m, d] = gridDate.value.split('-').map(Number)
  const dt = new Date(y, m - 1, d + n)
  gridDate.value = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
  loadGrid()
}
const isToday = computed(() => gridDate.value === isoToday())

async function loadGrid() {
  gridLoading.value = true
  errorMsg.value = ''
  try {
    grid.value = await getDayGrid({ date: gridDate.value, resource: resourceFilter.value })
  } catch (e) {
    errorMsg.value = '格子載入失敗,請稍後再試'
    console.error(e)
  } finally {
    gridLoading.value = false
  }
}

// 格子的樣子：有人約＝實心（狀態決定顏色濃淡）、空著＝可約、公休/關班＝斜線、不排班＝留白。
const CELL_CLASS = {
  booked: 'bg-primary/10 border-primary/30 text-foreground hover:bg-primary/20 cursor-pointer',
  open: 'bg-card border-border text-muted-foreground/70',
  closed: 'cell-closed border-border text-muted-foreground/60',
  off: 'bg-muted/30 border-transparent',
}
// 已到店/爽約/已取消是「過去的事」——字灰一階，才不會跟今天要處理的單搶注意力。
const cellTextClass = (b) =>
  b && (b.status === 'ARRIVED' || b.status === 'NO_SHOW') ? 'text-muted-foreground' : 'font-medium'

// 落在沒班的日子（週六日、整天關班）時，一鍵往後找到下一個有班的日子。
async function jumpToWorkday() {
  for (let i = 0; i < 7; i++) {
    shiftDay(1)
    await loadGrid()
    if (grid.value.times.length) return
  }
}

function openCell(cell) {
  if (cell.state === 'booked') cellBooking.value = cell.booking
}

function switchView(mode) {
  viewMode.value = mode
  if (mode === 'grid') loadGrid()
  else load()
}

onMounted(async () => {
  await Promise.all([load(), loadGrid()])
  try {
    resources.value = (await getSlots()).resources
  } catch (e) {
    console.error(e)
  }
})

// ── 狀態轉移 ──
// 取消要先確認（格子會放回去給別人約）；其餘直接送。
const cancelling = ref(null)
const actionError = ref('')

async function runAction(b, action) {
  actionError.value = ''
  try {
    const updated = await transitionBooking(b.id, action)
    const i = bookings.value.findIndex((x) => x.id === updated.id)
    if (i > -1) bookings.value[i] = updated
    if (cellBooking.value?.id === updated.id) cellBooking.value = updated
    load()      // 重撈狀態計數
    loadGrid()  // 格子跟著變（取消會把格子放回可約）
  } catch (e) {
    // 後端擋下來的原因（撞班、非法轉移）直接顯示原句。
    actionError.value = e?.response?.data?.detail || '操作失敗,請稍後再試'
    console.error(e)
  }
}

function onAction(b, action) {
  // 取消要先確認（格子會放回去）。從格子點進來的先把格子的視窗關掉，不疊兩層。
  if (action === 'cancel') { cellBooking.value = null; cancelling.value = b; return }
  runAction(b, action)
}

async function confirmCancel() {
  const b = cancelling.value
  cancelling.value = null
  await runAction(b, 'cancel')
}

// ── 班表 / 公休 dialog ──
const scheduleOpen = ref(false)
const rules = ref([])
const closedDates = ref([])
const newClosedDate = ref('')
const newClosedResource = ref('')
const newClosedReason = ref('')
const scheduleError = ref('')

const WEEK_ORDER = ['週一', '週二', '週三', '週四', '週五', '週六', '週日']
// 班表按「顧問 → 星期」整理成好讀的樣子。
const rulesByResource = computed(() => {
  const map = new Map()
  for (const r of rules.value) {
    const key = r.resource || '全店'
    if (!map.has(key)) map.set(key, new Map())
    const days = map.get(key)
    if (!days.has(r.weekday_display)) days.set(r.weekday_display, [])
    days.get(r.weekday_display).push(r)
  }
  return [...map.entries()].map(([resource, days]) => ({
    resource,
    days: WEEK_ORDER.filter((d) => days.has(d)).map((d) => ({ day: d, rules: days.get(d) })),
  }))
})

async function openSchedule() {
  scheduleOpen.value = true
  scheduleError.value = ''
  try {
    rules.value = await listRules()
    closedDates.value = await listClosedDates()
  } catch (e) {
    scheduleError.value = '班表載入失敗'
    console.error(e)
  }
}

async function onToggleRule(rule) {
  try {
    const updated = await toggleRule(rule.id)
    const i = rules.value.findIndex((x) => x.id === updated.id)
    if (i > -1) rules.value[i] = updated
    loadGrid()
  } catch (e) {
    scheduleError.value = '開關失敗'
    console.error(e)
  }
}

async function addClosedDate() {
  if (!newClosedDate.value) { scheduleError.value = '先選一個日期'; return }
  scheduleError.value = ''
  try {
    await createClosedDate({
      date: newClosedDate.value,
      resource: newClosedResource.value,
      reason: newClosedReason.value,
    })
    closedDates.value = await listClosedDates()
    newClosedDate.value = ''
    newClosedReason.value = ''
    load()
    loadGrid()
  } catch (e) {
    scheduleError.value = e?.response?.data?.detail || '加公休失敗'
    console.error(e)
  }
}

async function removeClosedDate(c) {
  try {
    await deleteClosedDate(c.id)
    closedDates.value = await listClosedDates()
    load()
    loadGrid()
  } catch (e) {
    scheduleError.value = '取消公休失敗'
    console.error(e)
  }
}
</script>

<template>
  <div class="flex h-full flex-col">
    <h1 class="shrink-0 text-lg font-semibold leading-none tracking-tight">預約表</h1>

    <div class="mt-5 flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border bg-card shadow-sm">
      <!-- 狀態篩選 tab（底線式；右側掛檢視切換）-->
      <div class="flex shrink-0 items-center border-b pr-3">
        <!-- 狀態頁籤只在「清單」有意義（格子看的是一天的全貌，不篩狀態）-->
        <template v-if="viewMode === 'list'">
          <button
            v-for="tab in statusTabs"
            :key="tab.key"
            type="button"
            :class="[
              'flex cursor-pointer items-center gap-1.5 whitespace-nowrap border-b-2 px-4 py-3 text-sm transition-colors -mb-px',
              activeStatus === tab.key ? 'border-primary font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            ]"
            @click="selectStatus(tab.key)"
          >
            {{ tab.label }}
            <span
              v-if="tab.key === 'PENDING' || tab.key === 'BOOKED'"
              :class="[
                'inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-0.5 text-xs tabular-nums',
                activeStatus === tab.key ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
              ]"
            >{{ fmtCount(statusCount(tab.key)) }}</span>
          </button>
        </template>
        <div v-else class="px-4 py-3 text-sm">
          <span class="font-medium">一天的格子</span>
          <span class="text-muted-foreground ml-2">待確認 {{ statusCount('PENDING') }} · 已預約 {{ statusCount('BOOKED') }}</span>
        </div>

        <!-- 檢視切換：格子（排班用）⇄ 清單（找人、翻歷史用）-->
        <div class="border-input ml-auto flex overflow-hidden rounded-md border">
          <button
            type="button"
            :class="['flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-sm transition-colors',
                     viewMode === 'grid' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent']"
            @click="switchView('grid')"
          ><LayoutGrid class="size-4" /> 格子</button>
          <button
            type="button"
            :class="['flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-sm transition-colors',
                     viewMode === 'list' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent']"
            @click="switchView('list')"
          ><List class="size-4" /> 清單</button>
        </div>
      </div>

      <div class="flex min-h-0 flex-1 flex-col p-5">
        <p v-if="errorMsg" class="text-destructive mb-3 shrink-0 text-sm">{{ errorMsg }}</p>
        <p v-if="actionError" class="text-destructive mb-3 shrink-0 text-sm">{{ actionError }}</p>

        <!-- 工具列：顧問 / 日期範圍 / 搜尋（左）＋ 班表（右）-->
        <div class="mb-4 flex shrink-0 flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <!-- 顧問（膠囊切換，人少所以不用下拉）-->
            <div class="flex items-center gap-1">
              <button
                type="button"
                :class="[
                  'cursor-pointer rounded-full border px-3 py-1.5 text-sm transition-colors',
                  resourceFilter === '' ? 'border-primary bg-primary text-primary-foreground' : 'border-input text-muted-foreground hover:bg-accent',
                ]"
                @click="selectResource('')"
              >全部顧問</button>
              <button
                v-for="r in resources"
                :key="r"
                type="button"
                :class="[
                  'cursor-pointer rounded-full border px-3 py-1.5 text-sm transition-colors',
                  resourceFilter === r ? 'border-primary bg-primary text-primary-foreground' : 'border-input text-muted-foreground hover:bg-accent',
                ]"
                @click="selectResource(r)"
              >{{ r }}</button>
            </div>

            <!-- 格子檢視：一天一天翻 -->
            <template v-if="viewMode === 'grid'">
              <div class="border-input flex items-center overflow-hidden rounded-md border">
                <button type="button" class="text-muted-foreground hover:bg-accent cursor-pointer px-2 py-1.5" title="前一天" @click="shiftDay(-1)">
                  <ChevronLeft class="size-4" />
                </button>
                <span class="min-w-32 px-2 text-center text-sm tabular-nums">
                  {{ grid.date }}<span class="text-muted-foreground ml-1.5">{{ grid.weekday }}</span>
                </span>
                <button type="button" class="text-muted-foreground hover:bg-accent cursor-pointer px-2 py-1.5" title="後一天" @click="shiftDay(1)">
                  <ChevronRight class="size-4" />
                </button>
              </div>
              <Button v-if="!isToday" variant="ghost" size="sm" class="text-muted-foreground" @click="gridDate = isoToday(); loadGrid()">回到今天</Button>
              <span v-if="grid.closed_note" class="text-destructive text-sm">今天公休（{{ grid.closed_note }}）</span>
            </template>

            <!-- 清單檢視：日期範圍 + 搜尋 -->
            <template v-else>
              <div class="flex w-36"><DatePicker v-model="dateFrom" placeholder="從哪天" @update:model-value="onDateChange" /></div>
              <span class="text-muted-foreground text-sm">–</span>
              <div class="flex w-36"><DatePicker v-model="dateTo" placeholder="到哪天" @update:model-value="onDateChange" /></div>
            </template>

            <!-- 搜尋（只有清單用得上）-->
            <div v-if="viewMode === 'list'" class="flex w-56">
              <Input
                v-model="searchInput"
                placeholder="搜尋客人姓名或電話…"
                class="relative rounded-r-none focus-visible:z-10"
                @keyup.enter="search"
              />
              <Button variant="outline" size="icon" class="shrink-0 rounded-l-none border-l-0" title="搜尋" @click="search">
                <Search class="size-4" />
              </Button>
            </div>

            <Button v-if="hasFilter" variant="ghost" size="sm" class="text-muted-foreground" @click="clearFilters">清除篩選</Button>
          </div>

          <Button variant="outline" @click="openSchedule"><CalendarCog class="size-4" /> 班表</Button>
        </div>

        <!-- ══ 格子看板：Y 軸顧問 × X 軸時間 ══ -->
        <template v-if="viewMode === 'grid'">
          <!-- 格子只佔它需要的高度（兩位顧問不該撐出一個空箱子）；人多就內部捲動 -->
          <div class="scroll-thin min-h-0 max-h-full shrink-0 overflow-auto rounded-lg border">
            <!-- 沒有時間軸＝這天整天沒班（六日不開，或班表整天關掉）-->
            <div v-if="!grid.times.length && !gridLoading" class="py-16 text-center">
              <p class="text-muted-foreground text-sm">{{ grid.weekday }}沒有排班（週六日不開）。</p>
              <Button variant="outline" size="sm" class="mt-3" @click="jumpToWorkday">看下一個上班日</Button>
            </div>
            <table v-else class="w-full border-separate border-spacing-0">
              <thead>
                <tr>
                  <th class="bg-muted/40 sticky left-0 top-0 z-20 w-28 border-b border-r p-2 text-left text-xs font-medium">顧問</th>
                  <th
                    v-for="t in grid.times"
                    :key="t"
                    class="bg-muted/40 sticky top-0 z-10 min-w-20 border-b border-r p-2 text-center text-xs font-medium tabular-nums last:border-r-0"
                  >{{ t }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in grid.rows" :key="row.resource">
                  <th class="bg-card sticky left-0 z-10 w-28 border-b border-r p-2 text-left text-sm font-medium whitespace-nowrap">
                    {{ row.resource }}
                  </th>
                  <td v-for="cell in row.cells" :key="cell.time" class="border-b border-r p-1 align-top last:border-r-0">
                    <div
                      :class="['flex h-14 flex-col justify-center rounded border px-1.5 text-center text-xs transition-colors', CELL_CLASS[cell.state]]"
                      :title="cell.state === 'booked'
                        ? `${cell.booking.customer.name}（${cell.booking.status_display}）· 點一下處理`
                        : cell.state === 'open' ? '空著，客人可以約這一格'
                        : cell.state === 'closed' ? '公休／這段班表關掉了'
                        : '這位顧問這個時間不排班'"
                      @click="openCell(cell)"
                    >
                      <template v-if="cell.state === 'booked'">
                        <span :class="['truncate', cellTextClass(cell.booking)]">{{ cell.booking.customer.name }}</span>
                        <span class="text-muted-foreground truncate">{{ cell.booking.status_display }}</span>
                      </template>
                      <span v-else-if="cell.state === 'open'" class="text-muted-foreground/50">空</span>
                      <span v-else-if="cell.state === 'closed'" class="text-muted-foreground/60">休</span>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- 圖例 -->
          <div class="text-muted-foreground mt-3 flex shrink-0 flex-wrap items-center gap-4 text-xs">
            <span class="flex items-center gap-1.5"><span class="bg-primary/10 border-primary/30 inline-block size-3 rounded border"></span>有人約（點一下處理）</span>
            <span class="flex items-center gap-1.5"><span class="bg-card border-border inline-block size-3 rounded border"></span>空著</span>
            <span class="flex items-center gap-1.5"><span class="cell-closed border-border inline-block size-3 rounded border"></span>公休／關班</span>
            <span class="flex items-center gap-1.5"><span class="bg-muted/30 inline-block size-3 rounded border border-transparent"></span>不排班（午休）</span>
          </div>
        </template>

        <DataTable v-else :items="bookings" :columns="columns" :loading="loading" actions-width="w-40">
          <template #row="{ item: b }">
            <TableCell class="text-center tabular-nums">{{ b.date }}<span class="text-muted-foreground ml-1.5">{{ b.weekday }}</span></TableCell>
            <TableCell class="text-center tabular-nums">{{ b.time }}</TableCell>
            <TableCell>{{ b.resource || '—' }}</TableCell>
            <TableCell class="font-medium">{{ b.customer.name }}</TableCell>
            <TableCell class="tabular-nums">{{ b.customer.phone }}</TableCell>
            <TableCell class="text-center">
              <span :class="statusClass(b.status)">{{ b.status_display }}</span>
            </TableCell>
            <TableCell><span class="block truncate">{{ b.note }}</span></TableCell>
            <TableCell class="text-center tabular-nums">{{ shortStamp(b.created_at) }}</TableCell>
          </template>
          <template #actions="{ item: b }">
            <Button
              v-for="a in rowActions(b)"
              :key="a.key"
              variant="ghost"
              size="icon-sm"
              :class="a.key === 'cancel' ? 'text-destructive hover:text-destructive' : 'text-muted-foreground hover:text-foreground'"
              :title="a.label"
              @click="onAction(b, a.key)"
            >
              <component :is="a.icon" class="size-4" />
            </Button>
          </template>
          <template #empty>
            {{ hasFilter ? '找不到符合的預約' : (activeStatus === 'all' ? '還沒有人約——把預約頁的連結丟進 LINE 就會有單進來' : '此狀態目前沒有預約') }}
          </template>
        </DataTable>

        <div v-if="viewMode === 'list'" class="mt-4 shrink-0">
          <Pagination :page="page" :total-pages="totalPages" :page-size="pageSize" @update:page="goPage" @update:page-size="setPageSize" />
        </div>
      </div>
    </div>

    <!-- 點格子：那一格的單 + 可做的動作 -->
    <Dialog :open="!!cellBooking" @update:open="(v) => { if (!v) cellBooking = null }">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ cellBooking?.date }}（{{ cellBooking?.weekday }}）{{ cellBooking?.time }} · {{ cellBooking?.resource }}</DialogTitle>
          <DialogDescription>{{ cellBooking?.service }} · 目前是「{{ cellBooking?.status_display }}」</DialogDescription>
        </DialogHeader>

        <dl v-if="cellBooking" class="divide-y rounded-md border text-sm">
          <div class="flex"><dt class="bg-muted/40 w-24 border-r px-3 py-2">客人</dt><dd class="flex-1 px-3 py-2 font-medium">{{ cellBooking.customer.name }}</dd></div>
          <div class="flex"><dt class="bg-muted/40 w-24 border-r px-3 py-2">電話</dt><dd class="flex-1 px-3 py-2 tabular-nums">{{ cellBooking.customer.phone }}</dd></div>
          <div v-if="cellBooking.note" class="flex"><dt class="bg-muted/40 w-24 border-r px-3 py-2">想聊什麼</dt><dd class="flex-1 px-3 py-2">{{ cellBooking.note }}</dd></div>
          <div class="flex"><dt class="bg-muted/40 w-24 border-r px-3 py-2">送出時間</dt><dd class="flex-1 px-3 py-2 tabular-nums">{{ cellBooking.created_at }}</dd></div>
        </dl>

        <div v-if="cellBooking" class="flex flex-wrap gap-2">
          <Button
            v-for="a in rowActions(cellBooking)"
            :key="a.key"
            :variant="a.key === 'cancel' ? 'outline' : 'default'"
            size="sm"
            :class="a.key === 'cancel' ? 'text-destructive' : ''"
            @click="onAction(cellBooking, a.key)"
          >
            <component :is="a.icon" class="size-4" /> {{ a.label.split('（')[0] }}
          </Button>
        </div>

        <DialogFooter>
          <Button variant="outline" @click="cellBooking = null">關閉</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- 取消確認 -->
    <Dialog :open="!!cancelling" @update:open="(v) => { if (!v) cancelling = null }">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>取消 {{ cancelling?.customer.name }} 的預約？</DialogTitle>
          <DialogDescription>
            {{ cancelling?.date }} {{ cancelling?.time }} · {{ cancelling?.resource }}。這一格會放回去給別人約，之後要恢復可能已經被約走。
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" @click="cancelling = null">先不要</Button>
          <Button variant="destructive" @click="confirmCancel">確定取消</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- 班表 / 公休 -->
    <Dialog v-model:open="scheduleOpen">
      <DialogContent class="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>班表與公休</DialogTitle>
          <DialogDescription>週班表是「平常」，公休是「那天我不在」。已經約進來的單不會自動取消。</DialogDescription>
        </DialogHeader>

        <p v-if="scheduleError" class="text-destructive text-sm">{{ scheduleError }}</p>

        <div class="max-h-[60vh] space-y-5 overflow-y-auto pr-1">
          <!-- 週班表 -->
          <div v-for="group in rulesByResource" :key="group.resource" class="rounded-lg border">
            <div class="border-b bg-muted/40 px-4 py-2 text-sm font-medium">{{ group.resource }}</div>
            <div class="divide-y">
              <div v-for="d in group.days" :key="d.day" class="flex items-center gap-3 px-4 py-2 text-sm">
                <span class="w-12 shrink-0 text-muted-foreground">{{ d.day }}</span>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    v-for="r in d.rules"
                    :key="r.id"
                    type="button"
                    :class="[
                      'cursor-pointer rounded-full border px-3 py-1 text-xs tabular-nums transition-colors',
                      r.is_open ? 'border-input hover:bg-accent' : 'border-dashed border-input text-muted-foreground line-through',
                    ]"
                    :title="r.is_open ? '點一下關掉這段（以後這個時段都不開）' : '點一下重新開放這段'"
                    @click="onToggleRule(r)"
                  >{{ r.start_time }}–{{ r.end_time }}</button>
                </div>
              </div>
            </div>
          </div>

          <!-- 公休日 -->
          <div class="rounded-lg border">
            <div class="border-b bg-muted/40 px-4 py-2 text-sm font-medium">公休日（某一天不收）</div>
            <div class="space-y-3 p-4">
              <div class="flex flex-wrap items-center gap-2">
                <div class="flex w-36"><DatePicker v-model="newClosedDate" placeholder="哪一天" /></div>
                <select
                  v-model="newClosedResource"
                  class="border-input bg-background h-9 cursor-pointer rounded-md border px-3 text-sm"
                >
                  <option value="">全店都休</option>
                  <option v-for="r in resources" :key="r" :value="r">只有 {{ r }} 休</option>
                </select>
                <Input v-model="newClosedReason" placeholder="原因（選填）" class="w-40" />
                <Button size="sm" @click="addClosedDate"><Plus class="size-4" /> 加公休</Button>
              </div>

              <div v-if="closedDates.length" class="divide-y rounded-md border">
                <div v-for="c in closedDates" :key="c.id" class="flex items-center gap-3 px-3 py-2 text-sm">
                  <span class="tabular-nums">{{ c.date }}</span>
                  <span class="text-muted-foreground">{{ c.resource || '全店' }}</span>
                  <span class="text-muted-foreground min-w-0 flex-1 truncate">{{ c.reason }}</span>
                  <Button variant="ghost" size="icon-sm" class="text-destructive hover:text-destructive" title="取消這天的公休" @click="removeClosedDate(c)">
                    <Trash2 class="size-4" />
                  </Button>
                </div>
              </div>
              <p v-else class="text-muted-foreground text-sm">目前沒有公休日。</p>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" @click="scheduleOpen = false">關閉</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>

<style scoped>
/* 公休／關班的格子：斜線底（一眼跟「空著」分開，不用靠顏色深淺猜）。 */
.cell-closed {
  background-image: repeating-linear-gradient(
    135deg,
    color-mix(in oklab, var(--muted) 70%, transparent) 0 4px,
    transparent 4px 8px
  );
}
</style>
