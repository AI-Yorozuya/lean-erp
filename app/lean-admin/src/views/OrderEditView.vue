<script setup>
// 畫面：訂單編輯、訂單生產、訂單出貨、訂單異動紀錄、訂單全部出貨對話框、訂單取消對話框
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  getSalesOrder, createSalesOrder, updateSalesOrder, adjustSalesOrder, deleteSalesOrder, confirmSalesOrder, cancelSalesOrder, listSalesOrderHistory, compareSalesOrder, getQuoteSettings, shipAll,
} from '@/api'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  BaseBackHeader, BasePageLoading, BaseTabs, BaseTitleCard, BaseFormGrid, BaseFormItem, BaseInput, BaseSelect, BaseConfirmDialog, BaseFormDialog,
} from '@/components/base'
import CustomerSelect from '@/components/CustomerSelect.vue'
import DatePicker from '@/components/DatePicker.vue'
import DocCompareDialog from '@/components/DocCompareDialog.vue'
import DocItems from '@/components/DocItems.vue'
import DocLink from '@/components/DocLink.vue'
import HistoryTable from '@/components/HistoryTable.vue'
import OrderShipments from '@/components/OrderShipments.vue'
import OrderStations from '@/components/OrderStations.vue'
import ProductionPanel from '@/components/ProductionPanel.vue'
import { useAction } from '@/composables/useAction'
import { useDirty } from '@/composables/useDirty'
import { useDocHistory } from '@/composables/useDocHistory'
import { hasItemErrors } from '@/lib/docItem'
import { errorText } from '@/lib/errors'
import { today } from '@/lib/format'
import { ORDER_VARIANT, PRODUCTION_LABEL, PRODUCTION_VARIANT, orderItemForm, orderItemPayload } from '@/lib/order'
import { pageReady } from '@/lib/pageReady'
import { CAI_DEFAULT, TAX, taxText } from '@/lib/pricing'
import { showFirstError } from '@/lib/scroll'

const COMPARE_FIELDS = [
  ['單號', (o) => o.number],
  ['狀態', (o) => o.status_label],
  ['客戶', (o) => o.customer_name],
  ['訂單日', (o) => o.order_date],
  ['採購單號', (o) => o.customer_po],
  ['送貨地址', (o) => o.ship_address],
  ['付款條件', (o) => o.payment_terms],
  ['單價', taxText],
]
const route = useRoute()
const router = useRouter()

const blankForm = () => ({
  customer_id: null, customer_name: '', customer_po: '', order_date: today(), ship_address: '', payment_terms: '', tax_included: false, cai_mm2: CAI_DEFAULT, work_station_ids: null, items: [],
})

const page = ref(null)
const order = ref(null)
const form = ref(blankForm())
const errors = ref({})
const { logs: history, comparison, load: loadHistory, compareLogs } = useDocHistory({ list: listSalesOrderHistory, compare: compareSalesOrder })
const tabs = computed(() => [
  { key: 'detail', label: '訂單明細' },
  ...(status.value === 'CONFIRMED' ? [{ key: 'production', label: '生產' }] : []),
  ...(order.value && status.value !== 'DRAFT' ? [{ key: 'shipments', label: '出貨' }] : []),
  ...(order.value ? [{ key: 'history', label: '異動紀錄' }] : []),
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
    customer_po: f.customer_po.trim(),
    order_date: f.order_date,
    ship_address: f.ship_address.trim(),
    payment_terms: f.payment_terms.trim(),
    tax_included: f.tax_included,
    work_station_ids: f.work_station_ids ? [...f.work_station_ids].sort((a, b) => a - b) : null,
    items: f.items.map(orderItemPayload),
  }
})
const status = computed(() => order.value?.status)
const editable = computed(() => !order.value || status.value === 'DRAFT')
const adjustable = computed(() => status.value === 'CONFIRMED')
const shippable = computed(() => ['WAITING', 'PARTIAL'].includes(order.value?.stage))
const making = computed(() => order.value?.production === 'MAKING')
const { dirty, markSaved } = useDirty(payload)
const shows = ref(0)

function show(o) {
  order.value = o
  shows.value++
  form.value = { ...o, work_station_ids: o.stations.map((s) => s.id), items: o.items.map((item) => orderItemForm(item, o.status === 'CONFIRMED')) }
  markSaved()
  errors.value = {}
}

let seq = 0
async function load() {
  if (!['order-new', 'order'].includes(route.name)) return
  const id = route.params.id
  if (id && String(order.value?.id) === id) return
  const mine = ++seq
  isNew.value = !id
  failed.value = ''
  history.value = []
  tab.value = 'detail'
  if (!id) {
    order.value = null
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
    const found = await getSalesOrder(id)
    if (mine !== seq) return
    show(found)
    loadHistory(found.id)
  } catch (err) {
    if (mine === seq) failed.value = errorText(err, '載入失敗，重新整理再試一次')
  } finally {
    if (mine === seq) loading.value = false
  }
}
const loaded = load()
watch(() => route.fullPath, load)

function check() {
  const e = {}
  const p = payload.value
  if (!p.customer_id) e.customer = '要選客戶'
  if (!p.order_date) e.order_date = '要選訂單日'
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
const adjustments = () => ({ work_station_ids: payload.value.work_station_ids, items: payload.value.items.map(({ quantity_hundredths, due_date }) => ({ quantity_hundredths, due_date })) })
async function persist() {
  const id = order.value?.id
  if (!id) show(await createSalesOrder(payload.value))
  else show(adjustable.value ? await adjustSalesOrder(id, adjustments()) : await updateSalesOrder(id, payload.value))
  if (!id) await router.replace(`/orders/${order.value.id}`)
  loadHistory(order.value.id)
}
function save() {
  if (check()) run(persist, '已儲存')
}

function pickCustomer(picked) {
  const f = form.value
  if (picked.id === f.customer_id) return
  const switched = f.customer_id !== null
  Object.assign(f, { customer_id: picked.id, customer_name: picked.name })
  if (switched || !f.payment_terms.trim()) f.payment_terms = picked.payment_terms
  if (switched || !f.ship_address.trim()) f.ship_address = picked.ship_address || picked.address
}

const asking = ref('')
function askConfirm() {
  if (check()) asking.value = 'confirm'
}
async function confirmOrder() {
  const ok = await run(async () => {
    if (dirty.value) await persist()
    show(await confirmSalesOrder(order.value.id))
    loadHistory(order.value.id)
  }, '已確認')
  if (ok) asking.value = ''
}
async function remove() {
  const ok = await run(() => deleteSalesOrder(order.value.id), '已刪除')
  if (!ok) return
  asking.value = ''
  markSaved()
  router.replace('/orders')
}

const shipDialog = ref({ open: false, date: '', error: '' })
function askShipAll() {
  if (check()) shipDialog.value = { open: true, date: today(), error: '' }
}
async function shipEverything() {
  const { date } = shipDialog.value
  shipDialog.value.error = date ? '' : '要選出貨日'
  if (!date) return
  let made
  const ok = await run(async () => {
    if (dirty.value) await persist()
    made = await shipAll(order.value.id, date)
  }, '已出貨')
  if (ok) router.push(`/deliveries/${made.id}`)
}
function onProduction(found) {
  order.value.production = found.production
  order.value.stations = found.stations.map((s) => ({ id: s.work_station_id, name: s.station_name, finished: s.finished }))
  loadHistory(order.value.id)
}
function askShipSome() {
  if (making.value) asking.value = 'ship'
  else shipSome()
}
async function shipSome() {
  asking.value = ''
  if (dirty.value && !(check() && (await run(persist)))) return
  router.push(`/deliveries/new?order=${order.value.id}`)
}

const cancelDialog = ref({ open: false, reason: '', error: '' })
async function cancel() {
  const reason = cancelDialog.value.reason.trim()
  cancelDialog.value.error = reason ? '' : '取消要填原因'
  if (!reason) return
  const ok = await run(async () => {
    show(await cancelSalesOrder(order.value.id, reason))
    loadHistory(order.value.id)
  }, '已取消')
  if (ok) cancelDialog.value.open = false
}

await pageReady(loaded)
</script>

<template>
  <div ref="page" class="space-y-4">
    <BaseBackHeader :title="order ? `訂單 ${order.number}` : isNew ? '新增訂單' : '訂單'" fallback="/orders">
      <Badge v-if="order" :variant="ORDER_VARIANT[order.stage]">{{ order.stage_label }}</Badge>
      <Badge v-if="order && PRODUCTION_LABEL[order.production] && shippable" :variant="PRODUCTION_VARIANT[order.production]">{{ PRODUCTION_LABEL[order.production] }}</Badge>
      <span v-if="order && dirty" class="text-sm max-md:hidden text-muted-foreground">有改動還沒儲存</span>
      <template v-if="!loading && !failed && status !== 'CANCELLED'" #actions>
        <Button v-if="status === 'DRAFT'" size="sm" variant="outline" class="text-destructive" :disabled="busy" @click="asking = 'delete'">刪除</Button>
        <Button v-if="order?.stage === 'WAITING'" size="sm" variant="outline" class="min-w-20" :disabled="busy" @click="cancelDialog = { open: true, reason: '', error: '' }">取消訂單</Button>
        <Button v-if="status === 'DRAFT'" size="sm" variant="outline" :disabled="busy" @click="askConfirm">確認</Button>
        <template v-if="shippable">
          <Button size="sm" variant="outline" class="min-w-20" :disabled="busy" @click="askShipSome">部分出貨</Button>
          <Button size="sm" variant="outline" class="min-w-20" :disabled="busy" @click="askShipAll">全部出貨</Button>
        </template>
        <Button size="sm" :class="adjustable && 'min-w-20'" :disabled="busy || (!!order && !dirty)" @click="save">儲存</Button>
      </template>
    </BaseBackHeader>

    <BasePageLoading v-if="loading || failed" :failed="failed" />
    <template v-else>
      <BaseTitleCard v-if="status === 'CANCELLED'" title="取消原因"><p class="text-sm">{{ order.cancel_reason }}</p></BaseTitleCard>

      <div class="card-surface">
        <BaseTabs v-model="tab" :tabs="tabs" aria-label="訂單內容" />
        <div v-if="tab === 'history'" class="p-card"><HistoryTable :logs="history" doc-name="訂單" :comparing="comparison.busy" @compare="compareLogs(order.id, $event)" /></div>
        <ProductionPanel v-else-if="tab === 'production'" :key="shows" :order-id="order.id" :unsaved="dirty" @change="onProduction" @pick="tab = 'detail'" />
        <OrderShipments v-else-if="tab === 'shipments'" :order="order" :unsaved="dirty" />
        <div v-else class="card-stack">
          <BaseTitleCard title="基本資料">
            <BaseFormGrid :columns="3">
              <BaseFormItem v-if="order?.quote_id" label="報價單" :span="3"><DocLink doc="報價單" :number="order.quote_number" :to="`/quotes/${order.quote_id}`" /></BaseFormItem>
              <BaseFormItem label="客戶" required :error="errors.customer">
                <CustomerSelect :name="form.customer_name" :disabled="!editable || !!order?.quote_id" :error="!!errors.customer" @select="pickCustomer" />
              </BaseFormItem>
              <BaseFormItem label="訂單日" required :error="errors.order_date"><DatePicker v-model="form.order_date" :disabled="!editable" /></BaseFormItem>
              <BaseFormItem label="採購單號"><BaseInput v-model="form.customer_po" placeholder="客戶給的單號" maxlength="50" autocomplete="off" :disabled="!editable" /></BaseFormItem>
              <BaseFormItem label="送貨地址"><BaseInput v-model="form.ship_address" maxlength="200" autocomplete="off" :disabled="!editable" /></BaseFormItem>
              <BaseFormItem label="付款條件"><BaseInput v-model="form.payment_terms" placeholder="例：月結 30 天" maxlength="100" autocomplete="off" :disabled="!editable" /></BaseFormItem>
              <BaseFormItem label="單價"><BaseSelect v-model="form.tax_included" :options="TAX" :disabled="!editable" /></BaseFormItem>
            </BaseFormGrid>
          </BaseTitleCard>
          <OrderStations v-model:ids="form.work_station_ids" :customer-id="form.customer_id ?? undefined" :saved="order?.stations" :editable="editable || shippable" />
          <BaseTitleCard title="品項">
            <DocItems
              v-model:items="form.items"
              :customer-id="form.customer_id"
              :cai-mm2="form.cai_mm2"
              :tax-included="form.tax_included"
              :editable="editable"
              :adjustable="adjustable"
              due-dates
              :empty-error="errors.items"
              :show-errors="!!errors.rows"
            />
          </BaseTitleCard>
        </div>
      </div>
    </template>

    <BaseConfirmDialog
      :open="asking === 'confirm'"
      title="確認訂單"
      message="確認後給正式單號，之後只能改數量、交期和站別；不做了要按取消，不能刪。"
      confirm-text="確認"
      :loading="busy"
      @update:open="asking = ''"
      @confirm="confirmOrder"
    />
    <BaseConfirmDialog
      :open="asking === 'delete'"
      title="刪除草稿"
      :message="`刪掉 ${order?.number} 之後救不回來，這個號碼也不會再用。`"
      confirm-text="刪除"
      variant="danger"
      :loading="busy"
      @update:open="asking = ''"
      @confirm="remove"
    />
    <BaseConfirmDialog
      :open="asking === 'ship'"
      title="部分出貨"
      message="這張訂單還有站沒做完，確定要先出貨嗎？"
      confirm-text="出貨"
      :loading="busy"
      @update:open="asking = ''"
      @confirm="shipSome"
    />
    <BaseFormDialog v-model:open="shipDialog.open" title="全部出貨" confirm-text="出貨" :loading="busy" width="460px" @confirm="shipEverything">
      <p class="mb-4 text-sm text-muted-foreground">還沒出的品項全部出完，自動開一張銷貨單。<span v-if="making" class="text-destructive">這張訂單還有站沒做完。</span></p>
      <BaseFormGrid>
        <BaseFormItem label="出貨日" required :error="shipDialog.error"><DatePicker v-model="shipDialog.date" /></BaseFormItem>
      </BaseFormGrid>
    </BaseFormDialog>
    <BaseFormDialog v-model:open="cancelDialog.open" title="取消訂單" confirm-text="取消訂單" cancel-text="關閉" confirm-variant="danger" :loading="busy" width="460px" @confirm="cancel">
      <p class="mb-4 text-sm text-muted-foreground">取消後不能復原，紀錄會留著。</p>
      <BaseFormGrid>
        <BaseFormItem label="取消原因" required :error="cancelDialog.error">
          <BaseInput v-model="cancelDialog.reason" maxlength="200" autocomplete="off" :error="!!cancelDialog.error" />
        </BaseFormItem>
      </BaseFormGrid>
    </BaseFormDialog>
    <DocCompareDialog v-model:open="comparison.open" doc="order" :number="order?.number" :fields="COMPARE_FIELDS" due-dates :result="comparison.result" />
  </div>
</template>
