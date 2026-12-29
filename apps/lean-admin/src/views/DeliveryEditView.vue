<script setup>
// 畫面：銷貨單編輯、銷貨單異動紀錄、銷貨單列印對話框、銷貨單作廢對話框
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  cancelDeliveryNote, compareDeliveryNote, createDeliveryNote, getBlankDeliveryNote, getDeliveryNote, getDeliveryPaper, getSalesOrder, listDeliveryNoteHistory, updateDeliveryNote,
} from '@/api'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  BaseBackHeader, BaseCheckbox, BasePageLoading, BaseTabs, BaseTitleCard, BaseFormGrid, BaseFormItem, BaseInput, BaseTextarea, BaseFormDialog,
} from '@/components/base'
import DatePicker from '@/components/DatePicker.vue'
import DeliveryItems from '@/components/DeliveryItems.vue'
import DeliveryPrint from '@/components/DeliveryPrint.vue'
import DocCompareDialog from '@/components/DocCompareDialog.vue'
import DocLink from '@/components/DocLink.vue'
import HistoryTable from '@/components/HistoryTable.vue'
import { useAction } from '@/composables/useAction'
import { useDirty } from '@/composables/useDirty'
import { useDocHistory } from '@/composables/useDocHistory'
import { isZero } from '@/lib/docItem'
import { errorText } from '@/lib/errors'
import { quantity } from '@/lib/format'
import { NOTE_VARIANT } from '@/lib/order'
import { pageReady } from '@/lib/pageReady'
import { toScaled } from '@/lib/pricing'
import { openPrint } from '@/lib/print'
import { showFirstError } from '@/lib/scroll'

const COMPARE_FIELDS = [
  ['單號', (n) => n.number],
  ['狀態', (n) => n.status_label],
  ['訂單', (n) => n.order_number],
  ['客戶', (n) => n.customer_name],
  ['出貨日', (n) => n.ship_date],
  ['送貨地址', (n) => n.ship_address],
  ['聯絡人', (n) => n.contact],
  ['電話', (n) => n.phone],
  ['備註', (n) => n.note],
]
const route = useRoute()
const router = useRouter()

const page = ref(null)
const note = ref(null)
const order = ref(null)
const form = ref({ ship_date: '', ship_address: '', contact: '', phone: '', note: '', quantities: {} })
const errors = ref({})
const { logs: history, comparison, load: loadHistory, compareLogs } = useDocHistory({ list: listDeliveryNoteHistory, compare: compareDeliveryNote })
const tabs = computed(() => [
  { key: 'detail', label: '銷貨單明細' },
  ...(note.value ? [{ key: 'history', label: '異動紀錄' }] : []),
])
const tab = ref('detail')
const loading = ref(false)
const failed = ref('')
const { busy, run } = useAction()

const editable = computed(() => note.value?.status !== 'CANCELLED')
const scaled = (text) => (!String(text ?? '').trim() || isZero(text) ? 0 : toScaled(text, 2, 100_000_000))
const rows = computed(() => {
  if (!order.value) return []
  if (!editable.value) return note.value.items
  const mine = new Map(note.value?.items.map((item) => [item.sales_order_item_id, item.quantity_hundredths]))
  return order.value.items
    .map((item) => ({
      ...item,
      available: item.quantity_hundredths - item.shipped_hundredths + (mine.get(item.sales_order_item_id) ?? 0),
      quantity_hundredths: scaled(form.value.quantities[item.sales_order_item_id]),
    }))
    .filter((item) => item.available > 0)
})
const payload = computed(() => {
  const f = form.value
  return {
    ship_date: f.ship_date,
    ship_address: f.ship_address.trim(),
    contact: f.contact.trim(),
    phone: f.phone.trim(),
    note: f.note.trim(),
    items: rows.value
      .filter((row) => row.quantity_hundredths !== 0)
      .map(({ sales_order_item_id, quantity_hundredths }) => ({ sales_order_item_id, quantity_hundredths })),
  }
})
const { dirty, markSaved } = useDirty(payload)

function fill(source) {
  const { ship_date, ship_address, contact, phone, note: remark, items } = source
  form.value = {
    ship_date, ship_address, contact, phone, note: remark,
    quantities: Object.fromEntries(items.map((item) => [item.sales_order_item_id, String(item.quantity_hundredths / 100)])),
  }
  markSaved()
  errors.value = {}
}
async function show(found) {
  const source = await getSalesOrder(found.sales_order_id)
  order.value = source
  note.value = found
  fill(found)
}

let seq = 0
async function load() {
  if (!['delivery-new', 'delivery'].includes(route.name)) return
  const id = route.params.id
  if (id && String(note.value?.id) === id) return
  const mine = ++seq
  failed.value = ''
  history.value = []
  tab.value = 'detail'
  note.value = null
  order.value = null
  loading.value = true
  try {
    if (id) {
      const found = await getDeliveryNote(id)
      if (mine !== seq) return
      await show(found)
      loadHistory(found.id)
    } else {
      const from = Number(route.query.order)
      if (!from) {
        failed.value = '要從訂單按「部分出貨」才能開銷貨單'
        return
      }
      const [blank, source] = await Promise.all([getBlankDeliveryNote(from), getSalesOrder(from)])
      if (mine !== seq) return
      order.value = source
      fill(blank)
    }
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
  const wrong = {}
  for (const row of rows.value) {
    if (row.quantity_hundredths === null) wrong[row.sales_order_item_id] = '這次出的數量要是數字，最多兩位小數'
    else if (row.quantity_hundredths > row.available) wrong[row.sales_order_item_id] = `只剩 ${quantity(row.available)} 還沒出；客戶要多拿，先改訂單的數量`
  }
  if (!form.value.ship_date) e.ship_date = '要選出貨日'
  if (Object.keys(wrong).length) e.rows = wrong
  else if (!payload.value.items.length) e.items = '至少要有一項這次出的數量'
  errors.value = e
  const ok = !Object.keys(e).length
  if (!ok) {
    tab.value = 'detail'
    showFirstError(page.value)
  }
  return ok
}
async function persist() {
  const id = note.value?.id
  await show(id ? await updateDeliveryNote(id, payload.value) : await createDeliveryNote({ ...payload.value, sales_order_id: order.value.id }))
  if (!id) await router.replace(`/deliveries/${note.value.id}`)
  loadHistory(note.value.id)
}
function save() {
  if (check()) run(persist, note.value ? '已儲存' : '已出貨')
}

const paper = ref(null)
const printDialog = ref({ open: false, amounts: true })
function askPrint() {
  if (!dirty.value || check()) printDialog.value.open = true
}
async function print() {
  const ok = await run(async () => {
    if (dirty.value) await persist()
    const found = await getDeliveryPaper(note.value.id)
    paper.value = { ...found, amounts: printDialog.value.amounts }
  })
  if (!ok) return
  printDialog.value.open = false
  await nextTick()
  await openPrint(`銷貨單 ${note.value.number}`, () => { paper.value = null })
}

const cancelDialog = ref({ open: false, reason: '', error: '' })
async function cancel() {
  const reason = cancelDialog.value.reason.trim()
  cancelDialog.value.error = reason ? '' : '作廢要填原因'
  if (!reason) return
  const ok = await run(async () => {
    await show(await cancelDeliveryNote(note.value.id, reason))
    loadHistory(note.value.id)
  }, '已作廢')
  if (ok) cancelDialog.value.open = false
}

await pageReady(loaded)
</script>

<template>
  <div ref="page" class="space-y-4">
    <BaseBackHeader :title="note ? `銷貨單 ${note.number}` : '部分出貨'" fallback="/deliveries">
      <Badge v-if="note" :variant="NOTE_VARIANT[note.status]">{{ note.status_label }}</Badge>
      <span v-if="note && dirty" class="text-sm max-md:hidden text-muted-foreground">有改動還沒儲存</span>
      <template v-if="!loading && !failed && editable" #actions>
        <template v-if="note">
          <Button size="sm" variant="outline" :disabled="busy" @click="cancelDialog = { open: true, reason: '', error: '' }">作廢</Button>
          <Button size="sm" variant="outline" :disabled="busy" @click="askPrint">列印</Button>
        </template>
        <Button size="sm" :disabled="busy || (!!note && !dirty)" @click="save">{{ note ? '儲存' : '出貨' }}</Button>
      </template>
    </BaseBackHeader>

    <BasePageLoading v-if="loading || failed" :failed="failed" />
    <template v-else>
      <BaseTitleCard v-if="!editable" title="作廢原因"><p class="text-sm">{{ note.cancel_reason }}</p></BaseTitleCard>

      <div class="card-surface">
        <BaseTabs v-model="tab" :tabs="tabs" aria-label="銷貨單內容" />
        <div v-if="tab === 'history'" class="p-card"><HistoryTable :logs="history" doc-name="銷貨單" :comparing="comparison.busy" @compare="compareLogs(note.id, $event)" /></div>
        <div v-else class="card-stack">
          <BaseTitleCard title="基本資料">
            <BaseFormGrid :columns="3">
              <BaseFormItem label="訂單" :span="3"><DocLink doc="訂單" :number="order.number" :to="`/orders/${order.id}`" /></BaseFormItem>
              <BaseFormItem label="客戶"><BaseInput :model-value="note?.customer_name ?? order.customer_name" disabled /></BaseFormItem>
              <BaseFormItem label="採購單號"><BaseInput :model-value="order.customer_po" disabled /></BaseFormItem>
              <BaseFormItem label="出貨日" required :error="errors.ship_date"><DatePicker v-model="form.ship_date" :disabled="!editable" /></BaseFormItem>
              <BaseFormItem label="送貨地址"><BaseInput v-model="form.ship_address" maxlength="200" autocomplete="off" :disabled="!editable" /></BaseFormItem>
              <BaseFormItem label="聯絡人"><BaseInput v-model="form.contact" maxlength="50" autocomplete="off" :disabled="!editable" /></BaseFormItem>
              <BaseFormItem label="電話"><BaseInput v-model="form.phone" maxlength="50" autocomplete="off" :disabled="!editable" /></BaseFormItem>
              <BaseFormItem label="備註" :span="3"><BaseTextarea v-model="form.note" maxlength="500" :rows="2" :disabled="!editable" /></BaseFormItem>
            </BaseFormGrid>
          </BaseTitleCard>
          <BaseTitleCard title="品項">
            <DeliveryItems
              v-model:quantities="form.quantities"
              :rows="rows"
              :cai-mm2="order.cai_mm2"
              :tax-included="order.tax_included"
              :editable="editable"
              :errors="errors.rows"
              :empty-error="errors.items"
            />
          </BaseTitleCard>
        </div>
      </div>
    </template>

    <BaseFormDialog v-model:open="printDialog.open" title="列印銷貨單" confirm-text="列印" :loading="busy" width="460px" @confirm="print">
      <BaseCheckbox v-model="printDialog.amounts" label="印單價和金額" />
    </BaseFormDialog>
    <BaseFormDialog v-model:open="cancelDialog.open" title="作廢銷貨單" confirm-text="作廢" cancel-text="關閉" confirm-variant="danger" :loading="busy" width="460px" @confirm="cancel">
      <p class="mb-4 text-sm text-muted-foreground">作廢後不能復原，這次出的數量會加回訂單的未出。</p>
      <BaseFormGrid>
        <BaseFormItem label="作廢原因" required :error="cancelDialog.error">
          <BaseInput v-model="cancelDialog.reason" maxlength="200" autocomplete="off" :error="!!cancelDialog.error" />
        </BaseFormItem>
      </BaseFormGrid>
    </BaseFormDialog>
    <DocCompareDialog v-model:open="comparison.open" doc="note" :number="note?.number" :fields="COMPARE_FIELDS" :result="comparison.result" />
    <DeliveryPrint v-if="paper" :paper="paper" />
  </div>
</template>
