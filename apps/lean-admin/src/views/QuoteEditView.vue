<script setup>
// 畫面：報價單編輯、報價單異動紀錄、報價單作廢對話框、印出來的報價單
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Plus, Trash2 } from '@lucide/vue'
import { getQuote, createQuote, updateQuote, deleteQuote, moveQuote, cancelQuote, printQuote, listQuoteHistory, getQuoteSettings, createItem } from '@/api'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  BaseBackHeader, BaseTitleCard, BaseFormGrid, BaseFormItem, BaseInput, BaseSelect, BaseConfirmDialog, BaseFormDialog,
} from '@/components/base'
import CustomerSelect from '@/components/CustomerSelect.vue'
import DatePicker from '@/components/DatePicker.vue'
import ItemNameInput from '@/components/ItemNameInput.vue'
import QuotePrint from '@/components/QuotePrint.vue'
import { useLastPrices } from '@/composables/useLastPrices'
import { day, localTime, money, num, today } from '@/lib/format'
import { CAI_DEFAULT, PRICING, fromScaled, lineOf, perText, pieceText, pricingLabel, toScaled, toWhole } from '@/lib/pricing'
import { STATUS_VARIANT, fromCents, price, toCents, totalsOf } from '@/lib/quote'
import { openPrint } from '@/lib/print'
import { toast } from '@/lib/toast'

const TAX = [
  { value: false, label: '未稅，另加 5%' },
  { value: true, label: '含稅' },
]
const route = useRoute()
const router = useRouter()

let nextKey = 0
const blankItem = () => ({ key: ++nextKey, name: '', spec: '', pricing: 'COUNT', width: '', height: '', length: '', weight: '', min_cai_hundredths: 0, quantity: '1', unit: '個', unit_price: '', item_id: 0 })
const blankForm = () => ({
  customer_id: null, customer_name: '', quote_date: today(), valid_until: '', delivery: '', payment_terms: '', tax_included: false, cai_mm2: CAI_DEFAULT, items: [blankItem()],
})

const quote = ref(null)
const form = ref(blankForm())
const saved = ref('')
const errors = ref({})
const history = ref([])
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
    tax_included: f.tax_included,
    items: f.items.map((i) => ({
      name: i.name.trim(),
      spec: i.spec.trim(),
      pricing: i.pricing,
      width_mm: i.pricing === 'AREA' ? toWhole(i.width, 20_000) : 0,
      height_mm: i.pricing === 'AREA' ? toWhole(i.height, 20_000) : 0,
      length_mm: i.pricing === 'LENGTH' ? toWhole(i.length, 100_000) : 0,
      weight_grams: i.pricing === 'WEIGHT' ? toScaled(i.weight, 3, 100_000_000) : 0,
      min_cai_hundredths: i.pricing === 'AREA' ? i.min_cai_hundredths : 0,
      quantity_hundredths: toScaled(i.quantity, 2, 100_000_000),
      unit: i.unit.trim(),
      unit_price_cents: toCents(i.unit_price),
      item_id: i.item_id,
    })),
  }
})
const editable = computed(() => !quote.value || quote.value.status === 'DRAFT')
const dirty = computed(() => editable.value && JSON.stringify(payload.value) !== saved.value)
const lastPrices = useLastPrices(form, editable)
const lines = computed(() => payload.value.items.map((i) => lineOf(i, form.value.cai_mm2)))
const totals = computed(() => totalsOf(lines.value, form.value.tax_included))
const status = computed(() => quote.value?.status)

function show(q) {
  quote.value = q
  form.value = {
    ...q,
    items: q.items.map((i) => ({
      ...i,
      key: ++nextKey,
      width: fromScaled(i.width_mm, 0),
      height: fromScaled(i.height_mm, 0),
      length: fromScaled(i.length_mm, 0),
      weight: fromScaled(i.weight_grams, 3),
      quantity: fromScaled(i.quantity_hundredths, 2),
      unit_price: fromCents(i.unit_price_cents),
    })),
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
  p.items.forEach((item, i) => {
    const { key } = form.value.items[i]
    if (!item.name) e[`name-${key}`] = `第 ${i + 1} 項的品名要填`
    if (item.width_mm === null) e[`width-${key}`] = `第 ${i + 1} 項的寬要填公厘，1 到 20000 的整數`
    if (item.height_mm === null) e[`height-${key}`] = `第 ${i + 1} 項的高要填公厘，1 到 20000 的整數`
    if (item.length_mm === null) e[`length-${key}`] = `第 ${i + 1} 項的長要填公厘，1 到 100000 的整數`
    if (item.weight_grams === null) e[`weight-${key}`] = `第 ${i + 1} 項要填一件幾公斤，最多三位小數`
    if (item.quantity_hundredths === null) e[`quantity-${key}`] = `第 ${i + 1} 項的數量要大於 0，最多兩位小數`
    if (item.unit_price_cents === null) e[`price-${key}`] = `第 ${i + 1} 項的單價要是數字，最多兩位小數`
  })
  errors.value = e
  return !Object.keys(e).length
}
const itemErrors = computed(() => Object.entries(errors.value).filter(([k]) => k.includes('-')).map(([, v]) => v))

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
function rename(item, name) {
  item.name = name
  item.item_id = 0
}
function pick(item, { id, name, spec, pricing, min_cai_hundredths, unit, unit_price_cents }) {
  const unit_price = unit_price_cents && !form.value.tax_included ? fromCents(unit_price_cents) : ''
  Object.assign(item, { item_id: id, name, spec, pricing, min_cai_hundredths, unit, unit_price })
}
const keep = (item, i) =>
  run(async () => {
    const { name, spec, pricing, min_cai_hundredths, unit, unit_price_cents } = payload.value.items[i]
    const known = form.value.tax_included ? 0 : unit_price_cents ?? 0
    const created = await createItem({ code: '', name, spec, category: '', pricing, min_cai_hundredths, unit, unit_price_cents: known })
    if (item.name.trim() === name) item.item_id = created.id
  }, '已存成品項')
const sameTax = (last) => last.tax_included === form.value.tax_included
function lastText(item) {
  const last = lastPrices.value[item.item_id]
  const tax = sameTax(last) ? '' : last.tax_included ? '（含稅）' : '（未稅）'
  const per = last.pricing === item.pricing ? perText(last.pricing) : `照${pricingLabel(last.pricing)}算`
  return `上次報這個客戶 ${per && `${per} `}${price(last.unit_price_cents)} 元${tax}，${num(last.quantity_hundredths / 100)} ${last.unit}，${day(last.quote_date)}`
}
function canUseLast(item) {
  const last = lastPrices.value[item.item_id]
  return sameTax(last) && last.pricing === item.pricing && toCents(item.unit_price) !== last.unit_price_cents
}
function useLast(item) {
  item.unit_price = fromCents(lastPrices.value[item.item_id].unit_price_cents)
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
    <BaseBackHeader :title="quote ? `報價單 ${quote.number}` : '新增報價單'" back-text="回列表" fallback="/quotes">
      <Badge v-if="quote" :variant="STATUS_VARIANT[status]">{{ quote.status_label }}</Badge>
      <span v-if="quote && dirty" class="text-sm text-muted-foreground">有改動還沒儲存</span>
      <div v-if="!loading && !failed" class="ml-auto flex flex-wrap items-center gap-2">
        <Button v-if="status === 'DRAFT' && !quote.printed" variant="ghost" class="h-control text-destructive" :disabled="busy" @click="confirm = 'delete'">刪除</Button>
        <Button
          v-if="quote && status !== 'CANCELLED'"
          variant="outline"
          class="h-control"
          :disabled="busy"
          @click="cancelDialog = { open: true, reason: '', error: '' }"
        >
          作廢
        </Button>
        <Button v-if="quote && status !== 'CANCELLED'" variant="outline" class="h-control" :disabled="busy" @click="print">列印</Button>
        <Button v-if="status === 'SENT' || status === 'WON'" variant="outline" class="h-control" :disabled="busy" @click="move('lose', '改成沒成交了')">沒成交</Button>
        <Button v-if="status === 'SENT' || status === 'LOST'" class="h-control" :disabled="busy" @click="move('win', '改成成交了')">成交</Button>
        <Button v-if="status === 'DRAFT'" variant="outline" class="h-control" :disabled="busy" @click="askSend">送出</Button>
        <Button v-if="editable" class="h-control" :disabled="busy || (!!quote && !dirty)" @click="save">儲存</Button>
      </div>
    </BaseBackHeader>

    <p v-if="loading || failed" class="py-12 text-center text-sm text-muted-foreground">{{ failed || '載入中...' }}</p>
    <template v-else>
      <BaseTitleCard v-if="status === 'CANCELLED'" title="作廢原因"><p class="text-sm">{{ quote.cancel_reason }}</p></BaseTitleCard>

      <BaseTitleCard title="基本資料">
        <BaseFormGrid label-position="top" class="grid gap-x-6 sm:grid-cols-3">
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
        <template v-if="editable" #actions>
          <Button variant="outline" size="sm" :disabled="form.items.length >= 100" @click="form.items.push(blankItem())"><Plus class="size-4" />新增品項</Button>
        </template>
        <div class="scroll-x">
          <div class="min-w-[880px] space-y-2">
            <div class="item-row text-xs font-medium text-muted-foreground">
              <span>品名</span><span>規格</span><span>計價方式</span><span>尺寸</span><span class="text-right">數量</span><span>單位</span><span class="text-right">單價</span><span class="text-right">金額</span><span />
            </div>
            <div v-for="(item, i) in form.items" :key="item.key" class="item-row">
              <ItemNameInput
                :model-value="item.name"
                :aria-label="`第 ${i + 1} 項品名`"
                :picked="!!item.item_id"
                :pick-label="`挑第 ${i + 1} 項的品項`"
                maxlength="100"
                :disabled="!editable"
                :error="!!errors[`name-${item.key}`]"
                @update:model-value="(name) => rename(item, name)"
                @select="(found) => pick(item, found)"
              />
              <BaseInput v-model="item.spec" :aria-label="`第 ${i + 1} 項規格`" maxlength="200" autocomplete="off" :disabled="!editable" />
              <BaseSelect v-model="item.pricing" :options="PRICING" :aria-label="`第 ${i + 1} 項計價方式`" :disabled="!editable" />
              <div class="flex items-center gap-1">
                <template v-if="item.pricing === 'AREA'">
                  <BaseInput v-model="item.width" :aria-label="`第 ${i + 1} 項寬`" placeholder="寬 mm" inputmode="numeric" autocomplete="off" :disabled="!editable" :error="!!errors[`width-${item.key}`]" />
                  <span class="text-xs text-muted-foreground">×</span>
                  <BaseInput v-model="item.height" :aria-label="`第 ${i + 1} 項高`" placeholder="高 mm" inputmode="numeric" autocomplete="off" :disabled="!editable" :error="!!errors[`height-${item.key}`]" />
                </template>
                <BaseInput v-else-if="item.pricing === 'LENGTH'" v-model="item.length" :aria-label="`第 ${i + 1} 項長`" placeholder="長 mm" inputmode="numeric" autocomplete="off" :disabled="!editable" :error="!!errors[`length-${item.key}`]" />
                <BaseInput v-else-if="item.pricing === 'WEIGHT'" v-model="item.weight" :aria-label="`第 ${i + 1} 項重量`" placeholder="一件幾公斤" inputmode="decimal" autocomplete="off" :disabled="!editable" :error="!!errors[`weight-${item.key}`]" />
                <span v-else class="text-sm text-muted-foreground">-</span>
              </div>
              <BaseInput v-model="item.quantity" class="number" :aria-label="`第 ${i + 1} 項數量`" inputmode="decimal" autocomplete="off" :disabled="!editable" :error="!!errors[`quantity-${item.key}`]" />
              <BaseInput v-model="item.unit" :aria-label="`第 ${i + 1} 項單位`" maxlength="10" autocomplete="off" :disabled="!editable" />
              <BaseInput v-model="item.unit_price" class="number" :placeholder="perText(item.pricing)" :aria-label="`第 ${i + 1} 項單價`" inputmode="decimal" autocomplete="off" :disabled="!editable" :error="!!errors[`price-${item.key}`]" />
              <span class="text-right text-sm tabular-nums">{{ money(lines[i]?.amount) || '-' }}</span>
              <Button
                v-if="editable"
                variant="ghost"
                size="icon"
                class="size-8"
                :aria-label="`拿掉第 ${i + 1} 項`"
                :disabled="form.items.length === 1"
                @click="form.items.splice(i, 1)"
              >
                <Trash2 class="size-4" />
              </Button>
              <p v-if="item.pricing !== 'COUNT' && lines[i]" class="item-note">{{ pieceText(payload.items[i], lines[i]) }}</p>
              <p v-if="lastPrices[item.item_id]" class="item-note">
                {{ lastText(item) }}
                <Button v-if="canUseLast(item)" variant="link" size="xs" class="px-0" :aria-label="`帶入第 ${i + 1} 項上次報的價`" @click="useLast(item)">帶入</Button>
              </p>
              <p v-else-if="editable && !item.item_id && item.name.trim()" class="item-note">
                <Button variant="link" size="xs" class="px-0" :aria-label="`把第 ${i + 1} 項存成品項`" :disabled="busy" @click="keep(item, i)">存成品項</Button>
              </p>
            </div>
          </div>
        </div>
        <ul v-if="itemErrors.length" class="mt-2 text-xs text-destructive" role="alert"><li v-for="text in itemErrors" :key="text">{{ text }}</li></ul>
        <dl class="mt-4 ml-auto grid w-56 grid-cols-2 gap-y-1.5 border-t border-border pt-4 text-sm tabular-nums">
          <template v-if="!form.tax_included">
            <dt class="text-muted-foreground">小計</dt><dd class="text-right">{{ money(totals.subtotal) }}</dd>
            <dt class="text-muted-foreground">營業稅 5%</dt><dd class="text-right">{{ money(totals.tax) }}</dd>
          </template>
          <dt class="font-semibold">{{ form.tax_included ? '總計（含稅）' : '總計' }}</dt>
          <dd class="text-right text-base font-semibold" data-testid="total">{{ money(totals.total) }}</dd>
        </dl>
      </BaseTitleCard>

      <BaseTitleCard v-if="quote" title="異動紀錄">
        <ol class="space-y-3 text-sm">
          <li v-for="log in history" :key="log.id">
            <p class="flex gap-3"><span class="tabular-nums text-muted-foreground">{{ localTime(log.time) }}</span><span>{{ log.staff_name }}</span><span class="font-medium">{{ log.action_label }}</span></p>
            <ul v-if="log.action !== 'CREATE'" class="mt-1 space-y-0.5 text-muted-foreground">
              <li v-for="change in log.changes" :key="change.field">{{ change.field }}：{{ change.before || '空白' }} → {{ change.after || '空白' }}</li>
            </ul>
          </li>
        </ol>
      </BaseTitleCard>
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
    <QuotePrint v-if="paper" :paper="paper" />
  </div>
</template>

<style scoped>
.item-row {
  display: grid;
  grid-template-columns: minmax(130px, 1.6fr) minmax(90px, 1fr) 88px 168px 68px 56px 88px 92px 32px;
  gap: 8px;
  align-items: center;
}
.item-note {
  display: flex;
  grid-column: 1 / -1;
  gap: 8px;
  align-items: center;
  font-size: var(--text-xs);
  color: var(--color-muted-foreground);
}
.number :deep(input) {
  text-align: right;
}
</style>
