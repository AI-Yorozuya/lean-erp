<script setup>
// 畫面：對帳單列表
import { computed, nextTick, ref } from 'vue'
import { Printer } from '@lucide/vue'
import { listStatements } from '@/api'
import { Button } from '@/components/ui/button'
import { BaseCheckbox, BasePageCard, BasePageTitle, BaseTable } from '@/components/base'
import MonthPicker from '@/components/MonthPicker.vue'
import StatementPrint from '@/components/StatementPrint.vue'
import { errorText } from '@/lib/errors'
import { day, money, today } from '@/lib/format'
import { pageReady } from '@/lib/pageReady'
import { openPrint } from '@/lib/print'
import { monthText } from '@/lib/receivable'

const month = ref(today().slice(0, 7))
const rows = ref([])
const picked = ref({})
const loading = ref(false)
const failed = ref('')
const printing = ref([])

async function load() {
  loading.value = true
  failed.value = ''
  try {
    const found = await listStatements(month.value)
    rows.value = found.map((s) => ({ ...s, id: s.customer_id, notes: s.items.length, total: s.sums.total, paid: s.sums.received + s.sums.short, unpaid: s.sums.unpaid }))
    picked.value = Object.fromEntries(rows.value.map((r) => [r.id, true]))
  } catch (err) {
    rows.value = []
    failed.value = errorText(err, '載入失敗，重新整理再試一次')
  } finally {
    loading.value = false
  }
}
const loaded = load()
function changeMonth(value) {
  month.value = value
  load()
}

const chosen = computed(() => rows.value.filter((r) => picked.value[r.id]))
const all = computed(() => rows.value.length > 0 && chosen.value.length === rows.value.length)
const toggleAll = (on) => (picked.value = Object.fromEntries(rows.value.map((r) => [r.id, on])))

async function print(list) {
  printing.value = list
  await nextTick()
  const name = list.length === 1 ? list[0].customer_name : `${list.length} 份`
  await openPrint(`對帳單 ${name} ${month.value}`, () => { printing.value = [] })
}

const columns = [
  { key: 'pick', label: '列印', width: '64px', align: 'center', fixed: 'left', card: 'lead' },
  { key: 'customer_name', label: '客戶', minWidth: '180px', fixed: 'left', card: 'title' },
  { key: 'period', label: '期間', width: '230px', card: 'meta' },
  { key: 'notes', label: '銷貨單', width: '84px', align: 'right', card: 'meta' },
  { key: 'total', label: '本期金額', width: '122px', align: 'right' },
  { key: 'paid', label: '已收', width: '122px', align: 'right' },
  { key: 'unpaid', label: '本期未收', width: '122px', align: 'right' },
  { key: 'due_date', label: '付款期限', width: '110px' },
  { key: 'actions', label: '操作', width: '96px', align: 'center', fixed: 'right' },
]

await pageReady(loaded)
</script>

<template>
  <div>
    <BasePageTitle title="對帳單" />

    <BasePageCard class="pb-[13px]">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div class="flex items-center gap-2 text-sm"><span class="font-bold">結帳月份</span><MonthPicker :model-value="month" @update:model-value="changeMonth" /></div>
          <BaseCheckbox :model-value="all" :disabled="!rows.length" label="全選" @change="toggleAll" />
        </div>
        <Button class="h-control shrink-0 max-md:grow" :disabled="!chosen.length" @click="print(chosen)"><Printer class="size-4" />列印 {{ chosen.length }} 份</Button>
      </div>
      <p class="mb-3 text-sm text-muted-foreground">列出結帳日落在 {{ monthText(month) }} 的那一期有出貨的客戶，一個客戶印一份。</p>

      <BaseTable :columns="columns" :data="rows" :loading="loading" auto-height :empty-text="failed || '這個月沒有客戶出貨'">
        <template #pick="{ row }"><BaseCheckbox v-model="picked[row.id]" :aria-label="`列印 ${row.customer_name}`" /></template>
        <template #customer_name="{ value }"><span class="font-medium">{{ value }}</span></template>
        <template #period="{ row }"><span class="whitespace-nowrap tabular-nums">{{ day(row.from) }} 到 {{ day(row.to) }}</span></template>
        <template #notes="{ value }"><span class="tabular-nums">{{ value }} 張</span></template>
        <template #total="{ value }"><span class="tabular-nums">{{ money(value) }}</span></template>
        <template #paid="{ value }"><span class="tabular-nums">{{ money(value) }}</span></template>
        <template #unpaid="{ value }"><span class="font-medium tabular-nums">{{ money(value) }}</span></template>
        <template #due_date="{ row }"><span class="tabular-nums">{{ day(row.due_date) || '-' }}</span></template>
        <template #actions="{ row }"><Button size="sm" variant="outline" class="min-w-17" @click="print([row])">列印</Button></template>
      </BaseTable>
    </BasePageCard>

    <StatementPrint v-for="statement in printing" :key="statement.customer_id" :statement="statement" />
  </div>
</template>
