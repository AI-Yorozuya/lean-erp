<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch, nextTick } from 'vue'
import { ChevronUp, ChevronDown, ChevronsUpDown } from '@lucide/vue'

const props = defineProps({
  columns: { type: Array, required: true },
  data: { type: Array, default: () => [] },
  height: String,
  maxHeight: String,
  autoHeight: { type: Boolean, default: false },
  size: {
    type: String,
    default: 'sm',
    validator: (v) => ['sm', 'default'].includes(v)
  },
  border: { type: Boolean, default: true },
  grid: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  emptyText: { type: String, default: '沒有資料' },
  loadingText: { type: String, default: '載入中...' },
  rowClick: { type: Boolean, default: false },
  rowClassName: { type: [String, Function], default: '' }
})

const emit = defineEmits(['row-click'])

const sortState = ref({ key: null, order: null })
function toggleSort(col) {
  if (!col.sortable) return
  if (sortState.value.key !== col.key) {
    sortState.value = { key: col.key, order: 'asc' }
  } else if (sortState.value.order === 'asc') {
    sortState.value = { key: col.key, order: 'desc' }
  } else {
    sortState.value = { key: null, order: null }
  }
}
function sortValue(row, col) {
  if (typeof col.sortBy === 'function') return col.sortBy(row)
  return row[typeof col.sortBy === 'string' ? col.sortBy : col.key]
}
const displayData = computed(() => {
  const { key, order } = sortState.value
  if (!key || !order) return props.data
  const col = props.columns.find((c) => c.key === key)
  if (!col) return props.data
  const dir = order === 'asc' ? 1 : -1
  return [...props.data].sort((a, b) => {
    const va = sortValue(a, col)
    const vb = sortValue(b, col)
    const aE = va === null || va === undefined || va === ''
    const bE = vb === null || vb === undefined || vb === ''
    if (aE && bE) return 0
    if (aE) return 1
    if (bE) return -1
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir
    return String(va).localeCompare(String(vb), 'zh-Hant', { numeric: true }) * dir
  })
})

const cellPadding = computed(() => (props.grid ? '4px 8px' : props.size === 'sm' ? '4px 12px' : '16px 16px'))
const headerPadding = computed(() => (props.grid ? '8px' : props.size === 'sm' ? '8px 12px' : '10px 16px'))

const rootRef = ref(null)
const autoHeightPx = ref(null)
const AUTOFIT_SAFETY = 2
const AUTOFIT_MIN = 160

function getScrollAncestor(el) {
  let p = el?.parentElement
  while (p && p !== document.body) {
    const o = getComputedStyle(p).overflowY
    if (o === 'auto' || o === 'scroll') return p
    p = p.parentElement
  }
  return document.scrollingElement || document.documentElement
}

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

function fitHeight() {
  if (!props.autoHeight) return
  const el = rootRef.value
  if (!el) return
  const scroller = getScrollAncestor(el)
  if (!scroller) return
  const elRect = el.getBoundingClientRect()
  const scRect = scroller.getBoundingClientRect()
  const above = elRect.top - scRect.top + scroller.scrollTop - scroller.clientTop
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

const scrollRef = ref(null)
const hasOverflow = ref(false)
const verticalScrollbarWidth = ref(0)
let resizeObs = null

function checkOverflow() {
  const el = scrollRef.value
  if (!el) return
  hasOverflow.value = el.scrollWidth > el.clientWidth + 1
  verticalScrollbarWidth.value = el.offsetWidth - el.clientWidth
  updateThumb()
}

const thumb = ref({ size: 0, offset: 0 })
const dragging = ref(false)
const THUMB_MIN = 24
function updateThumb() {
  const el = scrollRef.value
  if (!el) return
  const { clientHeight: view, scrollHeight: full, scrollTop: top } = el
  if (full <= view + 1) {
    thumb.value = { size: 0, offset: 0 }
    return
  }
  const size = Math.max(THUMB_MIN, (view * view) / full)
  thumb.value = { size, offset: (top / (full - view)) * (view - size) }
}
function startThumbDrag(e) {
  const el = scrollRef.value
  if (!el) return
  e.preventDefault()
  const startY = e.clientY
  const startTop = el.scrollTop
  const ratio = (el.scrollHeight - el.clientHeight) / (el.clientHeight - thumb.value.size)
  dragging.value = true
  const move = (ev) => (el.scrollTop = startTop + (ev.clientY - startY) * ratio)
  const up = () => {
    dragging.value = false
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

let mainResizeObs = null

onMounted(() => {
  nextTick(() => {
    fitHeight()
    checkOverflow()
  })
  requestAnimationFrame(() => nextTick(fitHeight))
  if (typeof ResizeObserver !== 'undefined' && scrollRef.value) {
    resizeObs = new ResizeObserver(checkOverflow)
    resizeObs.observe(scrollRef.value)
  } else {
    window.addEventListener('resize', checkOverflow)
  }
  if (props.autoHeight) {
    window.addEventListener('resize', fitHeight)
    const scroller = getScrollAncestor(rootRef.value)
    if (typeof ResizeObserver !== 'undefined' && scroller) {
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

watch(
  () => [props.columns, props.data],
  () =>
    nextTick(() => {
      fitHeight()
      checkOverflow()
    }),
  { deep: true }
)

const tableMinWidth = computed(() => {
  let total = 0
  for (const col of props.columns) {
    total += parseInt(col.width || col.minWidth || 150)
  }
  return `${total}px`
})

function getColStyle(col) {
  if (col.grow) return { width: 'auto' }
  if (!col.width && !col.minWidth) {
    return { width: 'auto', minWidth: '100px' }
  }
  const width = col.width || col.minWidth
  return { width, minWidth: col.minWidth || width }
}

function getFixedLeftOffset(col) {
  let offset = 0
  for (const c of props.columns) {
    if (c.key === col.key) break
    if (c.fixed === 'left') offset += parseInt(c.width || c.minWidth || 150)
  }
  return offset
}

function getFixedRightOffset(col) {
  let offset = 0
  const reversed = [...props.columns].reverse()
  for (const c of reversed) {
    if (c.key === col.key) break
    if (c.fixed === 'right') offset += parseInt(c.width || c.minWidth || 150)
  }
  return offset
}

function getGapStyle(col) {
  if (props.grid) return {}
  const next = props.columns[props.columns.indexOf(col) + 1]
  return col.align === 'right' && next && (next.align || 'left') === 'left' ? { paddingRight: '36px' } : {}
}

function getHeaderCellStyle(col) {
  const style = {
    padding: headerPadding.value,
    ...getGapStyle(col),
    textAlign: col.headerAlign || col.align || 'left'
  }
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
    ...getGapStyle(col),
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

// 外部限制：觸控板橫滑可以單獨捲動表頭（捲軸藏起來也一樣），所以表頭、表身互相同步。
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
  <div ref="rootRef" class="base-table" :class="[{ 'has-border': border, 'has-grid': grid, 'has-overflow': hasOverflow }]" :style="containerStyle">
    <div class="table-header-wrap">
      <div ref="headerWrapRef" class="table-header-scroll" @scroll="onHeaderScroll">
        <table :style="{ minWidth: tableMinWidth }">
          <colgroup>
            <col v-for="col in columns" :key="`hcol-${col.key}`" :style="getColStyle(col)" />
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
      <!-- 外部限制：Chrome 不保留橫向捲動容器尾端的 padding，右側擋片要用另一個元素，用 padding-right 會讓左欄的內容透到固定在右的欄旁邊。 -->
      <div v-if="verticalScrollbarWidth" class="table-header-gutter" :style="{ width: verticalScrollbarWidth + 'px' }"></div>
    </div>

    <div class="table-body">
      <div ref="scrollRef" class="table-scroll" @scroll="onBodyScroll">
        <table :style="{ minWidth: tableMinWidth }">
          <colgroup>
            <col v-for="col in columns" :key="`bcol-${col.key}`" :style="getColStyle(col)" />
          </colgroup>
          <tbody>
            <tr v-if="loading" class="table-row">
              <td :colspan="columns.length" class="table-cell-empty" style="padding: 48px 16px; text-align: center">
                <slot name="loading">{{ loadingText }}</slot>
              </td>
            </tr>
            <tr v-else-if="displayData.length === 0" class="table-row">
              <td :colspan="columns.length" class="table-cell-empty" style="padding: 32px 16px; text-align: center">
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
                  <slot :name="col.key" :row="row" :value="row[col.key]" :index="rowIndex">
                    {{ formatValue(row[col.key]) }}
                  </slot>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
      <div
        v-if="thumb.size"
        class="table-thumb"
        :class="{ dragging }"
        :style="{
          height: thumb.size + 'px',
          transform: `translateY(${thumb.offset}px)`
        }"
        aria-hidden="true"
        @pointerdown="startThumbDrag"
      ></div>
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
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
}

.table-header-wrap {
  flex-shrink: 0;
  display: flex;
  background: var(--table-head);
}
.table-header-scroll {
  flex: 1 1 auto;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.table-header-scroll::-webkit-scrollbar {
  display: none;
}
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

.table-body {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
}
.table-scroll::-webkit-scrollbar:vertical {
  width: 0;
}
.table-thumb {
  position: absolute;
  top: 0;
  right: 2px;
  z-index: 5;
  width: 6px;
  border-radius: 9999px;
  background-color: color-mix(in srgb, var(--scroll-thumb) 45%, transparent);
  opacity: 0;
  cursor: default;
  transition:
    opacity 0.2s,
    width 0.15s,
    background-color 0.15s;
}
.table-body:hover .table-thumb,
.table-thumb.dragging {
  opacity: 1;
}
.table-thumb:hover,
.table-thumb.dragging {
  width: 8px;
  background-color: color-mix(in srgb, var(--scroll-thumb) 70%, transparent);
}
.table-thumb.dragging {
  background-color: color-mix(in srgb, var(--scroll-thumb) 90%, transparent);
}
.table-scroll {
  flex: 1;
  overflow: auto;
}

.table-scroll table {
  width: 100%;
  /* 外部限制：Safari 上 sticky 的儲存格在 border-collapse: collapse 時框線會不見，所以用 separate。 */
  border-collapse: separate;
  border-spacing: 0;
  table-layout: fixed;
}

.table-header-cell {
  font-size: 14px;
  font-weight: 600;
  line-height: normal;
  color: var(--foreground);
  white-space: nowrap;
  background: var(--table-head);
  border-bottom: 1px solid var(--border);
}

.table-header-cell.is-sortable {
  cursor: pointer;
  user-select: none;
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
  color: var(--color-primary);
}
.table-header-cell.is-sortable:hover .sort-icon {
  color: var(--foreground);
}
.table-header-cell.is-sortable:hover .sort-icon.on {
  color: var(--color-primary);
}

.table-body-cell {
  height: 41px;
  font-size: var(--text-sm);
  line-height: normal;
  color: var(--foreground);
  vertical-align: middle;
  background-color: var(--card);
  transition: background-color 0.15s;
}

.table-row:not(:last-child) .table-body-cell {
  border-bottom: 1px solid var(--row-line);
}

@media (hover: hover) and (pointer: fine) {
  .table-row:hover .table-body-cell {
    background-color: var(--row-hover);
  }
}

.has-grid .table-body-cell:not(:last-child) {
  border-right: 1px solid var(--row-line);
}
.has-grid .table-header-cell:not(:last-child) {
  border-right: 1px solid var(--tab-strip);
}
.has-grid .table-thumb {
  opacity: 1;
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
  background-color: var(--row-hover);
}
.table-row:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: -2px;
}
</style>
