<script setup>
// 畫面：客戶的報價紀錄
import { useRouter } from 'vue-router'
import { listQuotes } from '@/api'
import { BasePagination, BaseTable } from '@/components/base'
import { useListQuery } from '@/composables/useListQuery'
import { day, money } from '@/lib/format'
import { toast } from '@/lib/toast'

const props = defineProps({ customerId: { type: Number, required: true }, unsaved: Boolean })
const router = useRouter()
const { query, list, total, loading, failed, onPageChange, pageSize } = useListQuery({
  fetcher: ({ page, page_size }) => listQuotes({ customer_id: props.customerId, status: 'ALL', page, page_size }),
})
const COLUMNS = [
  { key: 'number', label: '單號', width: '146px', card: 'title' },
  { key: 'quote_date', label: '報價日', width: '120px', card: 'meta' },
  { key: 'status_label', label: '狀態', width: '80px', card: 'side' },
  { key: 'items_text', label: '品項', minWidth: '200px', grow: true, card: 'text' },
  { key: 'total', label: '總計', width: '140px', align: 'right', card: 'end' },
  { key: 'staff_name', label: '業務', width: '90px', card: 'meta' },
]
function open(row) {
  if (props.unsaved) toast('客戶資料有改動還沒儲存，先儲存再打開報價單')
  else router.push(`/quotes/${row.id}`)
}
</script>

<template>
  <div>
    <BaseTable
      :columns="COLUMNS"
      :data="list"
      :loading="loading"
      :empty-text="failed ? '載入失敗，重新整理再試一次' : '這個客戶還沒有報價單'"
      row-click
      auto-height
      @row-click="open"
    >
      <template #number="{ value }"><span class="font-medium tabular-nums">{{ value }}</span></template>
      <template #quote_date="{ value }"><span class="tabular-nums">{{ day(value) }}</span></template>
      <template #total="{ value }"><span class="tabular-nums">{{ money(value) }}</span></template>
    </BaseTable>
    <BasePagination :page="query.page" :page-size="pageSize" :total="total" @update:page="onPageChange" />
  </div>
</template>
