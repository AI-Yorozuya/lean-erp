<script setup>
// 畫面：新增收款單
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { createReceipt, getReceivable } from '@/api'
import { Button } from '@/components/ui/button'
import { BaseBackHeader, BaseFormGrid, BaseFormItem, BaseInput, BasePageLoading, BaseSelect, BaseTable, BaseTextarea, BaseTitleCard } from '@/components/base'
import CustomerSelect from '@/components/CustomerSelect.vue'
import DatePicker from '@/components/DatePicker.vue'
import { useAction } from '@/composables/useAction'
import { errorText } from '@/lib/errors'
import { day, money, today } from '@/lib/format'
import { pageReady } from '@/lib/pageReady'
import { METHODS, SHORT_REASONS, isBoss } from '@/lib/receivable'
import { showFirstError } from '@/lib/scroll'

const route = useRoute()
const router = useRouter()
const { busy, run } = useAction()
const reasons = SHORT_REASONS.filter((r) => r.value !== 'BAD_DEBT' || isBoss())

const page = ref(null)
const customer = ref(null)
const failed = ref('')
const form = ref({ receive_date: today(), method: 'TRANSFER', amount: '', check_number: '', check_due_date: '', note: '' })
const lines = ref({})
const errors = ref({})

async function load() {
  const id = Number(route.query.customer)
  failed.value = ''
  customer.value = null
  if (!id) return
  try {
    const found = await getReceivable(id)
    lines.value = Object.fromEntries(found.items.map((n) => [n.id, { amount: '', short: '', reason: '' }]))
    customer.value = found
  } catch (err) {
    failed.value = errorText(err, '載入失敗，重新整理再試一次')
  }
}
const loaded = load()
watch(() => route.query.customer, () => route.name === 'receipt-new' && load())
const choose = (picked) => router.replace({ query: { customer: picked.id } })

const whole = (text) => {
  const raw = String(text ?? '').replaceAll(',', '').trim()
  if (!raw) return 0
  return /^\d{1,10}$/.test(raw) ? Number(raw) : null
}
const rows = computed(() => customer.value.items.map((n) => ({ ...n, amount: whole(lines.value[n.id].amount), short: whole(lines.value[n.id].short), reason: lines.value[n.id].reason })))
const allocated = computed(() => rows.value.reduce((sum, r) => sum + (r.amount ?? 0), 0))
const shorted = computed(() => rows.value.reduce((sum, r) => sum + (r.short ?? 0), 0))
const received = computed(() => whole(form.value.amount))
const left = computed(() => (received.value ?? 0) - allocated.value)

function fillOldest() {
  let rest = received.value ?? 0
  for (const n of customer.value.items) {
    const take = Math.min(rest, n.open - (whole(lines.value[n.id].short) ?? 0))
    lines.value[n.id].amount = take > 0 ? String(take) : ''
    rest -= Math.max(take, 0)
  }
}
function fillRow(n) {
  lines.value[n.id].amount = String(n.open - (whole(lines.value[n.id].short) ?? 0))
}
function shortRest(n) {
  const line = lines.value[n.id]
  line.short = String(n.open - (whole(line.amount) ?? 0))
  line.reason ||= reasons[0].value
}

const columns = [
  { key: 'number', label: '銷貨單號', width: '164px', fixed: 'left', card: 'title' },
  { key: 'ship_date', label: '出貨日', width: '104px', card: 'meta' },
  { key: 'overdue_days', label: '過期', width: '76px', align: 'right', card: 'side' },
  { key: 'total', label: '應收', width: '110px', align: 'right' },
  { key: 'received', label: '已收', width: '110px', align: 'right' },
  { key: 'open', label: '未收', width: '110px', align: 'right', card: 'end' },
  { key: 'amount', label: '這次沖帳', width: '176px', fixed: 'right', card: 'text' },
  { key: 'short', label: '少付結清', width: '250px', fixed: 'right', card: 'text' },
]

function check() {
  const e = {}
  const wrong = {}
  const f = form.value
  if (!f.receive_date) e.receive_date = '要選收款日'
  if (received.value === null) e.amount = '收款金額要是整數'
  if (f.method === 'CHECK' && !f.check_number.trim()) e.check_number = '支票要填票號'
  if (f.method === 'CHECK' && !f.check_due_date) e.check_due_date = '支票要選到期日'
  for (const r of rows.value) {
    if (r.amount === null || r.short === null) wrong[r.id] = '金額要是整數'
    else if (r.amount + r.short > r.open) wrong[r.id] = `只剩 ${money(r.open)} 還沒收`
    else if (r.short > 0 && !r.reason) wrong[r.id] = '少付要選原因'
  }
  if (Object.keys(wrong).length) e.rows = wrong
  else if (allocated.value + shorted.value === 0) e.items = '至少要沖一張銷貨單'
  else if (!e.amount && left.value !== 0) e.items = `收款 ${money(received.value)} 要等於沖帳合計 ${money(allocated.value)}`
  errors.value = e
  const ok = !Object.keys(e).length
  if (!ok) showFirstError(page.value)
  return ok
}
const payload = () => {
  const f = form.value
  return {
    customer_id: customer.value.customer_id,
    receive_date: f.receive_date,
    method: f.method,
    amount: received.value,
    ...(f.method === 'CHECK' ? { check_number: f.check_number.trim(), check_due_date: f.check_due_date } : {}),
    note: f.note.trim(),
    allocations: rows.value
      .filter((r) => r.amount + r.short > 0)
      .map((r) => ({ delivery_note_id: r.id, amount: r.amount, ...(r.short > 0 ? { short_amount: r.short, short_reason: r.reason } : {}) })),
  }
}
async function save() {
  if (!check()) return
  const ok = await run(() => createReceipt(payload()), '已新增收款單')
  if (ok) router.replace(`/receivables/${customer.value.customer_id}`)
}

await pageReady(loaded)
</script>

<template>
  <div ref="page" class="space-y-4">
    <BaseBackHeader :title="customer ? `新增收款單 ${customer.customer_name}` : '新增收款單'" fallback="/receipts">
      <template v-if="customer" #actions><Button size="sm" :disabled="busy" @click="save">儲存</Button></template>
    </BaseBackHeader>

    <BaseTitleCard v-if="!route.query.customer" title="客戶">
      <p class="mb-3 text-sm text-muted-foreground">先選是哪個客戶付的錢，再選要沖哪幾張銷貨單。</p>
      <div class="max-w-sm"><CustomerSelect @select="choose" /></div>
    </BaseTitleCard>
    <BasePageLoading v-else-if="!customer" :failed="failed" />
    <template v-else>
      <BaseTitleCard title="收款">
        <BaseFormGrid :columns="3" label-width="84px">
          <BaseFormItem label="收款日" required :error="errors.receive_date"><DatePicker v-model="form.receive_date" /></BaseFormItem>
          <BaseFormItem label="收款金額" required :error="errors.amount">
            <BaseInput v-model="form.amount" inputmode="numeric" autocomplete="off" maxlength="12" aria-label="收款金額" :error="!!errors.amount" />
          </BaseFormItem>
          <BaseFormItem label="收款方式"><BaseSelect v-model="form.method" :options="METHODS" aria-label="收款方式" /></BaseFormItem>
          <template v-if="form.method === 'CHECK'">
            <BaseFormItem label="票號" required :error="errors.check_number"><BaseInput v-model="form.check_number" autocomplete="off" maxlength="30" aria-label="票號" :error="!!errors.check_number" /></BaseFormItem>
            <BaseFormItem label="到期日" required :error="errors.check_due_date"><DatePicker v-model="form.check_due_date" /></BaseFormItem>
          </template>
          <BaseFormItem label="備註" :span="3"><BaseTextarea v-model="form.note" :rows="2" maxlength="500" /></BaseFormItem>
        </BaseFormGrid>
        <p v-if="form.method === 'CHECK'" class="mt-3 text-sm text-muted-foreground">支票要到「收款單」按兌現，才算已收。</p>
      </BaseTitleCard>

      <BaseTitleCard title="還沒結清的銷貨單">
        <div class="mb-3 flex items-center gap-3">
          <Button size="sm" variant="outline" :disabled="!received" @click="fillOldest">從最舊的開始沖</Button>
          <span class="text-sm text-muted-foreground">先填收款金額，再按這一顆，或自己一張一張填。</span>
        </div>
        <BaseTable grid max-height="520px" :columns="columns" :data="customer.items" empty-text="這個客戶沒有還沒收的帳款">
          <template #number="{ value }"><span class="font-medium tabular-nums">{{ value }}</span></template>
          <template #ship_date="{ value }"><span class="tabular-nums">{{ day(value) }}</span></template>
          <template #overdue_days="{ value }"><span class="tabular-nums" :class="value ? 'text-destructive' : 'text-muted-foreground'">{{ value ? `${value} 天` : '-' }}</span></template>
          <template #total="{ value }"><span class="tabular-nums">{{ money(value) }}</span></template>
          <template #received="{ row }"><span class="tabular-nums">{{ money(row.received + row.short) }}</span></template>
          <template #open="{ value }"><span class="font-medium tabular-nums">{{ money(value) }}</span></template>
          <template #amount="{ row }">
            <div class="flex items-center gap-2">
              <BaseInput v-model="lines[row.id].amount" compact inputmode="numeric" autocomplete="off" maxlength="12" placeholder="這次沖帳" :aria-label="`${row.number} 這次沖帳`" :error="!!errors.rows?.[row.id]" />
              <Button size="sm" variant="outline" class="min-w-14 shrink-0" :aria-label="`${row.number} 沖全部`" @click="fillRow(row)">全部</Button>
            </div>
          </template>
          <template #short="{ row }">
            <div class="flex items-center gap-2">
              <BaseInput v-model="lines[row.id].short" compact inputmode="numeric" autocomplete="off" maxlength="12" class="w-24 shrink-0" placeholder="少付" :aria-label="`${row.number} 少付結清`" :error="!!errors.rows?.[row.id]" />
              <BaseSelect v-model="lines[row.id].reason" :options="reasons" placeholder="原因" clear-to="" class="min-w-0 flex-1" :aria-label="`${row.number} 少付原因`" />
              <Button size="sm" variant="outline" class="min-w-14 shrink-0" :aria-label="`${row.number} 剩下的結清`" @click="shortRest(row)">剩下</Button>
            </div>
          </template>
        </BaseTable>
        <ul v-if="errors.items || errors.rows" class="mt-2 text-xs text-destructive" role="alert">
          <li v-if="errors.items">{{ errors.items }}</li>
          <template v-for="row in customer.items" :key="row.id"><li v-if="errors.rows?.[row.id]">{{ row.number }} {{ errors.rows[row.id] }}</li></template>
        </ul>
        <dl class="mt-4 flex flex-wrap justify-end gap-x-10 gap-y-2 border-t pt-4 text-sm" aria-label="沖帳合計">
          <div class="flex items-baseline gap-2"><dt>收款金額</dt><dd class="text-base font-bold tabular-nums">{{ money(received ?? 0) }}</dd></div>
          <div class="flex items-baseline gap-2"><dt>沖帳合計</dt><dd class="text-base font-bold tabular-nums">{{ money(allocated) }}</dd></div>
          <div class="flex items-baseline gap-2"><dt>還沒沖的</dt><dd class="text-base font-bold tabular-nums" :class="left !== 0 && 'text-destructive'">{{ money(left) }}</dd></div>
          <div v-if="shorted" class="flex items-baseline gap-2"><dt>少付結清</dt><dd class="text-base font-bold tabular-nums">{{ money(shorted) }}</dd></div>
        </dl>
      </BaseTitleCard>
    </template>
  </div>
</template>
