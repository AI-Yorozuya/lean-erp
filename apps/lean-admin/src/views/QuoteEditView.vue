<script setup>
// 畫面：報價單編輯、報價單異動紀錄、報價單作廢對話框、印出來的報價單
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  getQuote, createQuote, updateQuote, deleteQuote, cancelQuote, printQuote, listQuoteHistory, compareQuote, getQuoteSettings, listSalesOrders, createSalesOrderFromQuote,
} from '@/api'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  BaseBackHeader, BasePageLoading, BaseTabs, BaseTitleCard, BaseFormGrid, BaseFormItem, BaseInput, BaseTextarea, BaseSelect, BaseConfirmDialog, BaseFormDialog,
} from '@/components/base'
import CustomerSelect from '@/components/CustomerSelect.vue'
import DatePicker from '@/components/DatePicker.vue'
import DocCompareDialog from '@/components/DocCompareDialog.vue'
import DocItems from '@/components/DocItems.vue'
import DocLink from '@/components/DocLink.vue'
import HistoryTable from '@/components/HistoryTable.vue'
import QuotePrint from '@/components/QuotePrint.vue'
import { useAction } from '@/composables/useAction'
import { useDirty } from '@/composables/useDirty'
import { useDocHistory } from '@/composables/useDocHistory'
import { errorCode, errorText } from '@/lib/errors'
import { today } from '@/lib/format'
import { CAI_DEFAULT, TAX, taxText } from '@/lib/pricing'
import { STATUS_VARIANT } from '@/lib/quote'
import { hasItemErrors, itemForm, itemPayload } from '@/lib/docItem'
import { openPrint } from '@/lib/print'
import { showFirstError } from '@/lib/scroll'
import { pageReady } from '@/lib/pageReady'
import { toast, toastDone } from '@/lib/toast'

const COMPARE_FIELDS = [
  ['狀態', (q) => q.status_label],
  ['客戶', (q) => q.customer_name],
  ['報價日', (q) => q.quote_date],
  ['有效期', (q) => q.valid_until],
  ['交期', (q) => q.delivery],
  ['付款條件', (q) => q.payment_terms],
  ['單價', taxText],
  ['備註', (q) => q.note],
]
const route = useRoute()
const router = useRouter()

const blankForm = () => ({
  customer_id: null, customer_name: '', quote_date: today(), valid_until: '', delivery: '', payment_terms: '', note: '', tax_included: false, cai_mm2: CAI_DEFAULT, items: [],
})

const page = ref(null)
const quote = ref(null)
const orders = ref([])
const form = ref(blankForm())
const errors = ref({})
const { logs: history, comparison, load: loadHistory, compareLogs } = useDocHistory({ list: listQuoteHistory, compare: compareQuote })
const tabs = computed(() => [
  { key: 'detail', label: '報價明細' },
  ...(quote.value ? [{ key: 'history', label: '異動紀錄' }] : []),
])
const tab = ref('detail')
const loading = ref(false)
const failed = ref('')
const isNew = ref(false)
const { busy, run } = useAction()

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
const editable = computed(() => !quote.value || quote.value.status === 'QUOTING')
const { dirty: changed, markSaved } = useDirty(payload)
const dirty = computed(() => editable.value && changed.value)
const status = computed(() => quote.value?.status)

function show(q) {
  quote.value = q
  form.value = {
    ...q,
    items: q.items.map(itemForm),
  }
  markSaved()
  errors.value = {}
}
let filledTerms = ''
let seq = 0
async function load() {
  if (!['quote-new', 'quote'].includes(route.name)) return
  const id = route.params.id
  if (id && String(quote.value?.id) === id) return
  const mine = ++seq
  isNew.value = !id
  failed.value = ''
  history.value = []
  orders.value = []
  tab.value = 'detail'
  if (!id) {
    quote.value = null
    filledTerms = ''
    form.value = blankForm()
    markSaved()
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
    loadOrders(found.id)
  } catch (err) {
    if (mine === seq) failed.value = errorText(err, '載入失敗，重新整理再試一次')
  } finally {
    if (mine === seq) loading.value = false
  }
}
async function loadOrders(id) {
  try {
    const found = await listSalesOrders({ quote_id: id, status: 'ALL', page_size: 100 })
    if (quote.value?.id === id) orders.value = found.results
  } catch {
    toast('這張報價單的訂單載入失敗，重新整理再試一次')
  }
}
const loaded = load()
watch(() => route.fullPath, load)

function check() {
  const e = {}
  const p = payload.value
  if (!p.customer_id) e.customer = '要選客戶'
  if (p.valid_until && p.valid_until < p.quote_date) e.valid_until = '有效期不能早於報價日'
  if (!p.items.length) e.items = '至少要有一個品項'
  if (hasItemErrors(p.items)) e.rows = true
  errors.value = e
  const ok = !Object.keys(e).length
  if (!ok) {
    tab.value = 'detail'
    showFirstError(page.value)
  }
  return ok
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

function pickCustomer({ id, name, payment_terms }) {
  Object.assign(form.value, { customer_id: id, customer_name: name })
  if (form.value.payment_terms.trim() && form.value.payment_terms !== filledTerms) return
  form.value.payment_terms = payment_terms
  filledTerms = payment_terms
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

const again = ref({ open: false, text: '' })
async function toOrder(sure = false) {
  if (busy.value || (dirty.value && !check())) return
  busy.value = true
  try {
    if (dirty.value) await persist()
    const made = await createSalesOrderFromQuote(quote.value.id, sure)
    toastDone('已轉成訂單草稿')
    router.push(`/orders/${made.id}`)
  } catch (err) {
    if (errorCode(err) === 'QUOTE_ALREADY_ORDERED') again.value = { open: true, text: errorText(err) }
    else toast(errorText(err, '沒有成功，稍後再試一次'))
  } finally {
    busy.value = false
  }
}

const deleting = ref(false)
async function remove() {
  const ok = await run(() => deleteQuote(quote.value.id), '已刪除')
  if (!ok) return
  deleting.value = false
  markSaved()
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

await pageReady(loaded)
</script>

<template>
  <div ref="page" class="space-y-4">
    <BaseBackHeader :title="quote ? `報價單 ${quote.number}` : isNew ? '新增報價單' : '報價單'" fallback="/quotes">
      <Badge v-if="quote" :variant="STATUS_VARIANT[status]">{{ quote.status_label }}</Badge>
      <span v-if="quote && dirty" class="text-sm max-md:hidden text-muted-foreground">有改動還沒儲存</span>
      <template v-if="!loading && !failed" #actions>
        <Button v-if="status === 'QUOTING' && !quote.printed && !orders.length" size="sm" variant="outline" class="text-destructive" :disabled="busy" @click="deleting = true">刪除</Button>
        <Button
          v-if="status === 'QUOTING'"
          size="sm"
          variant="outline"
          :disabled="busy"
          @click="cancelDialog = { open: true, reason: '', error: '' }"
        >
          作廢
        </Button>
        <Button v-if="quote && status !== 'CANCELLED'" size="sm" variant="outline" :disabled="busy" @click="print">列印</Button>
        <Button v-if="quote && status !== 'CANCELLED'" size="sm" variant="outline" :disabled="busy" @click="toOrder()">轉訂單</Button>
        <Button v-if="editable" size="sm" :disabled="busy || (!!quote && !dirty)" @click="save">儲存</Button>
      </template>
    </BaseBackHeader>

    <BasePageLoading v-if="loading || failed" :failed="failed" />
    <template v-else>
      <BaseTitleCard v-if="status === 'CANCELLED'" title="作廢原因"><p class="text-sm">{{ quote.cancel_reason }}</p></BaseTitleCard>

      <div class="card-surface">
        <BaseTabs v-model="tab" :tabs="tabs" aria-label="報價單內容" />
        <div v-if="tab === 'history'" class="p-card"><HistoryTable :logs="history" doc-name="報價單" :comparing="comparison.busy" @compare="compareLogs(quote.id, $event)" /></div>
        <div v-else class="card-stack">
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
                <DatePicker v-model="form.valid_until" clearable placeholder="可以空著" :min="form.quote_date" :disabled="!editable" />
              </BaseFormItem>
              <BaseFormItem label="交期"><BaseInput v-model="form.delivery" placeholder="例：下單後 30 天" maxlength="100" autocomplete="off" :disabled="!editable" /></BaseFormItem>
              <BaseFormItem label="付款條件"><BaseInput v-model="form.payment_terms" placeholder="例：月結 30 天" maxlength="100" autocomplete="off" :disabled="!editable" /></BaseFormItem>
              <BaseFormItem label="單價"><BaseSelect v-model="form.tax_included" :options="TAX" :disabled="!editable" /></BaseFormItem>
              <BaseFormItem v-if="orders.length" label="訂單" :span="3">
                <div class="flex flex-wrap gap-x-6">
                  <DocLink v-for="order in orders" :key="order.id" doc="訂單" :number="order.number" :status="order.status_label" :to="`/orders/${order.id}`" />
                </div>
              </BaseFormItem>
            </BaseFormGrid>
          </BaseTitleCard>
          <BaseTitleCard title="品項">
            <DocItems
              v-model:items="form.items"
              :customer-id="form.customer_id"
              :quote-id="quote?.id"
              :cai-mm2="form.cai_mm2"
              :tax-included="form.tax_included"
              :editable="editable"
              :empty-error="errors.items"
              :show-errors="!!errors.rows"
            >
              <label v-if="editable" class="flex items-center p-card text-sm max-md:items-start">
                <span class="shrink-0 pr-3">備註</span>
                <BaseTextarea v-model="form.note" aria-label="備註" class="h-full min-w-0 flex-1 resize-none" :rows="3" maxlength="500" placeholder="例：不含安裝、運費另計" />
              </label>
              <div v-else class="flex items-center p-card text-sm">
                <p class="shrink-0 pr-3">備註</p>
                <p class="min-w-0 flex-1 break-words whitespace-pre-line">{{ form.note || '-' }}</p>
              </div>
            </DocItems>
          </BaseTitleCard>
        </div>
      </div>
    </template>

    <BaseConfirmDialog
      v-model:open="deleting"
      title="刪除報價單"
      :message="`刪掉 ${quote?.number} 之後救不回來，這個號碼也不會再用。`"
      confirm-text="刪除"
      variant="danger"
      :loading="busy"
      @confirm="remove"
    />
    <BaseConfirmDialog
      v-model:open="again.open"
      title="再轉一張訂單"
      :message="`${again.text}，確定還要再轉一張？`"
      confirm-text="轉訂單"
      :loading="busy"
      @confirm="toOrder(true)"
    />
    <BaseFormDialog v-model:open="cancelDialog.open" title="作廢報價單" confirm-text="作廢" confirm-variant="danger" :loading="busy" width="460px" @confirm="cancel">
      <p class="mb-4 text-sm text-muted-foreground">作廢後不能復原，紀錄會留著。</p>
      <BaseFormGrid>
        <BaseFormItem label="作廢原因" required :error="cancelDialog.error">
          <BaseInput v-model="cancelDialog.reason" maxlength="200" autocomplete="off" :error="!!cancelDialog.error" />
        </BaseFormItem>
      </BaseFormGrid>
    </BaseFormDialog>
    <DocCompareDialog v-model:open="comparison.open" doc="quote" :number="quote?.number" :fields="COMPARE_FIELDS" :result="comparison.result" />
    <QuotePrint v-if="paper" :paper="paper" />
  </div>
</template>
