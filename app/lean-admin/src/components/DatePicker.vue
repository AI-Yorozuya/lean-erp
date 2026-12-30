<script setup>
import { ref, computed, inject, watch } from 'vue'
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent } from 'reka-ui'
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from '@lucide/vue'
import { LOCKED } from '@/lib/field'

const props = defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: '選日期' },
  disabled: Boolean,
  min: { type: String, default: '' },
  max: { type: String, default: '' },
  bare: Boolean,
  compact: Boolean,
  clearable: Boolean,
  label: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue'])
const item = inject('formItem', null)

const triggerClass = computed(() =>
  props.bare
    ? 'hover:bg-muted/30 focus:bg-muted/30 inline-flex h-control w-full cursor-pointer items-center gap-2 px-3 text-sm transition-colors focus:outline-none disabled:cursor-not-allowed disabled:opacity-60'
    : 'border-input bg-card focus:border-ring focus:ring-ring/50 data-[state=open]:border-ring inline-flex h-control w-full cursor-pointer items-center gap-2 rounded-md border text-sm transition-colors focus:outline-none focus:ring-[3px] ' + (props.compact ? 'px-1.5 tabular-nums ' : 'px-3 ') + LOCKED
)

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

function parse(val) {
  if (!val) return null
  const m = String(val).match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (!m) return null
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) }
}
function fmt(y, m, d) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

const open = ref(false)
const today = new Date()
const initParsed = parse(props.modelValue)
const viewYear = ref(initParsed?.year ?? today.getFullYear())
const viewMonth = ref(initParsed?.month ?? today.getMonth() + 1)
const viewMode = ref('day')

watch(open, (o) => {
  if (o) viewMode.value = 'day'
})
watch(
  () => props.modelValue,
  (v) => {
    const p = parse(v)
    if (p) {
      viewYear.value = p.year
      viewMonth.value = p.month
    }
  }
)

const yearGridStart = computed(() => Math.floor((viewYear.value - 1) / 12) * 12 + 1)
const yearGrid = computed(() => Array.from({ length: 12 }, (_, i) => yearGridStart.value + i))
const yearGridLabel = computed(() => `${yearGridStart.value} ~ ${yearGridStart.value + 11}`)
const MONTH_NAMES = Array.from({ length: 12 }, (_, i) => `${i + 1} 月`)

function pickYear(y) {
  viewYear.value = y
  viewMode.value = 'day'
}
function pickMonth(m) {
  viewMonth.value = m
  viewMode.value = 'day'
}
function prevYearGrid() {
  viewYear.value -= 12
}
function nextYearGrid() {
  viewYear.value += 12
}

const selected = computed(() => parse(props.modelValue))
const displayText = computed(() => props.modelValue || props.placeholder)

function daysInMonth(y, m) {
  return new Date(y, m, 0).getDate()
}
const minDate = computed(() => parse(props.min))
const maxDate = computed(() => parse(props.max))
function compareYMD(a, b) {
  if (a.year !== b.year) return a.year - b.year
  if (a.month !== b.month) return a.month - b.month
  return a.day - b.day
}
function isOutOfRange(y, m, d) {
  const ymd = { year: y, month: m, day: d }
  if (minDate.value && compareYMD(ymd, minDate.value) < 0) return true
  if (maxDate.value && compareYMD(ymd, maxDate.value) > 0) return true
  return false
}

const calendarCells = computed(() => {
  const y = viewYear.value
  const m = viewMonth.value
  const total = daysInMonth(y, m)
  const firstDayWeekday = new Date(y, m - 1, 1).getDay()
  const sel = selected.value
  const isCurMonth = today.getFullYear() === y && today.getMonth() + 1 === m
  const cells = []
  for (let i = 0; i < firstDayWeekday; i++) cells.push({ key: `empty-${i}`, empty: true })
  for (let d = 1; d <= total; d++) {
    cells.push({
      key: `day-${d}`,
      day: d,
      isSelected: sel && sel.year === y && sel.month === m && sel.day === d,
      isToday: isCurMonth && today.getDate() === d,
      disabled: isOutOfRange(y, m, d)
    })
  }
  return cells
})

function prevMonth() {
  if (viewMonth.value === 1) {
    viewMonth.value = 12
    viewYear.value -= 1
  } else viewMonth.value -= 1
}
function nextMonth() {
  if (viewMonth.value === 12) {
    viewMonth.value = 1
    viewYear.value += 1
  } else viewMonth.value += 1
}
function prevYear() {
  viewYear.value -= 1
}
function nextYear() {
  viewYear.value += 1
}

function pickDay(d) {
  if (!d || isOutOfRange(viewYear.value, viewMonth.value, d)) return
  emit('update:modelValue', fmt(viewYear.value, viewMonth.value, d))
  open.value = false
}
function pickToday() {
  const t = new Date()
  if (isOutOfRange(t.getFullYear(), t.getMonth() + 1, t.getDate())) return
  emit('update:modelValue', fmt(t.getFullYear(), t.getMonth() + 1, t.getDate()))
  viewYear.value = t.getFullYear()
  viewMonth.value = t.getMonth() + 1
  open.value = false
}
function clearValue() {
  emit('update:modelValue', '')
  open.value = false
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <div class="relative w-full">
      <PopoverTrigger as-child>
        <button :id="item?.id" type="button" :disabled="disabled" :aria-describedby="item?.describedBy.value" :aria-label="label ? `${label} ${displayText}` : undefined" :class="triggerClass">
          <CalendarIcon v-if="!compact" class="text-muted-foreground size-4 shrink-0" />
          <span class="flex-1 text-left whitespace-nowrap" :class="!modelValue && 'text-muted-foreground'">{{ displayText }}</span>
        </button>
      </PopoverTrigger>
      <button
        v-if="clearable && modelValue && !disabled"
        v-ripple
        type="button"
        tabindex="-1"
        aria-label="清除日期"
        class="state-layer absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground"
        @click="clearValue"
      >
        <X class="size-3.5" />
      </button>
    </div>
    <PopoverPortal>
      <PopoverContent
        :side-offset="6"
        :collision-padding="12"
        align="start"
        class="bg-popover text-popover-foreground z-50 w-[280px] rounded-md border p-3 shadow-md outline-none"
      >
        <template v-if="viewMode === 'day'">
          <div class="mb-2 flex items-center justify-between">
            <button
              v-ripple
              type="button"
              class="state-layer relative text-muted-foreground flex size-7 cursor-pointer items-center justify-center rounded-full"
              aria-label="上個月"
              @click="prevMonth"
            >
              <ChevronLeft class="size-4" />
            </button>
            <div class="flex items-center gap-1">
              <button
                v-ripple
                type="button"
                class="state-layer relative cursor-pointer rounded px-2 py-1 text-sm font-semibold"
                @click="viewMode = 'year'"
              >
                {{ viewYear }} 年
              </button>
              <button
                v-ripple
                type="button"
                class="state-layer relative cursor-pointer rounded px-2 py-1 text-sm font-semibold"
                @click="viewMode = 'month'"
              >
                {{ viewMonth }} 月
              </button>
            </div>
            <button
              v-ripple
              type="button"
              class="state-layer relative text-muted-foreground flex size-7 cursor-pointer items-center justify-center rounded-full"
              aria-label="下個月"
              @click="nextMonth"
            >
              <ChevronRight class="size-4" />
            </button>
          </div>
          <div class="mb-1 grid grid-cols-7 gap-0.5">
            <span
              v-for="w in WEEKDAYS"
              :key="w"
              class="text-muted-foreground flex h-6 items-center justify-center text-xs font-semibold"
              >{{ w }}</span
            >
          </div>
          <div class="grid grid-cols-7 gap-0.5">
            <button
              v-for="cell in calendarCells"
              :key="cell.key"
              v-ripple
              type="button"
              :disabled="cell.empty || cell.disabled"
              :class="[
                'state-layer relative flex h-8 w-full cursor-pointer items-center justify-center rounded text-xs',
                cell.empty && 'invisible cursor-default',
                !cell.empty && cell.disabled && 'text-muted-foreground/40 cursor-not-allowed',
                cell.isToday && !cell.isSelected && 'bg-muted font-semibold',
                cell.isSelected && 'bg-primary text-primary-foreground font-semibold'
              ]"
              @click="pickDay(cell.day)"
            >
              {{ cell.day || '' }}
            </button>
          </div>
        </template>

        <template v-else-if="viewMode === 'month'">
          <div class="mb-3 flex items-center justify-between">
            <button
              v-ripple
              type="button"
              class="state-layer relative text-muted-foreground flex size-7 cursor-pointer items-center justify-center rounded-full"
              @click="prevYear"
            >
              <ChevronLeft class="size-4" />
            </button>
            <button
              v-ripple
              type="button"
              class="state-layer relative cursor-pointer rounded px-2 py-1 text-sm font-semibold"
              @click="viewMode = 'year'"
            >
              {{ viewYear }} 年
            </button>
            <button
              v-ripple
              type="button"
              class="state-layer relative text-muted-foreground flex size-7 cursor-pointer items-center justify-center rounded-full"
              @click="nextYear"
            >
              <ChevronRight class="size-4" />
            </button>
          </div>
          <div class="grid grid-cols-3 gap-1">
            <button
              v-for="(label, i) in MONTH_NAMES"
              :key="label"
              v-ripple
              type="button"
              :class="[
                'state-layer relative flex h-10 cursor-pointer items-center justify-center rounded text-sm',
                selected && selected.year === viewYear && selected.month === i + 1
                  ? 'bg-primary text-primary-foreground font-semibold'
                  : ''
              ]"
              @click="pickMonth(i + 1)"
            >
              {{ label }}
            </button>
          </div>
        </template>

        <template v-else-if="viewMode === 'year'">
          <div class="mb-3 flex items-center justify-between">
            <button
              v-ripple
              type="button"
              class="state-layer relative text-muted-foreground flex size-7 cursor-pointer items-center justify-center rounded-full"
              @click="prevYearGrid"
            >
              <ChevronLeft class="size-4" />
            </button>
            <span class="text-sm font-semibold">{{ yearGridLabel }}</span>
            <button
              v-ripple
              type="button"
              class="state-layer relative text-muted-foreground flex size-7 cursor-pointer items-center justify-center rounded-full"
              @click="nextYearGrid"
            >
              <ChevronRight class="size-4" />
            </button>
          </div>
          <div class="grid grid-cols-3 gap-1">
            <button
              v-for="y in yearGrid"
              :key="y"
              v-ripple
              type="button"
              :class="[
                'state-layer relative flex h-10 cursor-pointer items-center justify-center rounded text-sm',
                selected && selected.year === y
                  ? 'bg-primary text-primary-foreground font-semibold'
                  : ''
              ]"
              @click="pickYear(y)"
            >
              {{ y }}
            </button>
          </div>
        </template>

        <div class="mt-2 flex justify-between gap-2 border-t pt-2">
          <template v-if="viewMode === 'day'">
            <button
              v-ripple
              type="button"
              class="state-layer relative text-muted-foreground cursor-pointer rounded px-2 py-1 text-xs"
              @click="pickToday"
            >
              今天
            </button>
            <div class="flex gap-1">
              <button
                v-if="modelValue"
                v-ripple
                type="button"
                class="state-layer relative text-muted-foreground cursor-pointer rounded px-2 py-1 text-xs"
                @click="clearValue"
              >
                清除
              </button>
              <button
                v-ripple
                type="button"
                class="state-layer relative text-muted-foreground cursor-pointer rounded px-2 py-1 text-xs"
                @click="open = false"
              >
                關閉
              </button>
            </div>
          </template>
          <button
            v-else
            v-ripple
            type="button"
            class="state-layer relative flex w-full cursor-pointer items-center justify-center rounded-md border px-3 py-1.5 text-xs"
            @click="open = false"
          >
            關閉
          </button>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
