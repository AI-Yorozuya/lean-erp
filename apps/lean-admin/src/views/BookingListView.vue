<script setup>
// 預約表，兩種看法（右上切換）：
//   ① 行事曆（預設）＝**Y 軸時間 × X 軸日期，一次一週**（Google 行事曆那種）。
//      一格的四種狀態（有人約／還空幾位／公休關班／不排班）由後端算，前端只上色；
//      沒班的日子（週末、公休）照樣畫出來——行事曆不該因為沒人約就整片消失。
//      點客人那顆就處理那張單。
//   ② 清單＝要找某個客人、翻歷史時用（狀態頁籤／顧問／日期範圍／搜尋／分頁，全部送後端）。
// 每筆的動作由後端 available_actions 決定——狀態機的真相在後端，前端只畫按鈕。
// 「班表」鈕：看每位顧問的週班表（可整段開關）＋加單日公休。
import { computed, onMounted, ref } from 'vue'
import {
  Search, Check, UserCheck, UserX, Ban, RotateCcw, CalendarCog, Trash2, Plus,
  ChevronLeft, ChevronRight, CalendarDays, List, CalendarCheck2, Undo2, Eye,
} from '@lucide/vue'
import {
  listBookings,
  getWeekGrid,
  setDayAvailability,
  clearDayAvailability,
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
import MonthPicker from '@/components/MonthPicker.vue'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { TableCell } from '@/components/ui/table'
import { toast } from '@/lib/toast'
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

// 下拉一律用設計系統的 Select（shadcn-vue／reka-ui）——原生 <select> 的箭頭位置、
// 選單樣式、字體都不受控（卡點 15/17）。'ALL' 是「全部顧問」的哨兵值：
// reka-ui 的 Select 不接受空字串當 value。
const ALL = 'ALL'

const bookings = ref([])
const loading = ref(false)

// ── 客人視角（研究回填）──
// 我們的行事曆看的是**排班規則**，客人看到的是**算完的空格**——中間隔著 availability 的計算。
// Fresha 店家的真實災情：排班設錯，店很空卻長得像客滿，兩邊都不會發現，直到客人抱怨。
// 所以後台要能直接看「客人現在打開預約頁會看到什麼」（同一支 /booking/slots）。
const customerView = ref(false)
const custSlots = ref([])
const custLoading = ref(false)
const custDays = computed(() => {
  const by = new Map()
  for (const s of custSlots.value) {
    if (!by.has(s.date)) by.set(s.date, { date: s.date, weekday: s.weekday, times: [] })
    if (!s.taken) by.get(s.date).times.push(s.time)
  }
  return [...by.values()]
    .map((d) => ({ ...d, times: [...new Set(d.times)].sort() }))
    .sort((a, b) => a.date.localeCompare(b.date))
})
async function loadCustomerView() {
  custLoading.value = true
  try {
    custSlots.value = (await getSlots()).slots
  } catch (e) {
    toast('客人視角載入失敗')
    console.error(e)
  } finally {
    custLoading.value = false
  }
}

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
  load()   // 顧問篩選只影響清單（行事曆一律顯示全部顧問的道）
}
function onDateChange() { page.value = 1; load() }
function clearFilters() {
  resourceFilter.value = ''; dateFrom.value = ''; dateTo.value = ''
  searchInput.value = ''; keyword.value = ''; page.value = 1; load()
}
const hasFilter = computed(() => !!(resourceFilter.value || dateFrom.value || dateTo.value || keyword.value))

async function load() {
  loading.value = true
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
    toast('預約清單載入失敗，請稍後再試')
    console.error(e)
  } finally {
    loading.value = false
  }
}

// ══ 行事曆（Y 軸時間 × X 軸日期，一次一週）══
// 日常排班用這個；要找某個客人、翻歷史才切「清單」。
// 沒班的日子（週末、整天公休）**照樣顯示成格子**——行事曆不該因為沒人約就整片消失。
const viewMode = ref('calendar')      // calendar | list
const anchorDate = ref(isoToday())    // 落在哪一天，就顯示那一週
const week = ref({ start: '', end: '', days: [], times: [], rows: [] })
const weekLoading = ref(false)
const cellBooking = ref(null)         // 點開的那張單

function isoToday() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
// 左右箭頭＝換月（跟旁邊的選月 picker 同一個單位）。落到那個月的第一週。
function shiftMonth(n) {
  const [y, m] = anchorMonth.value.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  pickMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
}
function shiftWeek(n) {
  const [y, m, d] = anchorDate.value.split('-').map(Number)
  const dt = new Date(y, m - 1, d + n * 7)
  anchorDate.value = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
  loadWeek()
}
// 選月 picker 顯示的月份（＝目前這一週落在哪個月，用週一那天算）。
const anchorMonth = computed(() => (week.value.start || anchorDate.value).slice(0, 7))
// 選了某個月 → 跳到那個月的第一週（是本月就跳回今天那一週）。
function pickMonth(ym) {
  if (!ym) return
  anchorDate.value = ym === isoToday().slice(0, 7) ? isoToday() : `${ym}-01`
  loadWeek()
}

// 這個月有哪幾週（週一起算）——月內換週用這排膠囊，不然選了月只能看第一週。
const weeksOfMonth = computed(() => {
  const [y, m] = anchorMonth.value.split('-').map(Number)
  const first = new Date(y, m - 1, 1)
  const cursor = new Date(y, m - 1, 1 - ((first.getDay() + 6) % 7))   // 該月第一天所在週的週一
  const out = []
  while (true) {
    const mon = new Date(cursor)
    const sun = new Date(cursor); sun.setDate(sun.getDate() + 6)
    if (mon.getFullYear() > y || (mon.getFullYear() === y && mon.getMonth() > m - 1)) break
    const iso = `${mon.getFullYear()}-${String(mon.getMonth() + 1).padStart(2, '0')}-${String(mon.getDate()).padStart(2, '0')}`
    out.push({
      start: iso,
      label: `${mon.getMonth() + 1}/${mon.getDate()}–${sun.getMonth() + 1}/${sun.getDate()}`,
    })
    cursor.setDate(cursor.getDate() + 7)
  }
  return out
})
function pickWeek(startIso) {
  anchorDate.value = startIso
  loadWeek()
}

// 今天在不在畫面上這一週（決定要不要顯示「回到本週」）。
const isThisWeek = computed(() => {
  const t = isoToday()
  return week.value.start && t >= week.value.start && t <= week.value.end
})
const isToday = (d) => d === isoToday()

async function loadWeek() {
  weekLoading.value = true
  try {
    // 行事曆不吃顧問篩選：每一格都要有全部顧問的道（顧問篩選只在清單那邊用）。
    week.value = await getWeekGrid({ date: anchorDate.value })
  } catch (e) {
    toast('行事曆載入失敗，請稍後再試')
    console.error(e)
  } finally {
    weekLoading.value = false
  }
}

// 一條顧問道的樣子（有人約的那條用 chipClass）：
//   空著＝乾淨可約、公休/關班＝斜線、不排班＝淡到幾乎看不見（存在但不是選項）。
const LANE_CLASS = {
  open: 'bg-card border-border text-muted-foreground/70',
  closed: 'cell-closed border-border text-muted-foreground/60',
  off: 'bg-muted/20 border-transparent text-muted-foreground/35',
}
// 已到店/爽約是「已經過去的事」——字灰一階，不跟今天要處理的單搶注意力。
const chipClass = (b) =>
  b.status === 'ARRIVED' || b.status === 'NO_SHOW'
    ? 'bg-muted border-border text-muted-foreground'
    : b.status === 'PENDING'
      ? 'bg-primary border-primary text-primary-foreground'   // 待確認＝最搶眼（你還沒處理）
      : 'bg-primary/15 border-primary/40 text-foreground'     // 已預約＝確定了，安靜一點

function switchView(mode) {
  viewMode.value = mode
  if (mode === 'calendar') loadWeek()
  else load()
}

onMounted(async () => {
  await Promise.all([load(), loadWeek()])
  try {
    resources.value = (await getSlots()).resources
  } catch (e) {
    console.error(e)
  }
})

// ══ 調班（當天覆寫）══════════════════════════════════
// 常態班表是「平常」，這裡調的是「這一天」——一天一筆、可加可減（Cal.com/Calendly 的形狀）。
// 已成立的預約神聖：關掉有人約的時段時後端會擋，把原句顯示出來。
const shiftDay = ref(null)          // 正在調哪一天（'2026-07-29'）
const shiftError = ref('')
const shiftSaving = ref(false)
const customRange = ref({})         // { 顧問名: {start, end} } 自訂時段的輸入

// 那位顧問「常態」在這個星期幾的時段（從週班表算，不寫死 10:00/14:00）
function templateSegments(resource, dateStr) {
  const wd = (new Date(`${dateStr}T00:00:00`).getDay() + 6) % 7   // 0=週一
  return rules.value
    .filter((r) => r.resource === resource && r.weekday === wd && r.is_open)
    .map((r) => ({ start: r.start_time, end: r.end_time }))
    .sort((a, b) => a.start.localeCompare(b.start))
}

// 那天那位顧問目前是什麼狀況（從行事曆的 days[].adjusted 讀）
function adjustmentOf(resource, dateStr) {
  const day = week.value.days.find((d) => d.date === dateStr)
  return day?.adjusted?.find((a) => a.resource === resource) || null
}
const shiftDayObj = computed(() => week.value.days.find((d) => d.date === shiftDay.value) || null)

async function openShiftDialog(dateStr) {
  shiftDay.value = dateStr
  shiftError.value = ''
  customRange.value = {}
  if (!rules.value.length) {
    try { rules.value = await listRules() } catch (e) { console.error(e) }
  }
}

async function applyShift(resource, { isOff = false, segments = [], note = '' } = {}) {
  shiftError.value = ''
  shiftSaving.value = true
  try {
    await setDayAvailability({ resource, date: shiftDay.value, isOff, segments, note })
    await Promise.all([loadWeek(), load()])
  } catch (e) {
    shiftError.value = e?.response?.data?.detail || '調班失敗,請稍後再試'
    console.error(e)
  } finally {
    shiftSaving.value = false
  }
}

async function resetShift(resource) {
  shiftError.value = ''
  shiftSaving.value = true
  try {
    await clearDayAvailability({ resource, date: shiftDay.value })
    await Promise.all([loadWeek(), load()])
  } catch (e) {
    shiftError.value = e?.response?.data?.detail || '回復失敗,請稍後再試'
    console.error(e)
  } finally {
    shiftSaving.value = false
  }
}

// 自訂加開的時間用**選的**不用打的（半點刻度）——打字打錯只有紅字，選單根本不會錯。
const TIME_OPTS = []
for (let h = 7; h <= 21; h++) for (const m of ['00', '30']) TIME_OPTS.push(`${String(h).padStart(2, '0')}:${m}`)
TIME_OPTS.push('22:00')
const endOptions = (start) => (start ? TIME_OPTS.filter((t) => t > start) : TIME_OPTS)

function applyCustom(resource) {
  const r = customRange.value[resource] || {}
  if (!r.start || !r.end) { shiftError.value = '開始與結束時間都要選'; return }
  if (r.start >= r.end) { shiftError.value = '結束時間要晚於開始時間'; return }
  applyShift(resource, { segments: [{ start: r.start, end: r.end }], note: r.note || '' })
}

// ── 狀態轉移 ──
// 取消要先確認（格子會放回去給別人約）；其餘直接送。錯誤用 toast——
// 塞頁面頂端的話，人正盯著格子/清單操作，根本看不到。
const cancelling = ref(null)

async function runAction(b, action) {
  try {
    const updated = await transitionBooking(b.id, action)
    const i = bookings.value.findIndex((x) => x.id === updated.id)
    if (i > -1) bookings.value[i] = updated
    if (cellBooking.value?.id === updated.id) cellBooking.value = updated
    load()      // 重撈狀態計數
    loadWeek()  // 行事曆跟著變（取消會把格子放回可約）
  } catch (e) {
    // 後端擋下來的原因（撞班、非法轉移）直接顯示原句。
    toast(e?.response?.data?.detail || '操作失敗，請稍後再試')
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
const newClosedDateEnd = ref('')   // 選了＝一段期間都休（長假一次設完，不用一天點五次）
const newClosedResource = ref('')
const newClosedReason = ref('')
const scheduleError = ref('')
const togglingRule = ref(null)     // 待確認「關掉整段班表」的那條（關會讓客人約不到——跟取消預約一樣要確認）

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

function onToggleRule(rule) {
  // 關（開→關）要先確認：以後每週這段都約不到；重新打開不用問。
  if (rule.is_open) { togglingRule.value = rule; return }
  runToggleRule(rule)
}

async function runToggleRule(rule) {
  try {
    const updated = await toggleRule(rule.id)
    const i = rules.value.findIndex((x) => x.id === updated.id)
    if (i > -1) rules.value[i] = updated
    loadWeek()
  } catch (e) {
    scheduleError.value = '開關失敗'
    console.error(e)
  }
}

function confirmToggleRule() {
  const r = togglingRule.value
  togglingRule.value = null
  runToggleRule(r)
}

async function addClosedDate() {
  if (!newClosedDate.value) { scheduleError.value = '先選一個日期'; return }
  const start = newClosedDate.value
  const end = newClosedDateEnd.value || start
  if (end < start) { scheduleError.value = '結束日不能早於開始日'; return }
  // 展開成一天一筆（後端本來就一天一筆；31 天上限防手滑選到明年）。
  const days = []
  const cursor = new Date(`${start}T00:00:00`)
  while (days.length < 31) {
    const iso = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`
    days.push(iso)
    if (iso >= end) break
    cursor.setDate(cursor.getDate() + 1)
  }
  if (days[days.length - 1] < end) { scheduleError.value = '一次最多設 31 天'; return }
  scheduleError.value = ''
  try {
    for (const date of days) {
      await createClosedDate({ date, resource: newClosedResource.value, reason: newClosedReason.value })
    }
    closedDates.value = await listClosedDates()
    newClosedDate.value = ''
    newClosedDateEnd.value = ''
    newClosedReason.value = ''
    load()
    loadWeek()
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
    loadWeek()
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
      <!-- 狀態篩選 tab（底線式；右側掛檢視切換）。窄螢幕讓右側那組換行，別把按鈕擠出畫面 -->
      <div class="flex shrink-0 flex-wrap items-center gap-y-1 border-b py-1 pr-3">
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
            <!-- 計數全給（要嘛全給要嘛都不給——只給兩個會被當成別的狀態沒單）-->
            <span
              :class="[
                'inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-0.5 text-xs tabular-nums',
                activeStatus === tab.key ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
              ]"
            >{{ fmtCount(statusCount(tab.key)) }}</span>
          </button>
        </template>
        <!-- 行事曆：選月 picker（粗調）＋ 左右箭頭翻週（細調）。顧問不做篩選——每格都有全部顧問的道。 -->
        <div v-else class="flex flex-wrap items-center gap-2 px-4 py-2.5">
          <div class="border-input flex items-center overflow-hidden rounded-md border">
            <button type="button" class="text-muted-foreground hover:bg-accent cursor-pointer px-2 py-1.5" title="上個月" @click="shiftMonth(-1)">
              <ChevronLeft class="size-4" />
            </button>
            <MonthPicker :model-value="anchorMonth" @update:model-value="pickMonth" />
            <button type="button" class="text-muted-foreground hover:bg-accent cursor-pointer px-2 py-1.5" title="下個月" @click="shiftMonth(1)">
              <ChevronRight class="size-4" />
            </button>
          </div>

          <!-- 月內換週：下拉選單（箭頭是換月，所以週要能單獨挑）-->
          <Select :model-value="week.start" @update:model-value="pickWeek">
            <SelectTrigger class="pr-4 tabular-nums" title="這個月的哪一週">
              <SelectValue placeholder="選一週" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="w in weeksOfMonth" :key="w.start" :value="w.start" class="tabular-nums">
                {{ w.label }}
              </SelectItem>
            </SelectContent>
          </Select>

          <Button v-if="!isThisWeek" variant="ghost" size="sm" class="text-muted-foreground" @click="anchorDate = isoToday(); loadWeek()">回到本週</Button>
        </div>

        <!-- 右上：客人視角 ＋ 班表 ＋ 檢視切換（行事曆＝排班用；清單＝找人、翻歷史用）-->
        <Button variant="outline" size="sm" class="ml-auto shrink-0" @click="customerView = true; loadCustomerView()">
          <Eye class="size-4" /> 客人視角
        </Button>
        <Button variant="outline" size="sm" class="ml-2 shrink-0" @click="openSchedule">
          <CalendarCog class="size-4" /> 班表
        </Button>
        <div class="border-input ml-2 flex shrink-0 overflow-hidden rounded-md border">
          <button
            type="button"
            :class="['flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-sm transition-colors',
                     viewMode === 'calendar' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent']"
            @click="switchView('calendar')"
          ><CalendarDays class="size-4" /> 行事曆</button>
          <button
            type="button"
            :class="['flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-sm transition-colors',
                     viewMode === 'list' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent']"
            @click="switchView('list')"
          ><List class="size-4" /> 清單</button>
        </div>
      </div>

      <div class="flex min-h-0 flex-1 flex-col p-5">
        <!-- 工具列（只有清單需要：顧問 / 日期範圍 / 搜尋）——控制項同一高度、同一節奏 -->
        <div v-if="viewMode === 'list'" class="mb-4 flex shrink-0 flex-wrap items-center gap-2">
          <Select :model-value="resourceFilter || ALL" @update:model-value="(v) => selectResource(v === ALL ? '' : v)">
            <SelectTrigger class="pr-4"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem :value="ALL">全部顧問</SelectItem>
              <SelectItem v-for="r in resources" :key="r" :value="r">{{ r }}</SelectItem>
            </SelectContent>
          </Select>
          <div class="flex w-36"><DatePicker v-model="dateFrom" placeholder="從哪天" @update:model-value="onDateChange" /></div>
          <span class="text-muted-foreground text-sm">–</span>
          <div class="flex w-36"><DatePicker v-model="dateTo" placeholder="到哪天" @update:model-value="onDateChange" /></div>
          <div class="flex w-56">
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

        <!-- ══ 行事曆：Y 軸時間 × X 軸日期（一次一週）══ -->
        <div v-if="viewMode === 'calendar'" class="scroll-thin relative min-h-0 flex-1 overflow-auto rounded-lg border">
          <!-- 換週載入：舊格子留著蒙一層＋一顆小提示（不整塊瞬間替換）-->
          <div v-if="weekLoading" class="bg-background/50 absolute inset-0 z-40 flex items-start justify-center pt-16">
            <span class="text-muted-foreground rounded-full border bg-card px-3 py-1 text-xs shadow-sm">載入中…</span>
          </div>
          <table class="w-full border-separate border-spacing-0">
            <!-- sticky 的表頭與時間欄一律**實色底**（半透明會透出下面滑過的格子）-->
            <thead>
              <tr>
                <th class="bg-muted sticky left-0 top-0 z-30 w-20 border-b border-r p-2 text-xs font-medium"></th>
                <th
                  v-for="d in week.days"
                  :key="d.date"
                  class="bg-muted sticky top-0 z-20 min-w-36 border-b border-r p-2.5 text-center text-xs font-medium last:border-r-0"
                >
                  <!-- 週幾與日期同一行（原本兩行，把表頭撐高了） -->
                  <div class="flex items-center justify-center gap-1.5 whitespace-nowrap">
                    <span :class="isToday(d.date) ? 'text-primary font-semibold' : ''">{{ d.weekday }}</span>
                    <span :class="['tabular-nums', isToday(d.date) ? 'text-primary' : 'text-muted-foreground']">{{ d.label }}</span>
                  </div>
                  <div v-if="d.closed_note" class="text-destructive mt-0.5 truncate font-normal">{{ d.closed_note }}</div>
                  <!-- 調班入口：這一天誰上不上班（常態班表在「班表」那顆） -->
                  <button
                    type="button"
                    :class="['mt-1 inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-normal transition-colors',
                             d.adjusted.length ? 'bg-primary/15 text-foreground' : 'text-muted-foreground hover:bg-accent']"
                    :title="d.adjusted.length ? '這天有人不是照常態班——點開看/改' : '調這一天的班'"
                    @click="openShiftDialog(d.date)"
                  >
                    <!-- 沒調整＝只出 icon（文字會把窄欄擠爆）；有調整才亮「已調整」 -->
                    <CalendarCheck2 class="size-3" />
                    <template v-if="d.adjusted.length">已調整</template>
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in week.rows" :key="row.time">
                <!-- z-10：要低於表頭列的 z-20——同 z 時 tbody 較晚畫、往上捲會蓋掉表頭 -->
                <th class="bg-card sticky left-0 z-10 w-20 border-b border-r p-1.5 text-right align-top text-xs font-normal tabular-nums">
                  {{ row.time }}
                </th>
                <td
                  v-for="cell in row.cells"
                  :key="cell.date"
                  :class="['border-b border-r p-1.5 align-top last:border-r-0', isToday(cell.date) ? 'bg-primary/5' : '']"
                >
                  <!-- 一格 = **每位顧問一條道**；選了單一顧問就只有一條。
                       空著的道也照樣畫出來——「哪一位有空」要一眼看得出來，不是只看到「空 2」。 -->
                  <div class="flex flex-col gap-1">
                    <template v-for="lane in cell.lanes" :key="lane.resource">
                      <button
                        v-if="lane.state === 'booked'"
                        type="button"
                        :class="['flex h-8 w-full cursor-pointer items-center gap-1 truncate rounded border px-2 text-left text-xs', chipClass(lane.booking)]"
                        :title="`${row.time} ${lane.resource} · ${lane.booking.customer.name}（${lane.booking.status_display}）· 點一下處理`"
                        @click="cellBooking = lane.booking"
                      >
                        <span class="truncate font-medium">{{ lane.booking.customer.name }}</span>
                        <span class="shrink-0 text-[10px] opacity-70">{{ lane.resource.slice(0, 1) }}</span>
                      </button>
                      <div
                        v-else
                        :class="['flex h-8 items-center rounded border px-2 text-[11px]', LANE_CLASS[lane.state]]"
                        :title="lane.state === 'open' ? `${lane.resource} 這格空著，客人可以約`
                          : lane.state === 'closed' ? `${lane.resource} 公休／這段班表關掉了`
                          : `${lane.resource} 這個時間不排班`"
                      >
                        <!-- 只印姓氏縮寫——全名一週要印上百次＝視覺噪音；lane 順序固定＋tooltip 有全名 -->
                        <span>{{ lane.resource.slice(0, 1) }}</span>
                        <span v-if="lane.state === 'closed'" class="ml-auto shrink-0">休</span>
                      </div>
                    </template>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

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

    <!-- 調班：這一天誰上不上班（當天覆寫）-->
    <Dialog :open="!!shiftDay" @update:open="(v) => { if (!v) shiftDay = null }">
      <DialogContent class="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>調班 · {{ shiftDayObj?.label }}（{{ shiftDayObj?.weekday }}）</DialogTitle>
          <DialogDescription>
            只影響這一天，常態班表不動。已經有人約的時段關不掉——要先跟客人改期或取消。
          </DialogDescription>
        </DialogHeader>

        <p v-if="shiftError" class="text-destructive text-sm">{{ shiftError }}</p>

        <div class="space-y-3">
          <div v-for="r in resources" :key="r" class="rounded-lg border">
            <div class="flex items-center gap-2 border-b bg-muted/40 px-3 py-2">
              <span class="text-sm font-medium">{{ r }}</span>
              <span class="text-muted-foreground text-xs">
                <template v-if="adjustmentOf(r, shiftDay)">
                  {{ adjustmentOf(r, shiftDay).is_off ? '整天不上班' : '已調整' }}
                  <template v-if="adjustmentOf(r, shiftDay).note">· {{ adjustmentOf(r, shiftDay).note }}</template>
                </template>
                <template v-else>照常態班表</template>
              </span>
              <Button
                v-if="adjustmentOf(r, shiftDay)"
                variant="ghost"
                size="sm"
                class="text-muted-foreground ml-auto"
                :disabled="shiftSaving"
                @click="resetShift(r)"
              ><Undo2 class="size-4" /> 回到常態</Button>
            </div>

            <!-- 上下兩列同一個節奏：左邊固定寬的標題，右邊控制項 -->
            <div class="flex items-start gap-2 px-3 py-2">
              <span class="text-muted-foreground w-16 shrink-0 pt-1.5 text-xs">快速調整</span>
              <div class="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" :disabled="shiftSaving" @click="applyShift(r, { isOff: true })">
                  整天不上班
                </Button>
                <!-- 常態的每一段：只上這段（時間從週班表來，不寫死） -->
                <Button
                  v-for="seg in templateSegments(r, shiftDay)"
                  :key="seg.start"
                  variant="outline"
                  size="sm"
                  class="tabular-nums"
                  :disabled="shiftSaving"
                  @click="applyShift(r, { segments: [seg] })"
                >只上 {{ seg.start }}–{{ seg.end }}</Button>
                <span v-if="!templateSegments(r, shiftDay).length" class="text-muted-foreground pt-1.5 text-xs">
                  這天常態沒班——下面可以臨時加開
                </span>
              </div>
            </div>

            <div class="flex items-center gap-2 border-t px-3 py-2">
              <span class="text-muted-foreground w-16 shrink-0 text-xs">自訂加開</span>
              <!-- 時間用選的不用打的（半點刻度）——打字打錯只有紅字提醒，選單不會錯 -->
              <Select
                :model-value="customRange[r]?.start || ''"
                @update:model-value="(v) => (customRange[r] = { ...(customRange[r] || {}), start: v })"
              >
                <SelectTrigger class="shrink-0 pr-3 tabular-nums"><SelectValue placeholder="開始" /></SelectTrigger>
                <SelectContent class="max-h-64">
                  <SelectItem v-for="t in TIME_OPTS.slice(0, -1)" :key="t" :value="t" class="tabular-nums">{{ t }}</SelectItem>
                </SelectContent>
              </Select>
              <span class="text-muted-foreground shrink-0 text-xs">–</span>
              <Select
                :model-value="customRange[r]?.end || ''"
                @update:model-value="(v) => (customRange[r] = { ...(customRange[r] || {}), end: v })"
              >
                <SelectTrigger class="shrink-0 pr-3 tabular-nums"><SelectValue placeholder="結束" /></SelectTrigger>
                <SelectContent class="max-h-64">
                  <SelectItem v-for="t in endOptions(customRange[r]?.start)" :key="t" :value="t" class="tabular-nums">{{ t }}</SelectItem>
                </SelectContent>
              </Select>
              <Input
                :model-value="customRange[r]?.note || ''"
                placeholder="原因（選填）"
                class="min-w-0 flex-1"
                @update:model-value="(v) => (customRange[r] = { ...(customRange[r] || {}), note: v })"
              />
              <Button size="sm" class="shrink-0" :disabled="shiftSaving" @click="applyCustom(r)">套用</Button>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" @click="shiftDay = null">關閉</Button>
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
            <div class="border-b bg-muted/40 px-4 py-2 text-sm font-medium">公休日（一天，或一段期間——長假一次設完）</div>
            <div class="space-y-3 p-4">
              <!-- 一排釘死不換行：固定件 shrink-0、原因欄吃剩餘寬（flex-wrap＝沒做版面決策）-->
              <div class="flex items-center gap-2">
                <div class="flex w-32 shrink-0"><DatePicker v-model="newClosedDate" placeholder="哪一天" /></div>
                <span class="text-muted-foreground shrink-0 text-xs">–</span>
                <div class="flex w-32 shrink-0" title="選了就是一段期間都休；不選＝只休一天"><DatePicker v-model="newClosedDateEnd" placeholder="到哪天" /></div>
                <Select
                  :model-value="newClosedResource || ALL"
                  @update:model-value="(v) => (newClosedResource = v === ALL ? '' : v)"
                >
                  <SelectTrigger class="shrink-0 pr-4"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem :value="ALL">全店都休</SelectItem>
                    <SelectItem v-for="r in resources" :key="r" :value="r">只有 {{ r }} 休</SelectItem>
                  </SelectContent>
                </Select>
                <Input v-model="newClosedReason" placeholder="原因" class="min-w-0 flex-1" />
                <Button size="sm" class="shrink-0" @click="addClosedDate"><Plus class="size-4" /> 加公休</Button>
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

    <!-- 客人視角：客人現在打開預約頁，實際看得到哪些格子（讀同一支 /booking/slots）-->
    <Dialog :open="customerView" @update:open="(v) => { if (!v) customerView = false }">
      <DialogContent class="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>客人現在看到的空格</DialogTitle>
          <DialogDescription>
            這是預約頁此刻真的能約到的時段（班表 − 公休 − 已約 − 過去）。
            <b>覺得太少就是班表沒開夠</b>——排班設錯客人不會告訴你，只會約不到就走了。
          </DialogDescription>
        </DialogHeader>

        <p v-if="custLoading" class="text-muted-foreground text-sm">載入中…</p>
        <div v-else class="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
          <div v-for="d in custDays" :key="d.date" class="flex gap-3 rounded-md border px-3 py-2 text-sm">
            <span class="w-28 shrink-0 tabular-nums">{{ d.date }} <span class="text-muted-foreground">{{ d.weekday }}</span></span>
            <span v-if="!d.times.length" class="text-destructive">已約滿</span>
            <span v-else class="text-muted-foreground min-w-0 flex-1 tabular-nums">
              {{ d.times.join('、') }}
              <span class="text-foreground ml-1 font-medium">（{{ d.times.length }} 格）</span>
            </span>
          </div>
          <p v-if="!custDays.length" class="text-destructive text-sm">
            客人現在<b>一格都約不到</b>。檢查班表有沒有開、公休是不是設到整段。
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" @click="customerView = false">關閉</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <!-- 關掉整段班表的確認：影響的是「以後每一週」的這段，跟取消預約一樣先問一句。
         放在班表 dialog 之後——portal 依模板順序疊，放前面會被班表 dialog 蓋住。 -->
    <Dialog :open="!!togglingRule" @update:open="(v) => { if (!v) togglingRule = null }">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            關掉 {{ togglingRule?.resource || '全店' }} {{ togglingRule?.weekday_display }}
            {{ togglingRule?.start_time }}–{{ togglingRule?.end_time }}？
          </DialogTitle>
          <DialogDescription>
            以後每個{{ togglingRule?.weekday_display }}這段都不開放，客人會約不到（已約進來的單不受影響）。隨時可以再打開。
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" @click="togglingRule = null">先不要</Button>
          <Button variant="destructive" @click="confirmToggleRule">確定關掉</Button>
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
