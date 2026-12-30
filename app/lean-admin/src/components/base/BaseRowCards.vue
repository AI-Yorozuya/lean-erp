<script setup>
import { computed, ref, useSlots } from 'vue'

defineOptions({ inheritAttrs: false })
const props = defineProps({
  columns: { type: Array, required: true },
  data: { type: Array, default: () => [] },
  loading: Boolean,
  emptyText: { type: String, default: '沒有資料' },
  rowClick: Boolean,
  rowMuted: { type: Function, default: () => false },
})
const emit = defineEmits(['row-click'])
const slots = useSlots()

const Cell = ({ col, row, index }) => {
  const value = row[col.key]
  return slots[col.key] ? slots[col.key]({ row, value, index }) : String(value ?? '') || '-'
}
Cell.props = ['col', 'row', 'index']

const parts = computed(() => {
  const out = { lead: [], title: [], side: [], text: [], end: [], field: [], meta: [], actions: [] }
  for (const col of props.columns) out[col.key === 'actions' ? 'actions' : (col.card ?? 'field')]?.push(col)
  return out
})
const filled = (cols, row) => cols.filter((col) => !(col.key in row) || (row[col.key] ?? '') !== '')
const actionsOnTop = computed(() => !parts.value.meta.length)

const open = (row, index) => props.rowClick && emit('row-click', row, index)

const list = ref(null)
defineExpose({ scrollToEnd: () => list.value?.lastElementChild?.scrollIntoView({ block: 'center' }) })
</script>

<template>
  <div :class="$attrs.class" class="border-y border-border text-sm">
    <div v-if="loading && !data.length" class="divide-y divide-border" aria-hidden="true">
      <div v-for="n in 5" :key="n" class="space-y-3 py-4"><span class="skeleton w-2/5" /><span class="skeleton w-3/5" /><span class="skeleton w-1/3" /></div>
    </div>
    <div v-else-if="!data.length" class="px-4 py-8 text-center text-muted-foreground"><slot name="empty">{{ emptyText }}</slot></div>
    <ul v-else ref="list" class="divide-y divide-border" :class="loading && 'refreshing'" :aria-busy="loading">
      <li
        v-for="(row, index) in data"
        :key="row.id || index"
        class="space-y-1.5 py-3"
        :class="[rowClick && 'cursor-pointer active:bg-[var(--row-hover)]', rowMuted(row) && 'text-muted-foreground']"
        :tabindex="rowClick ? 0 : undefined"
        @click="open(row, index)"
        @keydown.enter.self="open(row, index)"
      >
        <div class="flex min-w-0 items-center gap-2">
          <Cell v-for="col in parts.lead" :key="col.key" :col="col" :row="row" :index="index" />
          <div class="min-w-0 flex-1 break-words"><Cell v-for="col in parts.title" :key="col.key" :col="col" :row="row" :index="index" /></div>
          <div v-for="col in parts.side" :key="col.key" class="shrink-0"><Cell :col="col" :row="row" :index="index" /></div>
          <template v-if="actionsOnTop"><Cell v-for="col in parts.actions" :key="col.key" :col="col" :row="row" :index="index" /></template>
        </div>
        <div v-if="filled(parts.text, row).length || parts.end.length" class="flex items-baseline justify-between gap-3">
          <div class="flex min-w-0 flex-wrap gap-x-3 break-words"><span v-for="col in filled(parts.text, row)" :key="col.key" class="min-w-0"><Cell :col="col" :row="row" :index="index" /></span></div>
          <div v-for="col in parts.end" :key="col.key" class="shrink-0 font-medium"><Cell :col="col" :row="row" :index="index" /></div>
        </div>
        <dl v-if="parts.field.length" class="grid gap-x-3 min-[380px]:grid-cols-2 gap-y-2 pt-1">
          <div v-for="col in parts.field" :key="col.key" class="flex min-w-0 items-center gap-3" :class="!col.half && 'min-[380px]:col-span-2'">
            <dt class="min-w-10 shrink-0 text-muted-foreground">{{ col.label }}</dt>
            <dd class="min-w-0 flex-1" :class="col.align === 'right' && 'text-right'"><Cell :col="col" :row="row" :index="index" /></dd>
          </div>
        </dl>
        <div v-if="parts.meta.length" class="flex items-center justify-between gap-3">
          <div class="flex min-w-0 flex-wrap gap-x-3 text-xs break-words text-muted-foreground"><span v-for="col in filled(parts.meta, row)" :key="col.key" class="min-w-0"><Cell :col="col" :row="row" :index="index" /></span></div>
          <div class="shrink-0"><Cell v-for="col in parts.actions" :key="col.key" :col="col" :row="row" :index="index" /></div>
        </div>
      </li>
    </ul>
  </div>
</template>
