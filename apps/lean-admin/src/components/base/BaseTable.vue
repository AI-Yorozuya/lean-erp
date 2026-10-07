<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch, nextTick } from 'vue'
import { ChevronUp, ChevronDown, ChevronsUpDown } from '@lucide/vue'

/**
 * BaseTable — 照 top-admin 的 BaseTable 搬過來（top-erp/apps/top-admin/src/components/base/BaseTable.vue），
 * 顏色換成 UNCAPPABLE token。表頭與表身分兩張表共用 colgroup，捲軸只在表身。
 *
 * Props:
 * - columns: Array (必填)
 * - data: Array
 * - height / maxHeight: string
 * - size: 'sm' | 'default'
 * - stripe / border / loading: boolean
 * - emptyText / loadingText: string
 * - rowClick: boolean（啟用 row-click event）
 * - rowClassName: string | ({ row, rowIndex }) => string
 *
 * Column:
 * - key (必填) / label (必填)
 * - width / minWidth
 * - align / headerAlign
 * - fixed: 'left' | 'right'  （單表 + CSS sticky，動畫期間不會跑位）
 * - className
 * - sortable: boolean  （點 header 排序;client-side,循環 asc → desc → 無）
 * - sortBy: string | (row) => value  （排序取值;slot 欄位無真實 field 時必填,預設用 col.key）
 *
 * Slots:
 * - #{columnKey}: { row, value, index }
 * - #header-{columnKey}: { column }
 * - #empty / #loading
 */

const props = defineProps({
  columns: { type: Array, required: true },
  data: { type: Array, default: () => [] },
  height: String,
  maxHeight: String,
  // autoHeight:自動量「table 以外的內容」高度,填滿到所屬捲動容器(main)底,
  // 不必再每頁手寫 calc(100vh - Npx)。有 pagination/filter 也會自動扣掉,不溢出。
  autoHeight: { type: Boolean, default: false },
  size: {
    type: String,
    default: 'sm',   // 全 admin 統一 size='sm' (header 8/12px、body 12/12px) — 跟 ProjectView 右側場地 table 一致
    validator: (v) => ['sm', 'default'].includes(v)
  },
  stripe: { type: Boolean, default: false },
  border: { type: Boolean, default: true },
  loading: { type: Boolean, default: false },
  emptyText: { type: String, default: '沒有資料' },
  loadingText: { type: String, default: '載入中...' },
  rowClick: { type: Boolean, default: false },
  rowClassName: { type: [String, Function], default: '' }
})

const emit = defineEmits(['row-click'])

// ───── 排序(client-side)─────
const sortState = ref({ key: null, order: null })   // order: 'asc' | 'desc' | null
function toggleSort(col) {
  if (!col.sortable) return
  if (sortState.value.key !== col.key) {
    sortState.value = { key: col.key, order: 'asc' }
  } else if (sortState.value.order === 'asc') {
    sortState.value = { key: col.key, order: 'desc' }
  } else {
    sortState.value = { key: null, order: null }   // desc → 取消排序,回原始順序
  }
}
function sortValue(row, col) {
  if (typeof col.sortBy === 'function') return col.sortBy(row)
  return row[typeof col.sortBy === 'string' ? col.sortBy : col.key]
}
const displayData = computed(() => {
  const { key, order } = sortState.value
  if (!key || !order) return props.data
  const col = props.columns.find(c => c.key === key)
  if (!col) return props.data
  const dir = order === 'asc' ? 1 : -1
  return [...props.data].sort((a, b) => {
    const va = sortValue(a, col)
    const vb = sortValue(b, col)
    const aE = va === null || va === undefined || va === ''
    const bE = vb === null || vb === undefined || vb === ''
    if (aE && bE) return 0
    if (aE) return 1     // 空值一律排最後
    if (bE) return -1
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir
    return String(va).localeCompare(String(vb), 'zh-Hant', { numeric: true }) * dir
  })
})

const cellPadding = computed(() => props.size === 'sm' ? '12px 12px' : '16px 16px')
const headerPadding = computed(() => props.size === 'sm' ? '8px 12px' : '10px 16px')

// ───── autoHeight:JS 量測填滿剩餘空間 ─────
const rootRef = ref(null)
const autoHeightPx = ref(null)
const AUTOFIT_SAFETY = 2   // 留 2px 緩衝避免次像素誤差又冒出捲軸
const AUTOFIT_MIN = 160    // 太矮的視窗至少給這麼高

// 找最近 overflow-y auto/scroll 的祖先(= layout 的 <main>)當量測基準
function getScrollAncestor(el) {
  let p = el?.parentElement
  while (p && p !== document.body) {
    const o = getComputedStyle(p).overflowY
    if (o === 'auto' || o === 'scroll') return p
    p = p.parentElement
  }
  return document.scrollingElement || document.documentElement
}

// table 以下、到捲動容器底之間「真正會佔位」的高度。一路往上到 scroller,每層:
//  - 加 parent 的 padding-bottom / border-bottom
//  - 加 node 之後的 sibling(如 pagination)實高;但若 parent 是橫向容器(grid / flex-row),
//    旁邊 sibling 是「別欄」要跳過(左右並排各自填滿自己那欄,不互相牽連)。
// 全部量「高度 / padding」而非被 grid 撐大的卡片底,所以不受拉伸影響、也不受 table 自身高度影響。
function reserveBelow(el, scroller) {
  let reserve = 0
  let node = el
  while (node && node !== scroller) {
    const parent = node.parentElement
    if (!parent) break
    const ppcs = getComputedStyle(parent)
    const isHoriz = ppcs.display.includes('grid') || (ppcs.display.includes('flex') && /row/.test(ppcs.flexDirection))
    if (!isHoriz) {
      let sib = node.nextElementSibling
      while (sib) {
        const cs = getComputedStyle(sib)
        if (cs.position !== 'absolute' && cs.position !== 'fixed' && cs.display !== 'none') {
          reserve += sib.offsetHeight + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0)
        }
        sib = sib.nextElementSibling
      }
    }
    reserve += (parseFloat(ppcs.paddingBottom) || 0) + (parseFloat(ppcs.borderBottomWidth) || 0)
    node = parent
  }
  return reserve
}

// 核心:預算式一次算出 table 高度。
//   above = table 上緣到 scroller 內容頂的距離(含 main padding-top + title + toolbar)— 不隨 table 高度變
//   below = reserveBelow(pagination + 各層 padding,跨欄跳過旁欄)
//   table = clientHeight − above − below
// 用真實位置量 above、量高度算 below,都跟 table 自身高度無關 → 一次到位、不震盪、grid 拉伸也對。
function fitHeight() {
  if (!props.autoHeight) return
  const el = rootRef.value
  if (!el) return
  const scroller = getScrollAncestor(el)
  if (!scroller) return
  const elRect = el.getBoundingClientRect()
  const scRect = scroller.getBoundingClientRect()
  const above = (elRect.top - scRect.top) + scroller.scrollTop - scroller.clientTop
  const below = reserveBelow(el, scroller)
  const target = scroller.clientHeight - above - below - AUTOFIT_SAFETY
  const px = Math.max(Math.round(target), AUTOFIT_MIN) + 'px'
  if (px !== autoHeightPx.value) autoHeightPx.value = px
}

const containerStyle = computed(() => {
  const style = {}
  if (props.autoHeight && autoHeightPx.value) style.height = autoHeightPx.value
  else if (props.height) style.height = props.height
  if (props.maxHeight) style.maxHeight = props.maxHeight
  return style
})

// 偵測:橫向捲動(fixed column 陰影)+ 縱向捲動(thead 右側補捲軸寬度避免錯位)
const scrollRef = ref(null)
const hasOverflow = ref(false)
const verticalScrollbarWidth = ref(0)
let resizeObs = null

function checkOverflow() {
  const el = scrollRef.value
  if (!el) return
  hasOverflow.value = el.scrollWidth > el.clientWidth + 1
  // 縱向捲動實際佔據寬度(macOS overlay scrollbar 為 0,Win/Linux 通常 ~15-17px)
  verticalScrollbarWidth.value = el.offsetWidth - el.clientWidth
}

let mainResizeObs = null

onMounted(() => {
  nextTick(() => { fitHeight(); checkOverflow() })
  // 字體載入完(避免量到 fallback 字體高度)再校一次
  requestAnimationFrame(() => nextTick(fitHeight))
  if (typeof ResizeObserver !== 'undefined' && scrollRef.value) {
    resizeObs = new ResizeObserver(checkOverflow)
    resizeObs.observe(scrollRef.value)
  } else {
    window.addEventListener('resize', checkOverflow)
  }
  // autoHeight:視窗 resize + 捲動容器(main)尺寸變化都要重算填滿高度
  if (props.autoHeight) {
    window.addEventListener('resize', fitHeight)
    const scroller = getScrollAncestor(rootRef.value)
    if (typeof ResizeObserver !== 'undefined' && scroller) {
      // 注意:設 table 高度不會改 main 的 border-box(main 是 flex-1 定高),不會遞迴
      mainResizeObs = new ResizeObserver(fitHeight)
      mainResizeObs.observe(scroller)
    }
  }
})

onBeforeUnmount(() => {
  if (resizeObs) {
    resizeObs.disconnect()
  } else {
    window.removeEventListener('resize', checkOverflow)
  }
  if (mainResizeObs) mainResizeObs.disconnect()
  window.removeEventListener('resize', fitHeight)
})

watch(() => [props.columns, props.data], () => nextTick(() => { fitHeight(); checkOverflow() }), { deep: true })

// 表格最小寬度 = 所有欄位寬度加總；容器比這還窄才會出現橫向 scroll
const tableMinWidth = computed(() => {
  let total = 0
  for (const col of props.columns) {
    total += parseInt(col.width || col.minWidth || 150)
  }
  return `${total}px`
})

function getColStyle(col) {
  if (!col.width && !col.minWidth) {
    return { width: 'auto', minWidth: '100px' }
  }
  const width = col.width || col.minWidth
  return { width, minWidth: col.minWidth || width }
}

// fixed-left 欄位的 left offset = 它前面所有 fixed-left 欄位寬度加總
function getFixedLeftOffset(col) {
  let offset = 0
  for (const c of props.columns) {
    if (c.key === col.key) break
    if (c.fixed === 'left') offset += parseInt(c.width || c.minWidth || 150)
  }
  return offset
}

// fixed-right 同理，從右邊算
function getFixedRightOffset(col) {
  let offset = 0
  const reversed = [...props.columns].reverse()
  for (const c of reversed) {
    if (c.key === col.key) break
    if (c.fixed === 'right') offset += parseInt(c.width || c.minWidth || 150)
  }
  return offset
}

function getHeaderCellStyle(col) {
  const style = {
    padding: headerPadding.value,
    textAlign: col.headerAlign || col.align || 'left'
  }
  // thead 在獨立的 header table 內,不再需要 position:sticky;
  // 橫向 sticky 對應 fixed-left/right 仍保留(橫向 scroll 由 .table-header-wrap 跟 .table-scroll 同步)
  if (col.fixed === 'left') {
    style.position = 'sticky'
    style.left = `${getFixedLeftOffset(col)}px`
    style.zIndex = 2
  } else if (col.fixed === 'right') {
    style.position = 'sticky'
    style.right = `${getFixedRightOffset(col)}px`
    style.zIndex = 2
  }
  return style
}

function getBodyCellStyle(col) {
  const style = {
    padding: cellPadding.value,
    textAlign: col.align || 'left'
  }
  if (col.fixed === 'left') {
    style.position = 'sticky'
    style.left = `${getFixedLeftOffset(col)}px`
    style.zIndex = 1
  } else if (col.fixed === 'right') {
    style.position = 'sticky'
    style.right = `${getFixedRightOffset(col)}px`
    style.zIndex = 1
  }
  return style
}

function getRowClass(row, index) {
  const classes = ['table-row']
  if (props.rowClick) classes.push('cursor-pointer')
  // stripe:單數列(第 1, 3, 5...)上色
  if (props.stripe) classes.push(index % 2 === 0 ? 'bg-muted/40' : '')
  if (typeof props.rowClassName === 'function') {
    const custom = props.rowClassName({ row, rowIndex: index })
    if (custom) classes.push(custom)
  } else if (props.rowClassName) {
    classes.push(props.rowClassName)
  }
  return classes.join(' ')
}

function getFixedClass(col) {
  if (!col.fixed) return ''
  return col.fixed === 'left' ? 'fixed-left' : 'fixed-right'
}

function handleRowClick(row, index) {
  if (props.rowClick) emit('row-click', row, index)
}

function formatValue(value) {
  if (value === null || value === undefined || value === '') return '-'
  return value
}

// 同步 header 跟 body 的橫向 scroll — 雙向(header 用 overflow-x:auto,trackpad 橫滑
// 可能單獨捲到 header,所以 header→body 也要同步,否則 header 動 body 不動)。
// syncing flag 擋住互相觸發的回授迴圈。
const headerWrapRef = ref(null)
let syncing = false
function onBodyScroll(e) {
  if (!syncing && headerWrapRef.value) {
    syncing = true
    headerWrapRef.value.scrollLeft = e.target.scrollLeft
    syncing = false
  }
  checkOverflow()
}
function onHeaderScroll(e) {
  if (!syncing && scrollRef.value) {
    syncing = true
    scrollRef.value.scrollLeft = e.target.scrollLeft
    syncing = false
  }
}
</script>

<template>
  <div
    ref="rootRef"
    class="base-table"
    :class="[{ 'has-border': border, 'has-overflow': hasOverflow }]"
    :style="containerStyle"
  >
    <!-- Header:scroll 區 + 右側不透明 gutter(對齊 body 縱向捲軸寬度)。
         gutter 用 flex sibling 而非 padding-right — Chrome 對橫向 scroll 容器的
         trailing padding 不保留,會讓左欄內容透到 fixed-right 右邊空白。 -->
    <div class="table-header-wrap">
      <div
        ref="headerWrapRef"
        class="table-header-scroll"
        @scroll="onHeaderScroll"
      >
      <table :style="{ minWidth: tableMinWidth }">
        <colgroup>
          <col
            v-for="col in columns"
            :key="`hcol-${col.key}`"
            :style="getColStyle(col)"
          />
        </colgroup>
        <thead>
          <tr>
            <th
              v-for="col in columns"
              :key="`th-${col.key}`"
              :style="getHeaderCellStyle(col)"
              :class="['table-header-cell', getFixedClass(col), col.className, { 'is-sortable': col.sortable }]"
              @click="toggleSort(col)"
            >
              <span class="th-inner">
                <slot :name="`header-${col.key}`" :column="col">
                  {{ col.label }}
                </slot>
                <span v-if="col.sortable" class="sort-ind" aria-hidden="true">
                  <ChevronUp v-if="sortState.key === col.key && sortState.order === 'asc'" class="sort-icon on" />
                  <ChevronDown v-else-if="sortState.key === col.key && sortState.order === 'desc'" class="sort-icon on" />
                  <ChevronsUpDown v-else class="sort-icon" />
                </span>
              </span>
            </th>
          </tr>
        </thead>
      </table>
      </div>
      <!-- 右側不透明 gutter:寬度對齊 body 縱向捲軸,蓋住 fixed-right 右邊避免透出 -->
      <div
        v-if="verticalScrollbarWidth"
        class="table-header-gutter"
        :style="{ width: verticalScrollbarWidth + 'px' }"
      ></div>
    </div>

    <!-- Body 在 scroll 容器內:捲軸只在這出現 -->
    <div ref="scrollRef" class="table-scroll" @scroll="onBodyScroll">
      <table :style="{ minWidth: tableMinWidth }">
        <colgroup>
          <col
            v-for="col in columns"
            :key="`bcol-${col.key}`"
            :style="getColStyle(col)"
          />
        </colgroup>
        <tbody>
          <tr v-if="loading" class="table-row">
            <td
              :colspan="columns.length"
              class="table-cell-empty"
              style="padding: 48px 16px; text-align: center;"
            >
              <slot name="loading">{{ loadingText }}</slot>
            </td>
          </tr>
          <tr v-else-if="displayData.length === 0" class="table-row">
            <td
              :colspan="columns.length"
              class="table-cell-empty"
              style="padding: 32px 16px; text-align: center;"
            >
              <slot name="empty">{{ emptyText }}</slot>
            </td>
          </tr>
          <template v-else>
            <tr
              v-for="(row, rowIndex) in displayData"
              :key="row.id || rowIndex"
              :class="getRowClass(row, rowIndex)"
              :tabindex="rowClick ? 0 : undefined"
              @click="handleRowClick(row, rowIndex)"
              @keydown.enter.self="handleRowClick(row, rowIndex)"
            >
              <td
                v-for="col in columns"
                :key="`td-${col.key}-${rowIndex}`"
                :style="getBodyCellStyle(col)"
                :class="['table-body-cell', getFixedClass(col), col.className]"
              >
                <slot
                  :name="col.key"
                  :row="row"
                  :value="row[col.key]"
                  :index="rowIndex"
                >
                  {{ formatValue(row[col.key]) }}
                </slot>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.base-table {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--card);
}

.base-table.has-border {
  /* 框線色吃全站 border-line token(跟 select/input/button-outline 同色) */
  border: 1px solid var(--border);
  /* 吃全站 radius token(= Element Plus base 4px),別寫死 px 才會跟著變 */
  border-radius: var(--radius-lg);
}

/* Header 容器:flex row = [可橫捲的 header] + [右側不透明 gutter] */
.table-header-wrap {
  flex-shrink: 0;
  display: flex;
  background: var(--table-head);
}
/* 橫向跟 body 同步(由 onBodyScroll 設 scrollLeft)。
   注意:Chrome 對 `overflow: hidden` 會擋掉 programmatic scrollLeft,
   所以用 overflow-x: auto + 視覺隱藏 scrollbar (scrollbar-width: none)。*/
.table-header-scroll {
  flex: 1 1 auto;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;          /* Firefox */
  -ms-overflow-style: none;       /* IE/Edge legacy */
}
.table-header-scroll::-webkit-scrollbar {
  display: none;                  /* WebKit (Chrome/Safari) */
}
/* 對齊 body 縱向捲軸的不透明擋片 — 蓋住 fixed-right 右側避免左欄透出 */
.table-header-gutter {
  flex-shrink: 0;
  background: var(--table-head);
}

.table-header-scroll table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  table-layout: fixed;
}

.table-scroll {
  flex: 1;
  overflow: auto;
  /* sticky(fixed-left/right)相對的 scroll ancestor 就是這個 div */
}

.table-scroll table {
  width: 100%;
  /* sticky 在 collapse 模式下 Safari 有時 border 消失，用 separate 比較穩 */
  border-collapse: separate;
  border-spacing: 0;
  table-layout: fixed;
}

.table-header-cell {
  font-size: 13px;
  font-weight: 600;
  line-height: normal;            /* 不依賴繼承,瀏覽器預設 ≈ 1.2;14px * 1.2 = ~17px */
  color: var(--muted-foreground);
  white-space: nowrap;
  background: var(--table-head);
  border-bottom: 1px solid var(--border);
}

/* sortable header — text-align 由 th 控,th-inner 用 inline-flex 跟著對齊 */
.table-header-cell.is-sortable {
  cursor: pointer;
  user-select: none;
}
.table-header-cell.is-sortable:hover {
  background: color-mix(in srgb, var(--table-head) 80%, var(--foreground) 8%);
}
.th-inner {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.sort-ind {
  display: inline-flex;
  align-items: center;
}
.sort-icon {
  width: 15px;
  height: 15px;
  stroke-width: 2.25;
  color: var(--muted-foreground);
}
.sort-icon.on {
  color: var(--color-primary);    /* 已排序方向 */
}
/* hover 整個 header 時,未排序的雙箭頭也加深一點,提示可點 */
.table-header-cell.is-sortable:hover .sort-icon {
  color: var(--foreground);
}
.table-header-cell.is-sortable:hover .sort-icon.on {
  color: var(--color-primary);
}

.table-body-cell {
  font-size: 13px;
  line-height: normal;            /* 同 header,確保 row 高度不被父層 text-sm 等繼承拉高 */
  color: var(--foreground);
  vertical-align: middle;
  background-color: var(--card);
  transition: background-color 0.15s;
}

.table-row:not(:last-child) .table-body-cell {
  border-bottom: 1px solid #edf0f4;
}

.table-row:hover .table-body-cell {
  background-color: var(--background);
}

.table-cell-empty {
  color: var(--muted-foreground);
}

.base-table.has-overflow .fixed-left {
  box-shadow: 2px 0 8px -4px rgba(0, 0, 0, 0.15);
}

.base-table.has-overflow .fixed-right {
  box-shadow: -2px 0 8px -4px rgba(0, 0, 0, 0.15);
}

.cursor-pointer {
  cursor: pointer;
}
.table-row:focus-visible .table-body-cell {
  background-color: var(--background);
}
.table-row:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: -2px;
}

.table-scroll::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
.table-scroll::-webkit-scrollbar-track {
  background: transparent;
}
.table-scroll::-webkit-scrollbar-thumb {
  background: rgb(23 25 31 / 0.25);
  border-radius: 3px;
}
.table-scroll::-webkit-scrollbar-thumb:hover {
  background: rgb(23 25 31 / 0.45);
}
</style>
