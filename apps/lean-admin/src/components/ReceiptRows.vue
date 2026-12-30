<script setup>
import { computed, ref } from 'vue'
import { cancelReceipt, cashReceipt, getReceipt } from '@/api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { BaseTable, BaseFormDialog, BaseFormGrid, BaseFormItem, BaseInput } from '@/components/base'
import DatePicker from '@/components/DatePicker.vue'
import { useAction } from '@/composables/useAction'
import { day, money, today } from '@/lib/format'
import { RECEIPT_VARIANT, canBook } from '@/lib/receivable'

const props = defineProps({
  rows: { type: Array, required: true },
  loading: Boolean,
  emptyText: { type: String, default: '還沒有收款' },
  hideCustomer: Boolean,
  autoHeight: Boolean,
})
const emit = defineEmits(['changed'])
const books = canBook()
const { busy, run } = useAction()

const columns = computed(() => [
  { key: 'number', label: '單號', width: '164px', fixed: 'left', card: 'title' },
  { key: 'status_label', label: '狀態', width: '84px', card: 'side' },
  { key: 'receive_date', label: '收款日', width: '110px', card: 'meta' },
  ...(props.hideCustomer ? [] : [{ key: 'customer_name', label: '客戶', minWidth: '160px', card: 'text' }]),
  { key: 'method_label', label: '方式', width: '70px', card: 'meta' },
  { key: 'amount', label: '金額', width: '122px', align: 'right', card: 'end' },
  { key: 'short_amount', label: '少付結清', width: '96px', align: 'right' },
  { key: 'notes_text', label: '沖的銷貨單', minWidth: '170px', card: 'meta' },
  { key: 'check', label: '票號、到期日', width: '170px' },
  { key: 'staff_name', label: '登記人員', width: '90px' },
  ...(books ? [{ key: 'actions', label: '操作', width: '150px', align: 'center', fixed: 'right' }] : []),
])

const detail = ref({ open: false, receipt: null })
async function show(row) {
  await run(async () => { detail.value = { open: true, receipt: await getReceipt(row.id) } })
}
const info = computed(() => {
  const r = detail.value.receipt
  if (!r) return []
  return [
    ['客戶', r.customer_name], ['收款日', day(r.receive_date)], ['方式', r.method_label], ['金額', money(r.amount)],
    ...(r.method === 'CHECK' ? [['票號', r.check_number], ['到期日', day(r.check_due_date)], ['兌現日', day(r.cashed_date) || '還沒兌現']] : []),
    ['登記人員', r.staff_name], ...(r.note ? [['備註', r.note]] : []), ...(r.cancel_reason ? [['作廢原因', r.cancel_reason]] : []),
  ]
})

const cashDialog = ref({ open: false, row: null, date: '', error: '' })
async function cash() {
  const d = cashDialog.value
  d.error = d.date ? '' : '要選兌現日'
  if (!d.date) return
  if (await run(() => cashReceipt(d.row.id, d.date), '已兌現')) {
    d.open = false
    emit('changed')
  }
}
const cancelDialog = ref({ open: false, row: null, reason: '', error: '' })
async function cancel() {
  const d = cancelDialog.value
  const reason = d.reason.trim()
  d.error = reason ? '' : '作廢要填原因'
  if (!reason) return
  if (await run(() => cancelReceipt(d.row.id, reason), '已作廢')) {
    d.open = false
    emit('changed')
  }
}
</script>

<template>
  <div>
    <BaseTable :columns="columns" :data="rows" :loading="loading" :empty-text="emptyText" row-click :auto-height="autoHeight" :row-muted="(row) => row.status === 'CANCELLED'" @row-click="show">
      <template #number="{ value }"><span class="font-medium tabular-nums">{{ value }}</span></template>
      <template #status_label="{ value }"><Badge :variant="RECEIPT_VARIANT[value]">{{ value }}</Badge></template>
      <template #receive_date="{ value }"><span class="tabular-nums">{{ day(value) }}</span></template>
      <template #amount="{ value }"><span class="tabular-nums">{{ money(value) }}</span></template>
      <template #short_amount="{ value }"><span class="tabular-nums" :class="!value && 'text-muted-foreground'">{{ value ? money(value) : '-' }}</span></template>
      <template #notes_text="{ value }"><span class="tabular-nums">{{ value }}</span></template>
      <template #check="{ row }"><span class="tabular-nums">{{ row.check_number ? `${row.check_number}，${day(row.check_due_date)}` : '-' }}</span></template>
      <template #actions="{ row }">
        <div class="flex justify-center gap-2">
          <Button v-if="row.status_label === '未兌現'" size="sm" variant="outline" class="min-w-14" @click.stop="cashDialog = { open: true, row, date: today(), error: '' }">兌現</Button>
          <Button v-if="row.status !== 'CANCELLED'" size="sm" variant="outline" class="min-w-14" @click.stop="cancelDialog = { open: true, row, reason: '', error: '' }">作廢</Button>
        </div>
      </template>
    </BaseTable>

    <BaseFormDialog v-model:open="detail.open" :title="`收款 ${detail.receipt?.number ?? ''}`" hide-confirm cancel-text="關閉" width="560px">
      <template v-if="detail.receipt">
        <dl class="mb-4 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 text-sm">
          <template v-for="[label, value] in info" :key="label"><dt class="text-muted-foreground">{{ label }}</dt><dd class="tabular-nums">{{ value }}</dd></template>
        </dl>
        <table class="w-full text-sm" aria-label="沖帳明細">
          <thead><tr class="border-b text-left text-muted-foreground"><th class="py-1.5 font-medium">銷貨單</th><th class="font-medium">出貨日</th><th class="text-right font-medium">沖帳</th><th class="text-right font-medium">少付結清</th></tr></thead>
          <tbody>
            <tr v-for="a in detail.receipt.allocations" :key="a.delivery_note_id" class="border-b last:border-0">
              <td class="py-1.5 tabular-nums">{{ a.delivery_note_number }}</td><td class="tabular-nums">{{ day(a.ship_date) }}</td>
              <td class="text-right tabular-nums">{{ money(a.amount) }}</td>
              <td class="text-right tabular-nums">{{ a.short_amount ? `${money(a.short_amount)}（${a.short_reason_label}）` : '-' }}</td>
            </tr>
          </tbody>
        </table>
      </template>
    </BaseFormDialog>

    <BaseFormDialog v-model:open="cashDialog.open" title="支票兌現" confirm-text="兌現" :loading="busy" width="460px" @confirm="cash">
      <p class="mb-4 text-sm text-muted-foreground">{{ cashDialog.row?.number }}，票號 {{ cashDialog.row?.check_number }}，{{ money(cashDialog.row?.amount) }}。兌現後才算已收。</p>
      <BaseFormGrid>
        <BaseFormItem label="兌現日" required :error="cashDialog.error"><DatePicker v-model="cashDialog.date" /></BaseFormItem>
      </BaseFormGrid>
    </BaseFormDialog>

    <BaseFormDialog v-model:open="cancelDialog.open" title="作廢收款" confirm-text="作廢" cancel-text="關閉" confirm-variant="danger" :loading="busy" width="460px" @confirm="cancel">
      <p class="mb-4 text-sm text-muted-foreground">作廢後不能復原，沖掉的銷貨單會回到未收。支票退票也是作廢這一筆。</p>
      <BaseFormGrid>
        <BaseFormItem label="作廢原因" required :error="cancelDialog.error">
          <BaseInput v-model="cancelDialog.reason" maxlength="200" autocomplete="off" placeholder="例：退票、金額打錯" :error="!!cancelDialog.error" />
        </BaseFormItem>
      </BaseFormGrid>
    </BaseFormDialog>
  </div>
</template>
