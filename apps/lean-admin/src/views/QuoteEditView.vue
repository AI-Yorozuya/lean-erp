<script setup>
// 畫面：報價單編輯、報價單異動紀錄、報價單作廢對話框、印出來的報價單
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Copy, Pencil, Plus, Trash2 } from '@lucide/vue'
import { getQuote, createQuote, updateQuote, deleteQuote, moveQuote, cancelQuote, printQuote, listQuoteHistory, compareQuote, getQuoteSettings } from '@/api'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  BaseBackHeader, BaseTabs, BaseTitleCard, BaseFormGrid, BaseFormItem, BaseInput, BaseTextarea, BaseSelect, BaseConfirmDialog, BaseFormDialog, BaseTable,
} from '@/components/base'
import CustomerSelect from '@/components/CustomerSelect.vue'
import DatePicker from '@/components/DatePicker.vue'
import HistoryTable from '@/components/HistoryTable.vue'
import QuoteCompareDialog from '@/components/QuoteCompareDialog.vue'
import QuoteItemDialog from '@/components/QuoteItemDialog.vue'
import QuotePrint from '@/components/QuotePrint.vue'
import { money, today } from '@/lib/format'
import { CAI_DEFAULT, lineOf, measureText, perText, perUnit, sizeText } from '@/lib/pricing'
import { STATUS_VARIANT, price, totalsOf } from '@/lib/quote'
import { itemErrors, itemForm, itemPayload } from '@/lib/quoteItem'
import { openPrint } from '@/lib/print'
import { toast } from '@/lib/toast'

const TAX = [
  { value: false, label: '未稅，另加 5%' },
  { value: true, label: '含稅' },
]
const route = useRoute()
const router = useRouter()

const blankForm = () => ({
  customer_id: null, customer_name: '', quote_date: today(), valid_until: '', delivery: '', payment_terms: '', note: '', tax_included: false, cai_mm2: CAI_DEFAULT, items: [],
})

const quote = ref(null)
const form = ref(blankForm())
const saved = ref('')
const errors = ref({})
const history = ref([])
const tabs = computed(() => [
  { key: 'detail', label: '報價明細' },
  ...(quote.value ? [{ key: 'history', label: '異動紀錄' }] : []),
])
const tab = ref('detail')
const compareDialog = ref({ open: false, busy: false, result: null })
const loading = ref(false)
const failed = ref('')
const busy = ref(false)

const payload = computed(() => {
  const f = form.value
  return {
    customer_id: f.customer_id ?? 0,
    quote_date: f.quote_date,
    valid_until: f.valid_until,
    delivery: f.delivery.trim(),
    payment_terms: f.payment_terms.trim(),
    note: f.note.trim(),
    tax_included: f.tax_included,
    items: f.items.map(itemPayload),
  }
})
const editable = computed(() => !quote.value || quote.value.status === 'DRAFT')
const dirty = computed(() => editable.value && JSON.stringify(payload.value) !== saved.value)
const lines = computed(() => payload.value.items.map((i) => lineOf(i, form.value.cai_mm2)))
const totals = computed(() => totalsOf(lines.value, form.value.tax_included))
const status = computed(() => quote.value?.status)

function show(q) {
  quote.value = q
  form.value = {
    ...q,
    items: q.items.map(itemForm),
  }
  saved.value = JSON.stringify(payload.value)
  errors.value = {}
}
async function loadHistory(id) {
  try {
    history.value = await listQuoteHistory(id)
  } catch {
    history.value = []
    toast('異動紀錄載入失敗，重新整理再試一次')
  }
}
async function compare(ids) {
  compareDialog.value.busy = true
  try {
    compareDialog.value = { open: true, busy: false, result: await compareQuote(quote.value.id, ids) }
  } catch {
    compareDialog.value.busy = false
    toast('版本比對載入失敗，再試一次')
  }
}

let filledTerms = ''
let seq = 0
watch(
  () => route.fullPath,
  async () => {
    if (!['quote-new', 'quote'].includes(route.name)) return
    const id = route.params.id
    if (id && String(quote.value?.id) === id) return
    const mine = ++seq
    failed.value = ''
    history.value = []
    tab.value = 'detail'
    if (!id) {
      quote.value = null
      filledTerms = ''
      form.value = blankForm()
      saved.value = JSON.stringify(payload.value)
      errors.value = {}
      try {
        const { cai_mm2 } = await getQuoteSettings()
        if (mine === seq) form.value.cai_mm2 = cai_mm2
      } catch {
        if (mine === seq) failed.value = '載入失敗，重新整理再試一次'
      }
      return
    }
    loading.value = true
    try {
      const found = await getQuote(id)
      if (mine !== seq) return
      show(found)
      loadHistory(found.id)
    } catch (err) {
      if (mine === seq) failed.value = err.response?.data?.detail || '載入失敗，重新整理再試一次'
    } finally {
      if (mine === seq) loading.value = false
    }
  },
  { immediate: true },
)

function check() {
  const e = {}
  const p = payload.value
  if (!p.customer_id) e.customer = '要選客戶'
  if (p.valid_until && p.valid_until < p.quote_date) e.valid_until = '有效期不能早於報價日'
  if (!p.items.length) e.items = '至少要有一個品項'
  if (rowErrors.value.some((row) => Object.keys(row).length)) e.rows = true
  errors.value = e
  const ok = !Object.keys(e).length
  if (!ok) tab.value = 'detail'
  return ok
}
async function run(action, message) {
  if (busy.value) return false
  busy.value = true
  try {
    await action()
    if (message) toast(message, 'success', 2500)
    return true
  } catch (err) {
    toast(err.response?.data?.detail || '沒有成功，稍後再試一次')
    return false
  } finally {
    busy.value = false
  }
}
async function persist() {
  const id = quote.value?.id
  show(id ? await updateQuote(id, payload.value) : await createQuote(payload.value))
  if (!id) await router.replace(`/quotes/${quote.value.id}`)
  loadHistory(quote.value.id)
}
function save() {
  if (check()) run(persist, '已儲存')
}
const move = (action, message) =>
  run(async () => {
    show(await moveQuote(quote.value.id, action))
    loadHistory(quote.value.id)
  }, message)

function pickCustomer({ id, name, payment_terms }) {
  Object.assign(form.value, { customer_id: id, customer_name: name })
  if (form.value.payment_terms.trim() && form.value.payment_terms !== filledTerms) return
  form.value.payment_terms = payment_terms
  filledTerms = payment_terms
}
const columns = computed(() => [
  { key: 'no', label: '#', width: '40px' },
  { key: 'name', label: '品名', minWidth: '99px', grow: true },
  { key: 'spec', label: '規格', minWidth: '99px', grow: true },
  { key: 'size', label: '尺寸', width: '114px' },
  { key: 'measure', label: '計量', width: '84px', align: 'right' },
  { key: 'rate', label: '計價', width: '114px', align: 'right' },
  { key: 'piece', label: '單價', width: '96px', align: 'right' },
  { key: 'quantity', label: '數量', width: '70px', align: 'right' },
  { key: 'unit', label: '單位', width: '48px', align: 'center' },
  { key: 'amount', label: '金額', width: '100px', align: 'right' },
  ...(editable.value ? [{ key: 'actions', label: '操作', width: '94px', align: 'center' }] : []),
])
const rowErrors = computed(() => payload.value.items.map(itemErrors))
const wrongRows = computed(() => (errors.value.rows ? rowErrors.value.flatMap((e, i) => Object.values(e).map((text) => `第 ${i + 1} 項的${text}`)) : []))
const rows = computed(() =>
  payload.value.items.map((item, i) => ({
    ...item,
    size: sizeText(item),
    measure: measureText(item, lines.value[i]),
    piece_cents: lines.value[i]?.piece_cents,
    amount: lines.value[i]?.amount,
  })),
)
const itemDialog = ref({ open: false, index: null, item: null, copying: false, added: false })
function openItem(index = null, copying = false) {
  itemDialog.value = { open: true, index: copying ? null : index, item: form.value.items[index] ?? null, copying, added: false }
}
const itemTable = ref(null)
function saveItem(item) {
  const { index } = itemDialog.value
  delete errors.value.items
  if (index !== null) {
    form.value.items[index] = item
    return
  }
  form.value.items.push(item)
  itemDialog.value.added = true
}
function showAdded(event) {
  if (!itemDialog.value.added) return
  const list = itemTable.value.$el.querySelector('.table-scroll')
  if (itemDialog.value.copying) {
    event.preventDefault()
    list.querySelector('tr:last-child [title="複製"]').focus({ preventScroll: true })
  }
  list.scrollTop = list.scrollHeight
}

const paper = ref(null)
async function print() {
  if (dirty.value && !check()) return
  const ok = await run(async () => {
    if (dirty.value) await persist()
    const printed = await printQuote(quote.value.id)
    show(printed.quote)
    loadHistory(printed.quote.id)
    paper.value = printed
  })
  if (!ok) return
  await nextTick()
  await openPrint(`報價單 ${quote.value.number}`, () => { paper.value = null })
}

const confirm = ref('')
function askSend() {
  if (check()) confirm.value = 'send'
}
async function send() {
  const ok = await run(async () => {
    if (dirty.value) await persist()
    show(await moveQuote(quote.value.id, 'send'))
    loadHistory(quote.value.id)
  }, '已送出')
  if (ok) confirm.value = ''
}
async function remove() {
  const ok = await run(() => deleteQuote(quote.value.id), '已刪除')
  if (!ok) return
  confirm.value = ''
  router.replace('/quotes')
}

const cancelDialog = ref({ open: false, reason: '', error: '' })
async function cancel() {
  const reason = cancelDialog.value.reason.trim()
  cancelDialog.value.error = reason ? '' : '作廢要填原因'
  if (!reason) return
  const ok = await run(async () => {
    show(await cancelQuote(quote.value.id, reason))
    loadHistory(quote.value.id)
  }, '已作廢')
  if (ok) cancelDialog.value.open = false
}
</script>

<template>
  <div class="space-y-4">
    <BaseBackHeader :title="quote ? `報價單 ${quote.number}` : '新增報價單'" fallback="/quotes">
      <Badge v-if="quote" :variant="STATUS_VARIANT[status]">{{ quote.status_label }}</Badge>
      <span v-if="quote && dirty" class="text-sm text-muted-foreground">有改動還沒儲存</span>
      <div v-if="!loading && !failed" class="ml-auto flex flex-wrap items-center gap-2">
        <Button v-if="status === 'DRAFT' && !quote.printed" size="sm" variant="outline" class="text-destructive" :disabled="busy" @click="confirm = 'delete'">刪除</Button>
        <Button
          v-if="quote && status !== 'CANCELLED'"
          size="sm"
          variant="outline"
          :disabled="busy"
          @click="cancelDialog = { open: true, reason: '', error: '' }"
        >
          作廢
        </Button>
        <Button v-if="quote && status !== 'CANCELLED'" size="sm" variant="outline" :disabled="busy" @click="print">列印</Button>
        <Button v-if="status === 'SENT' || status === 'WON'" size="sm" variant="outline" :disabled="busy" @click="move('lose', '改成未成交了')">未成交</Button>
        <Button v-if="status === 'SENT' || status === 'LOST'" size="sm" :disabled="busy" @click="move('win', '改成成交了')">成交</Button>
        <Button v-if="status === 'DRAFT'" size="sm" variant="outline" :disabled="busy" @click="askSend">送出</Button>
        <Button v-if="editable" size="sm" :disabled="busy || (!!quote && !dirty)" @click="save">儲存</Button>
      </div>
    </BaseBackHeader>

    <p v-if="loading || failed" class="py-12 text-center text-sm text-muted-foreground">{{ failed || '載入中...' }}</p>
    <template v-else>
      <BaseTitleCard v-if="status === 'CANCELLED'" title="作廢原因"><p class="text-sm">{{ quote.cancel_reason }}</p></BaseTitleCard>

      <div class="surface">
        <BaseTabs v-model="tab" :tabs="tabs" aria-label="報價單內容" />
        <div v-if="tab === 'history'" class="p-card"><HistoryTable :logs="history" doc-name="報價單" :comparing="compareDialog.busy" @compare="compare" /></div>
        <div v-else class="sections">
          <BaseTitleCard title="基本資料">
            <BaseFormGrid :columns="3">
              <BaseFormItem label="客戶" required :error="errors.customer">
                <CustomerSelect
                  :name="form.customer_name"
                  :disabled="!editable"
                  :error="!!errors.customer"
                  @select="pickCustomer"
                />
              </BaseFormItem>
              <BaseFormItem label="報價日" required><DatePicker v-model="form.quote_date" :disabled="!editable" /></BaseFormItem>
              <BaseFormItem label="有效期" :error="errors.valid_until">
                <DatePicker v-model="form.valid_until" placeholder="可以空著" :min="form.quote_date" :disabled="!editable" />
              </BaseFormItem>
              <BaseFormItem label="交期"><BaseInput v-model="form.delivery" placeholder="例：下單後 30 天" maxlength="100" autocomplete="off" :disabled="!editable" /></BaseFormItem>
              <BaseFormItem label="付款條件"><BaseInput v-model="form.payment_terms" placeholder="例：月結 30 天" maxlength="100" autocomplete="off" :disabled="!editable" /></BaseFormItem>
              <BaseFormItem label="單價"><BaseSelect v-model="form.tax_included" :options="TAX" :disabled="!editable" /></BaseFormItem>
            </BaseFormGrid>
          </BaseTitleCard>
          <BaseTitleCard title="品項">
            <div v-if="editable" class="-mt-1.5 mb-3 flex justify-end">
              <Button variant="outline" size="sm" :disabled="form.items.length >= 100" @click="openItem()"><Plus class="size-4" />新增品項</Button>
            </div>
            <BaseTable ref="itemTable" class="item-table" max-height="490px" :columns="columns" :data="rows">
              <template #empty><span :class="{ 'text-destructive': errors.items }">{{ errors.items || '還沒有品項，按「新增品項」' }}</span></template>
              <template #no="{ index }"><span class="text-muted-foreground tabular-nums">{{ index + 1 }}</span></template>
              <template #name="{ value }"><span class="font-medium">{{ value }}</span></template>
              <template #size="{ value }"><span class="whitespace-nowrap tabular-nums">{{ value || '-' }}</span></template>
              <template #measure="{ value }"><span class="whitespace-nowrap tabular-nums">{{ value || '-' }}</span></template>
              <template #rate="{ row, index }">
                <BaseInput v-if="editable && perUnit(row.pricing)" v-model="form.items[index].unit_price" class="cell-input" :aria-label="`第 ${index + 1} 項計價`" inputmode="decimal" autocomplete="off" :error="!!rowErrors[index]?.unit_price"><template #append>{{ perUnit(row.pricing) }}</template></BaseInput>
                <BaseInput v-else-if="editable" class="cell-input" model-value="-" :aria-label="`第 ${index + 1} 項計價`" disabled />
                <span v-else-if="perUnit(row.pricing)" class="tabular-nums">{{ price(row.unit_price_cents) }}<span class="text-muted-foreground">{{ perText(row.pricing) }}</span></span>
                <span v-else>-</span>
              </template>
              <template #piece="{ row, index }">
                <BaseInput v-if="editable && perUnit(row.pricing)" class="cell-input" :model-value="row.piece_cents === undefined ? '-' : price(row.piece_cents)" :aria-label="`第 ${index + 1} 項單價`" disabled />
                <BaseInput v-else-if="editable" v-model="form.items[index].unit_price" class="cell-input" :aria-label="`第 ${index + 1} 項單價`" inputmode="decimal" autocomplete="off" :error="!!rowErrors[index]?.unit_price" />
                <span v-else class="tabular-nums">{{ row.piece_cents === undefined ? '-' : `$${price(row.piece_cents)}` }}</span>
              </template>
              <template #quantity="{ row, index }">
                <BaseInput v-if="editable" v-model="form.items[index].quantity" class="cell-input" :aria-label="`第 ${index + 1} 項數量`" inputmode="decimal" autocomplete="off" :error="!!rowErrors[index]?.quantity" />
                <span v-else class="tabular-nums">{{ (row.quantity_hundredths / 100).toLocaleString('zh-TW') }}</span>
              </template>
              <template #amount="{ value }"><span class="tabular-nums">{{ money(value) || '-' }}</span></template>
              <template #actions="{ index }">
                <div class="-mx-2 flex items-center justify-center">
                  <Button variant="ghost" size="icon" class="size-7.5" title="編輯" :aria-label="`編輯第 ${index + 1} 項`" @click="openItem(index)"><Pencil class="size-4" /></Button>
                  <Button variant="ghost" size="icon" class="size-7.5" title="複製" :aria-label="`複製第 ${index + 1} 項`" :disabled="form.items.length >= 100" @click="openItem(index, true)"><Copy class="size-4" /></Button>
                  <Button variant="ghost" size="icon" class="size-7.5 text-destructive" title="刪除" :aria-label="`移除第 ${index + 1} 項`" @click="form.items.splice(index, 1)"><Trash2 class="size-4" /></Button>
                </div>
              </template>
            </BaseTable>
            <ul v-if="wrongRows.length" class="mt-2 text-xs text-destructive" role="alert"><li v-for="text in wrongRows" :key="text">{{ text }}</li></ul>
            <div class="-mx-[var(--spacing-card)] mt-5 -mb-5 grid border-t border-border sm:grid-cols-[1fr_360px]">
              <label v-if="editable" class="flex items-center px-[var(--spacing-card)] py-3.5 text-sm">
                <span class="shrink-0 pr-3">備註</span>
                <BaseTextarea v-model="form.note" aria-label="備註" class="h-full min-w-0 flex-1 resize-none" :rows="3" maxlength="500" placeholder="例：不含安裝、運費另計" />
              </label>
              <div v-else class="flex items-center px-[var(--spacing-card)] py-3.5 text-sm">
                <p class="shrink-0 pr-3">備註</p>
                <p class="min-w-0 flex-1 break-words whitespace-pre-line">{{ form.note || '-' }}</p>
              </div>
              <dl class="totals">
                <template v-if="!form.tax_included">
                  <dt>小計</dt><dd>{{ money(totals.subtotal) }}</dd>
                  <dt>營業稅 5%</dt><dd>{{ money(totals.tax) }}</dd>
                </template>
                <dt>{{ form.tax_included ? '總計（含稅）' : '總計' }}</dt>
                <dd class="grand" data-testid="total">{{ money(totals.total) }}</dd>
              </dl>
            </div>
          </BaseTitleCard>
        </div>
      </div>
    </template>

    <BaseConfirmDialog
      :open="confirm === 'send'"
      title="送出報價單"
      message="送出後就不能改內容了；要改，得作廢重開一張。"
      confirm-text="送出"
      :loading="busy"
      @update:open="confirm = ''"
      @confirm="send"
    />
    <BaseConfirmDialog
      :open="confirm === 'delete'"
      title="刪除草稿"
      :message="`刪掉 ${quote?.number} 之後救不回來，這個號碼也不會再用。`"
      confirm-text="刪除"
      variant="danger"
      :loading="busy"
      @update:open="confirm = ''"
      @confirm="remove"
    />
    <BaseFormDialog v-model:open="cancelDialog.open" title="作廢報價單" confirm-text="作廢" confirm-variant="danger" :loading="busy" width="460px" @confirm="cancel">
      <p class="mb-4 text-sm text-muted-foreground">作廢後不能復原，紀錄會留著。</p>
      <BaseFormGrid>
        <BaseFormItem label="作廢原因" required :error="cancelDialog.error">
          <BaseInput v-model="cancelDialog.reason" maxlength="200" autocomplete="off" :error="!!cancelDialog.error" />
        </BaseFormItem>
      </BaseFormGrid>
    </BaseFormDialog>
    <QuoteItemDialog
      v-model:open="itemDialog.open"
      :item="itemDialog.item"
      :editing="itemDialog.index !== null"
      :customer-id="form.customer_id"
      :tax-included="form.tax_included"
      :cai-mm2="form.cai_mm2"
      @save="saveItem"
      @close-auto-focus="showAdded"
    />
    <QuoteCompareDialog v-model:open="compareDialog.open" :number="quote?.number" :result="compareDialog.result" />
    <QuotePrint v-if="paper" :paper="paper" />
  </div>
</template>

<style scoped>
.sections {
  --spacing-card: 16px;

  display: grid;
  gap: 14px;
  padding: 14px;
}
.item-table :deep(:is(th, td):not(:last-child)) {
  border-right: 1px solid var(--row-line);
}
.item-table :deep(:is(th, td)) {
  padding-inline: 8px !important;
}
.item-table :deep(.table-thumb) {
  opacity: 1;
}
.item-table :deep(th) {
  border-right-color: var(--tab-strip) !important;
}
.cell-input :deep(input) {
  height: 30px;
  padding-inline: 6px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.cell-input > :deep(div + div) {
  justify-content: center;
  width: 42px;
  padding-inline: 0;
}
.totals {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 8px 12px;
  align-content: center;
  align-items: center;
  padding: 14px var(--spacing-card);
  font-size: var(--text-sm);
  border-top: 1px solid var(--border);
}
.totals dt {
  text-align: right;
}
.totals dd {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  height: var(--height-control);
  padding-inline: 12px;
  font-variant-numeric: tabular-nums;
  border: 1px solid var(--foreground);
  border-radius: var(--radius-md);
}
.totals .grand {
  font-size: var(--text-base);
  font-weight: 700;
}
@media (width >= 640px) {
  .totals {
    border-top: 0;
    border-left: 1px solid var(--border);
  }
}
</style>
