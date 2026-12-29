<script setup>
import { computed } from 'vue'
import { BaseInput, BaseTable } from '@/components/base'
import DocTotals from '@/components/DocTotals.vue'
import { useDevice } from '@/composables/useDevice'
import { money, quantity } from '@/lib/format'
import { lineOf, sizeText } from '@/lib/pricing'
import { price, totalsOf } from '@/lib/quote'

const props = defineProps({
  rows: { type: Array, required: true },
  caiMm2: { type: Number, required: true },
  taxIncluded: Boolean,
  editable: Boolean,
  errors: { type: Object, default: () => ({}) },
  emptyError: { type: String, default: '' },
})
const quantities = defineModel('quantities', { type: Object, required: true })

const { isMobile } = useDevice()
const lines = computed(() => props.rows.map((row) => lineOf(row, props.caiMm2)))
const totals = computed(() => totalsOf(lines.value, props.taxIncluded))
const data = computed(() => props.rows.map((row, i) => ({ ...row, size: sizeText(row), piece_cents: lines.value[i]?.piece_cents, amount: lines.value[i]?.amount })))
const columns = computed(() => [
  { key: 'no', label: '#', width: '40px', card: 'lead' },
  { key: 'name', label: '品名', minWidth: '110px', grow: true, card: 'title' },
  { key: 'spec', label: '規格', minWidth: '110px', grow: true, card: 'text' },
  { key: 'size', label: '尺寸', width: '120px', card: 'text' },
  { key: 'piece', label: '單價', width: '100px', align: 'right', half: true },
  ...(props.editable ? [{ key: 'available', label: '可出', width: '90px', align: 'right', half: true }] : []),
  { key: 'quantity', label: '這次出', width: '100px', align: 'right', half: true },
  { key: 'unit', label: '單位', width: '60px', align: 'center', card: 'hide' },
  { key: 'amount', label: '金額', width: '110px', align: 'right', half: true },
])
</script>

<template>
  <div>
    <BaseTable grid max-height="490px" :columns="columns" :data="data">
      <template #no="{ index }"><span class="text-muted-foreground tabular-nums">{{ index + 1 }}</span></template>
      <template #name="{ value }"><span class="font-medium">{{ value }}</span></template>
      <template #size="{ value }"><span class="whitespace-nowrap tabular-nums">{{ value || '-' }}</span></template>
      <template #piece="{ row }"><span class="tabular-nums">{{ row.piece_cents === undefined ? '-' : `$${price(row.piece_cents)}` }}</span></template>
      <template #available="{ value }"><span class="tabular-nums">{{ quantity(value) }}</span></template>
      <template #quantity="{ row, index }">
        <BaseInput v-if="editable" v-model="quantities[row.sales_order_item_id]" compact :aria-label="`第 ${index + 1} 項這次出`" inputmode="decimal" autocomplete="off" :error="!!errors[row.sales_order_item_id]"><template v-if="isMobile && row.unit" #append>{{ row.unit }}</template></BaseInput>
        <span v-else class="tabular-nums">{{ quantity(row.quantity_hundredths) }}{{ isMobile ? ` ${row.unit}` : '' }}</span>
      </template>
      <template #amount="{ value }"><span class="tabular-nums">{{ money(value) || '-' }}</span></template>
    </BaseTable>
    <ul v-if="emptyError || Object.keys(errors).length" class="mt-2 text-xs text-destructive" role="alert">
      <li v-if="emptyError">{{ emptyError }}</li>
      <template v-for="(row, i) in rows" :key="row.sales_order_item_id"><li v-if="errors[row.sales_order_item_id]">第 {{ i + 1 }} 項{{ errors[row.sales_order_item_id] }}</li></template>
    </ul>
    <DocTotals :totals="totals" :tax-included="taxIncluded" />
  </div>
</template>
