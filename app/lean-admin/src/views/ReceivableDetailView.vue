<script setup>
// 畫面：客戶應收帳款、對帳單列印對話框
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getReceivable, getStatement, listReceipts } from '@/api'
import { Button } from '@/components/ui/button'
import { BaseBackHeader, BaseFormDialog, BaseFormGrid, BaseFormItem, BasePageLoading, BaseTable, BaseTitleCard } from '@/components/base'
import MonthPicker from '@/components/MonthPicker.vue'
import ReceiptRows from '@/components/ReceiptRows.vue'
import StatementPrint from '@/components/StatementPrint.vue'
import { useAction } from '@/composables/useAction'
import { errorText } from '@/lib/errors'
import { day, money, today } from '@/lib/format'
import { pageReady } from '@/lib/pageReady'
import { openPrint } from '@/lib/print'
import { canBook } from '@/lib/receivable'

const RECENT = 50
const route = useRoute()
const router = useRouter()
const books = canBook()
const { busy, run } = useAction()

const customer = ref(null)
const receipts = ref([])
const failed = ref('')
async function load() {
  if (route.name !== 'receivable') return
  failed.value = ''
  try {
    const id = route.params.customerId
    const [found, paid] = await Promise.all([getReceivable(id), listReceipts({ customer_id: id, status: 'ALL', page_size: RECENT })])
    customer.value = found
    receipts.value = paid.results
  } catch (err) {
    failed.value = errorText(err, '載入失敗，重新整理再試一次')
  }
}
const loaded = load()
watch(() => route.params.customerId, () => {
  customer.value = null
  load()
})

const sums = computed(() => [
  ['應收', customer.value.total],
  ['已收', customer.value.received],
  ['未收', customer.value.unpaid],
  ['已過期', customer.value.overdue],
  ['支票未兌現', customer.value.pending],
])
const columns = [
  { key: 'number', label: '銷貨單號', width: '164px', fixed: 'left', card: 'title' },
  { key: 'ship_date', label: '出貨日', width: '110px', card: 'meta' },
  { key: 'due_date', label: '付款期限', width: '110px', card: 'meta' },
  { key: 'overdue_days', label: '過期天數', width: '96px', align: 'right', card: 'side' },
  { key: 'order_number', label: '訂單', width: '164px' },
  { key: 'customer_po', label: '採購單號', minWidth: '120px' },
  { key: 'total', label: '應收', width: '122px', align: 'right' },
  { key: 'received', label: '已收', width: '122px', align: 'right' },
  { key: 'pending', label: '支票未兌現', width: '122px', align: 'right' },
  { key: 'unpaid', label: '未收', width: '122px', align: 'right', fixed: 'right', card: 'end' },
]

const statement = ref(null)
const printDialog = ref({ open: false, month: '', error: '' })
async function print() {
  const d = printDialog.value
  d.error = d.month ? '' : '要選結帳月份'
  if (!d.month) return
  const ok = await run(async () => { statement.value = await getStatement(customer.value.customer_id, d.month) })
  if (!ok) return
  d.open = false
  await nextTick()
  await openPrint(`對帳單 ${customer.value.customer_name} ${d.month}`, () => { statement.value = null })
}

await pageReady(loaded)
</script>

<template>
  <div class="space-y-4">
    <BaseBackHeader :title="customer ? `應收帳款 ${customer.customer_name}` : '應收帳款'" fallback="/receivables">
      <template v-if="customer" #actions>
        <Button size="sm" variant="outline" :disabled="busy" @click="printDialog = { open: true, month: today().slice(0, 7), error: '' }">列印對帳單</Button>
        <Button v-if="books" size="sm" :disabled="!customer.items.length" @click="router.push(`/receipts/new?customer=${customer.customer_id}`)">新增收款單</Button>
      </template>
    </BaseBackHeader>

    <BasePageLoading v-if="!customer" :failed="failed" />
    <template v-else>
      <section class="card-surface px-4 py-3 md:px-6" aria-label="這個客戶的應收">
        <dl class="flex flex-wrap gap-x-10 gap-y-3">
          <div v-for="[label, value] in sums" :key="label" class="flex min-w-28 flex-col">
            <dt class="text-sm font-bold text-muted-foreground">{{ label }}</dt>
            <dd class="text-xl font-bold tabular-nums md:text-2xl" :class="label === '已過期' && value && 'text-destructive'">{{ money(value) }}</dd>
          </div>
        </dl>
        <p v-if="customer.payment_terms" class="mt-2 text-sm text-muted-foreground">付款條件：{{ customer.payment_terms }}</p>
      </section>

      <BaseTitleCard title="還沒結清的銷貨單">
        <BaseTable :columns="columns" :data="customer.items" max-height="420px" empty-text="這個客戶沒有還沒收的帳款">
          <template #number="{ value }"><span class="font-medium tabular-nums">{{ value }}</span></template>
          <template #ship_date="{ value }"><span class="tabular-nums">{{ day(value) }}</span></template>
          <template #due_date="{ value }"><span class="tabular-nums">{{ day(value) }}</span></template>
          <template #overdue_days="{ value }"><span class="tabular-nums" :class="value ? 'text-destructive' : 'text-muted-foreground'">{{ value ? `${value} 天` : '-' }}</span></template>
          <template #order_number="{ value }"><span class="tabular-nums">{{ value }}</span></template>
          <template #total="{ value }"><span class="tabular-nums">{{ money(value) }}</span></template>
          <template #received="{ value }"><span class="tabular-nums">{{ money(value) }}</span></template>
          <template #pending="{ value }"><span class="tabular-nums" :class="!value && 'text-muted-foreground'">{{ value ? money(value) : '-' }}</span></template>
          <template #unpaid="{ value }"><span class="font-medium tabular-nums">{{ money(value) }}</span></template>
        </BaseTable>
      </BaseTitleCard>

      <BaseTitleCard title="收款紀錄">
        <ReceiptRows :rows="receipts" hide-customer empty-text="這個客戶還沒有收款" @changed="load" />
      </BaseTitleCard>
    </template>

    <BaseFormDialog v-model:open="printDialog.open" title="列印對帳單" confirm-text="列印" :loading="busy" width="460px" @confirm="print">
      <p class="mb-4 text-sm text-muted-foreground">列出這個客戶結帳日落在這個月的那一期出貨的銷貨單，和每一張的已收、未收。</p>
      <BaseFormGrid>
        <BaseFormItem label="結帳月份" required :error="printDialog.error"><MonthPicker v-model="printDialog.month" /></BaseFormItem>
      </BaseFormGrid>
    </BaseFormDialog>
    <StatementPrint v-if="statement" :statement="statement" />
  </div>
</template>
