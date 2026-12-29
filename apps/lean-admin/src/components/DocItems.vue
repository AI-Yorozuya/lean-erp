<script setup>
import { computed, ref } from 'vue'
import { Copy, Pencil, Plus, Trash2 } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { BaseIconButton, BaseInput, BaseTable } from '@/components/base'
import DatePicker from '@/components/DatePicker.vue'
import DocItemDialog from '@/components/DocItemDialog.vue'
import { useDevice } from '@/composables/useDevice'
import { itemErrors, itemPayload } from '@/lib/docItem'
import { money, quantity } from '@/lib/format'
import { lineOf, measureText, perText, perUnit, sizeText } from '@/lib/pricing'
import { price, totalsOf } from '@/lib/quote'

const props = defineProps({
  customerId: { type: Number, default: null },
  quoteId: { type: Number, default: null },
  caiMm2: { type: Number, required: true },
  taxIncluded: Boolean,
  editable: Boolean,
  adjustable: Boolean,
  dueDates: Boolean,
  emptyError: { type: String, default: '' },
  showErrors: Boolean,
})
const items = defineModel('items', { type: Array, required: true })

const { isMobile } = useDevice()
const payload = computed(() => items.value.map(itemPayload))
const lines = computed(() => payload.value.map((i) => lineOf(i, props.caiMm2)))
const totals = computed(() => totalsOf(lines.value, props.taxIncluded))
const columns = computed(() => [
  { key: 'no', label: '#', width: '40px', card: 'lead' },
  { key: 'name', label: '品名', minWidth: '99px', grow: true, card: 'title' },
  { key: 'spec', label: '規格', minWidth: '99px', grow: true, card: 'text' },
  { key: 'size', label: '尺寸', width: '114px', card: 'text' },
  { key: 'measure', label: '計量', width: '84px', align: 'right', card: 'text' },
  { key: 'rate', label: '計價', width: '114px', align: 'right', half: true },
  { key: 'piece', label: '單價', width: '96px', align: 'right', half: true },
  { key: 'quantity', label: '數量', width: '70px', align: 'right', half: true },
  { key: 'unit', label: '單位', width: '48px', align: 'center', card: 'hide' },
  { key: 'amount', label: '金額', width: '100px', align: 'right', half: true },
  ...(props.dueDates ? [{ key: 'due_date', label: '交期', width: '126px' }] : []),
  ...(props.editable ? [{ key: 'actions', label: '操作', width: '94px', align: 'center' }] : []),
])
const rowErrors = computed(() => payload.value.map(itemErrors))
const wrongRows = computed(() => (props.showErrors ? rowErrors.value.flatMap((e, i) => Object.values(e).map((text) => `第 ${i + 1} 項的${text}`)) : []))
const rows = computed(() =>
  payload.value.map((item, i) => ({
    ...item,
    size: sizeText(item),
    measure: measureText(item, lines.value[i]),
    piece_cents: lines.value[i]?.piece_cents,
    amount: lines.value[i]?.amount,
  })),
)
const itemDialog = ref({ open: false, index: null, item: null, copying: false, added: false })
function openItem(index = null, copying = false) {
  itemDialog.value = { open: true, index: copying ? null : index, item: items.value[index] ?? null, copying, added: false }
}
const itemTable = ref(null)
const copyButtons = []
function saveItem(item) {
  const { index } = itemDialog.value
  if (index !== null) {
    items.value[index] = item
    return
  }
  items.value.push(item)
  itemDialog.value.added = true
}
function showAdded(event) {
  if (!itemDialog.value.added) return
  if (itemDialog.value.copying) {
    event.preventDefault()
    copyButtons[items.value.length - 1].$el.focus({ preventScroll: true })
  }
  itemTable.value.scrollToEnd()
}
</script>

<template>
  <div>
    <div v-if="editable" class="mb-3 flex justify-end">
      <Button variant="outline" size="sm" class="w-btn-add" :disabled="items.length >= 100" @click="openItem()"><Plus class="size-4" />新增品項</Button>
    </div>
    <BaseTable ref="itemTable" class="item-table" grid max-height="490px" :columns="columns" :data="rows">
      <template #empty><span :class="{ 'text-destructive': emptyError }" :role="emptyError ? 'alert' : undefined">{{ emptyError || '還沒有品項，按「新增品項」' }}</span></template>
      <template #no="{ index }"><span class="text-muted-foreground tabular-nums">{{ index + 1 }}</span></template>
      <template #name="{ value }"><span class="font-medium">{{ value }}</span></template>
      <template #size="{ value }"><span class="whitespace-nowrap tabular-nums">{{ value || '-' }}</span></template>
      <template #measure="{ value }"><span class="whitespace-nowrap tabular-nums">{{ value || '-' }}</span></template>
      <template #rate="{ row, index }">
        <BaseInput v-if="editable && perUnit(row.pricing)" v-model="items[index].unit_price" compact :aria-label="`第 ${index + 1} 項計價`" inputmode="decimal" autocomplete="off" :error="!!rowErrors[index]?.unit_price"><template #append>{{ perUnit(row.pricing) }}</template></BaseInput>
        <BaseInput v-else-if="editable" compact model-value="-" :aria-label="`第 ${index + 1} 項計價`" disabled />
        <span v-else-if="perUnit(row.pricing)" class="tabular-nums">{{ price(row.unit_price_cents) }}<span class="text-muted-foreground">{{ perText(row.pricing) }}</span></span>
        <span v-else>-</span>
      </template>
      <template #piece="{ row, index }">
        <BaseInput v-if="editable && perUnit(row.pricing)" compact :model-value="row.piece_cents === undefined ? '-' : price(row.piece_cents)" :aria-label="`第 ${index + 1} 項單價`" disabled />
        <BaseInput v-else-if="editable" v-model="items[index].unit_price" compact :aria-label="`第 ${index + 1} 項單價`" inputmode="decimal" autocomplete="off" :error="!!rowErrors[index]?.unit_price" />
        <span v-else class="tabular-nums">{{ row.piece_cents === undefined ? '-' : `$${price(row.piece_cents)}` }}</span>
      </template>
      <template #quantity="{ row, index }">
        <BaseInput v-if="editable || adjustable" v-model="items[index].quantity" compact :aria-label="`第 ${index + 1} 項數量`" inputmode="decimal" autocomplete="off" :error="!!rowErrors[index]?.quantity"><template v-if="isMobile && row.unit" #append>{{ row.unit }}</template></BaseInput>
        <span v-else class="tabular-nums">{{ quantity(row.quantity_hundredths) }}{{ isMobile ? ` ${row.unit}` : '' }}</span>
      </template>
      <template #amount="{ value }"><span class="tabular-nums">{{ money(value) || '-' }}</span></template>
      <template #due_date="{ index }">
        <DatePicker v-if="editable || adjustable" v-model="items[index].due_date" compact placeholder="未填" :label="`第 ${index + 1} 項交期`" />
        <span v-else class="whitespace-nowrap tabular-nums">{{ items[index].due_date || '-' }}</span>
      </template>
      <template #actions="{ index }">
        <div class="-mx-2 flex items-center justify-center">
          <BaseIconButton :icon="Pencil" :label="`編輯第 ${index + 1} 項`" title="編輯" compact @click="openItem(index)" />
          <BaseIconButton :ref="(button) => (copyButtons[index] = button)" :icon="Copy" :label="`複製第 ${index + 1} 項`" title="複製" compact :disabled="items.length >= 100" @click="openItem(index, true)" />
          <BaseIconButton :icon="Trash2" :label="`移除第 ${index + 1} 項`" title="刪除" danger compact @click="items.splice(index, 1)" />
        </div>
      </template>
    </BaseTable>
    <ul v-if="wrongRows.length" class="mt-2 text-xs text-destructive" role="alert"><li v-for="text in wrongRows" :key="text">{{ text }}</li></ul>
    <div class="-mx-card mt-card -mb-card grid border-t border-border sm:grid-cols-[1fr_360px]">
      <slot><div /></slot>
      <dl class="totals">
        <template v-if="!taxIncluded">
          <dt>小計</dt><dd>{{ money(totals.subtotal) }}</dd>
          <dt>營業稅 5%</dt><dd>{{ money(totals.tax) }}</dd>
        </template>
        <dt>{{ taxIncluded ? '總計（含稅）' : '總計' }}</dt>
        <dd class="grand" data-testid="total">{{ money(totals.total) }}</dd>
      </dl>
    </div>
    <DocItemDialog
      v-model:open="itemDialog.open"
      :item="itemDialog.item"
      :editing="itemDialog.index !== null"
      :customer-id="customerId"
      :quote-id="quoteId"
      :tax-included="taxIncluded"
      :cai-mm2="caiMm2"
      @save="saveItem"
      @close-auto-focus="showAdded"
    />
  </div>
</template>

<style scoped>
.totals {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 8px 12px;
  align-content: center;
  align-items: center;
  padding: var(--spacing-card);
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
