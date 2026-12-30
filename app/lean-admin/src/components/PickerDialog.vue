<script setup>
import { reactive, ref, watch } from 'vue'
import { BaseFormDialog, BasePagination, BaseSearchInput, BaseTable } from '@/components/base'

const props = defineProps({
  open: Boolean,
  title: { type: String, required: true },
  searchLabel: { type: String, required: true },
  placeholder: { type: String, default: '' },
  emptyText: { type: String, default: '找不到' },
  initialSearch: { type: String, default: '' },
  columns: { type: Array, required: true },
  fetcher: { type: Function, required: true },
  filters: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['update:open', 'select'])

const PAGE_SIZE = 20
const query = reactive({ search: '', page: 1 })
const list = ref([])
const total = ref(0)
const loading = ref(false)
const failed = ref(false)

let seq = 0
async function load() {
  const mine = ++seq
  loading.value = true
  try {
    const res = await props.fetcher({ ...props.filters, search: query.search.trim(), page: query.page, page_size: PAGE_SIZE })
    if (mine !== seq) return
    list.value = res.results
    total.value = res.count
    failed.value = false
  } catch {
    if (mine !== seq) return
    list.value = []
    total.value = 0
    failed.value = true
  } finally {
    if (mine === seq) loading.value = false
  }
}
function turnTo(page) {
  query.page = page
  load()
}
watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return
    query.search = props.initialSearch
    list.value = []
    total.value = 0
    turnTo(1)
  },
)
watch(() => props.filters, () => props.open && turnTo(1), { deep: true })

function pick(row) {
  emit('select', row)
  emit('update:open', false)
}
</script>

<template>
  <BaseFormDialog :open="open" :title="title" width="880px" hide-footer @update:open="emit('update:open', $event)">
    <div class="mb-4 flex flex-wrap items-center gap-2">
      <BaseSearchInput v-model="query.search" :label="searchLabel" :placeholder="placeholder" class="w-full sm:w-80" @search="turnTo(1)" />
      <slot name="filters" />
      <div class="ml-auto max-sm:w-full max-sm:[&>*]:w-full"><slot name="actions" :search="query.search.trim()" /></div>
    </div>
    <BaseTable
      :columns="columns"
      :data="list"
      :loading="loading"
      :empty-text="failed ? '載入失敗，稍後再試一次' : emptyText"
      height="min(52vh, 480px)"
      row-click
      @row-click="pick"
    >
      <template #name="{ value }"><button type="button" class="cursor-pointer text-left font-medium">{{ value }}</button></template>
      <template v-for="col in columns.filter((c) => $slots[c.key])" :key="col.key" #[col.key]="cell"><slot :name="col.key" v-bind="cell" /></template>
    </BaseTable>
    <BasePagination :page="query.page" :page-size="PAGE_SIZE" :total="total" @update:page="turnTo" />
  </BaseFormDialog>
</template>
