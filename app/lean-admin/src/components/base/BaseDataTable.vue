<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch, nextTick } from 'vue'

const props = defineProps({
  columns: { type: Array, required: true },
  data: { type: Array, default: () => [] },
  height: String,
  maxHeight: String,
  autoHeight: { type: Boolean, default: false },
  grid: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  emptyText: { type: String, default: '沒有資料' },
  rowClick: { type: Boolean, default: false },
  rowMuted: { type: Function, default: () => false }
})

const emit = defineEmits(['row-click'])

const cellPadding = computed(() => (props.grid ? '4px 8px' : '4px 12px'))
const headerPadding = computed(() => (props.grid ? '8px' : '8px 12px'))

const rootRef = ref(null)
const autoHeightPx = ref(null)
const SKELETON_ROWS = 6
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

function measure() {
  fitHeight()
  checkOverflow()
}
const resizeObserver = new ResizeObserver(measure)
onMounted(() => {
  resizeObserver.observe(scrollRef.value)
  resizeObserver.observe(scrollRef.value.firstElementChild)
  if (props.autoHeight) resizeObserver.observe(getScrollAncestor(rootRef.value))
})
onBeforeUnmount(() => resizeObserver.disconnect())
watch(
  () => [props.columns, props.data],
  () => nextTick(measure)
)

const widthOf = (col) => parseInt(col.width || col.minWidth || 150)
const tableMinWidth = computed(() => `${props.columns.reduce((sum, col) => sum + widthOf(col), 0)}px`)

function getColStyle(col) {
  if (col.grow) return { width: 'auto' }
  if (!col.width && !col.minWidth) {
    return { width: 'auto', minWidth: '100px' }
  }
  const width = col.width || col.minWidth
  return { width, minWidth: col.minWidth || width }
}

function getFixedOffset(col) {
  const i = props.columns.indexOf(col)
  const outer = col.fixed === 'left' ? props.columns.slice(0, i) : props.columns.slice(i + 1)
  return outer.filter((c) => c.fixed === col.fixed).reduce((sum, c) => sum + widthOf(c), 0)
}

function getGapStyle(col) {
  if (props.grid) return {}
  const next = props.columns[props.columns.indexOf(col) + 1]
  return col.align === 'right' && next && (next.align || 'left') === 'left' ? { paddingRight: '36px' } : {}
}

function getCellStyle(col, padding, layer) {
  const style = { padding, ...getGapStyle(col), textAlign: col.align || 'left' }
  if (col.fixed) Object.assign(style, { position: 'sticky', [col.fixed]: `${getFixedOffset(col)}px`, zIndex: layer })
  return style
}

const getFixedClass = (col) => (col.fixed ? `fixed-${col.fixed}` : '')

function handleRowClick(row, index) {
  if (props.rowClick) emit('row-click', row, index)
}

function formatValue(value) {
  if (value === null || value === undefined || value === '') return '-'
  return value
}

// 外部限制：觸控板橫滑可以單獨捲動表頭（捲軸藏起來也一樣），所以表頭、表身互相同步。
const headerWrapRef = ref(null)
function onBodyScroll(e) {
  headerWrapRef.value.scrollLeft = e.target.scrollLeft
  updateThumb()
}
function onHeaderScroll(e) {
  scrollRef.value.scrollLeft = e.target.scrollLeft
}

function scrollToEnd() {
  scrollRef.value.scrollTop = scrollRef.value.scrollHeight
}
defineExpose({ scrollToEnd })
</script>

<template>
  <div ref="rootRef" class="base-table" :class="{ 'has-grid': grid, 'has-overflow': hasOverflow }" :style="containerStyle">
    <div class="table-header-wrap">
      <div ref="headerWrapRef" class="table-header-scroll scroll-hidden" @scroll="onHeaderScroll">
        <table :style="{ minWidth: tableMinWidth }">
          <colgroup>
            <col v-for="col in columns" :key="`hcol-${col.key}`" :style="getColStyle(col)" />
          </colgroup>
          <thead>
            <tr>
              <th
                v-for="col in columns"
                :key="`th-${col.key}`"
                :style="getCellStyle(col, headerPadding, 2)"
                :class="['table-header-cell', getFixedClass(col)]"
              >
                {{ col.label }}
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
          <tbody :class="loading && data.length && 'refreshing'" :aria-busy="loading">
            <template v-if="loading && !data.length">
              <tr v-for="n in SKELETON_ROWS" :key="n" class="body-row" aria-hidden="true">
                <td v-for="col in columns" :key="col.key" class="table-body-cell" :style="{ padding: cellPadding }"><span class="skeleton w-3/5" /></td>
              </tr>
            </template>
            <tr v-else-if="data.length === 0" class="body-row">
              <td :colspan="columns.length" class="table-cell-empty" style="padding: 32px 16px; text-align: center">
                <slot name="empty">{{ emptyText }}</slot>
              </td>
            </tr>
            <template v-else>
              <tr
                v-for="(row, rowIndex) in data"
                :key="row.id || rowIndex"
                :class="['body-row', { 'cursor-pointer': rowClick, 'is-muted': rowMuted(row) }]"
                :tabindex="rowClick ? 0 : undefined"
                @click="handleRowClick(row, rowIndex)"
                @keydown.enter.self="handleRowClick(row, rowIndex)"
              >
                <td
                  v-for="col in columns"
                  :key="`td-${col.key}-${rowIndex}`"
                  :style="getCellStyle(col, cellPadding, 1)"
                  :class="['table-body-cell', getFixedClass(col)]"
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
  border-bottom: 1px solid var(--table-head-line);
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

.body-row:not(:last-child) .table-body-cell {
  border-bottom: 1px solid var(--row-line);
}

@media (hover: hover) and (pointer: fine) {
  .body-row:hover .table-body-cell {
    background-color: var(--row-hover);
  }
}

.has-grid .table-body-cell:not(:last-child) {
  border-right: 1px solid var(--row-line);
}
.has-grid .table-header-cell:not(:last-child) {
  border-right: 1px solid var(--row-line);
}
.has-grid .table-thumb {
  opacity: 1;
}

.is-muted .table-body-cell {
  color: var(--muted-foreground);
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

.body-row:focus-visible .table-body-cell {
  background-color: var(--row-hover);
}
.body-row:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: -2px;
}
</style>
