<script setup>
// 畫面：客戶的報價紀錄、客戶的訂單紀錄、客戶的銷貨紀錄
import { useRouter } from 'vue-router'
import { listDeliveryNotes, listQuotes, listSalesOrders } from '@/api'
import { BasePagination, BaseTable } from '@/components/base'
import { useListQuery } from '@/composables/useListQuery'
import { day, money } from '@/lib/format'
import { toast } from '@/lib/toast'

const DOCS = {
  quotes: { name: '報價單', fetcher: listQuotes, path: '/quotes', dates: [{ key: 'quote_date', label: '報價日', width: '120px', card: 'meta' }] },
  orders: {
    name: '訂單',
    fetcher: listSalesOrders,
    path: '/orders',
    dates: [{ key: 'order_date', label: '訂單日', width: '120px', card: 'meta' }, { key: 'due_date', label: '交期', width: '120px' }],
  },
  deliveries: { name: '銷貨單', fetcher: listDeliveryNotes, path: '/deliveries', dates: [{ key: 'ship_date', label: '出貨日', width: '120px', card: 'meta' }] },
}
const props = defineProps({ filter: { type: Object, required: true }, kind: { type: String, required: true }, unsaved: Boolean })
const doc = DOCS[props.kind]
const owner = props.filter.customer_id ? { name: '這個客戶', content: '客戶資料' } : { name: '這張訂單', content: '訂單' }
const router = useRouter()
const { query, list, total, loading, failed, onPageChange, pageSize } = useListQuery({
  fetcher: ({ page, page_size }) => doc.fetcher({ ...props.filter, status: 'ALL', page, page_size }),
})
const COLUMNS = [
  { key: 'number', label: '單號', width: '172px', card: 'title' },
  ...doc.dates,
  { key: 'status_label', label: '狀態', width: '88px', card: 'side' },
  { key: 'items_text', label: '品項', minWidth: '200px', grow: true, card: 'text' },
  { key: 'total', label: '總計', width: '140px', align: 'right', card: 'end' },
  { key: 'staff_name', label: '業務', width: '90px', card: 'meta' },
]
function open(row) {
  if (props.unsaved) toast(`${owner.content}有改動還沒儲存，先儲存再打開${doc.name}`)
  else router.push(`${doc.path}/${row.id}`)
}
</script>

<template>
  <div>
    <BaseTable
      :columns="COLUMNS"
      :data="list"
      :loading="loading"
      :empty-text="failed ? '載入失敗，重新整理再試一次' : `${owner.name}還沒有${doc.name}`"
      row-click
      auto-height
      @row-click="open"
    >
      <template #number="{ value }"><span class="font-medium tabular-nums">{{ value }}</span></template>
      <template v-for="{ key } in doc.dates" :key="key" #[key]="{ value }"><span class="tabular-nums">{{ day(value) || '-' }}</span></template>
      <template #total="{ value }"><span class="tabular-nums">{{ money(value) }}</span></template>
    </BaseTable>
    <BasePagination :page="query.page" :page-size="pageSize" :total="total" @update:page="onPageChange" />
  </div>
</template>
