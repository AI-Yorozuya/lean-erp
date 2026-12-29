<script setup>
import { computed } from 'vue'
import { BaseTable, BaseTitleCard } from '@/components/base'
import RelatedDocs from '@/components/RelatedDocs.vue'
import { quantity } from '@/lib/format'
import { sizeText } from '@/lib/pricing'

const props = defineProps({ order: { type: Object, required: true }, unsaved: Boolean })

const COLUMNS = [
  { key: 'no', label: '#', width: '40px', card: 'lead' },
  { key: 'name', label: '品名', minWidth: '120px', grow: true, card: 'title' },
  { key: 'spec', label: '規格', minWidth: '120px', grow: true, card: 'text' },
  { key: 'size', label: '尺寸', width: '120px', card: 'text' },
  { key: 'ordered', label: '訂購', width: '90px', align: 'right', half: true },
  { key: 'shipped', label: '已出', width: '90px', align: 'right', half: true },
  { key: 'left', label: '未出', width: '90px', align: 'right', half: true },
  { key: 'unit', label: '單位', width: '60px', align: 'center', half: true },
]
const rows = computed(() =>
  props.order.items.map((item, i) => ({
    id: item.sales_order_item_id,
    no: i + 1,
    name: item.name,
    spec: item.spec,
    size: sizeText(item),
    ordered: quantity(item.quantity_hundredths),
    shipped: quantity(item.shipped_hundredths),
    left: quantity(item.quantity_hundredths - item.shipped_hundredths),
    unit: item.unit,
  })),
)
</script>

<template>
  <div class="card-stack">
    <BaseTitleCard title="出貨數量">
      <BaseTable grid :columns="COLUMNS" :data="rows">
        <template #name="{ value }"><span class="font-medium">{{ value }}</span></template>
        <template v-for="key in ['no', 'size', 'ordered', 'shipped']" :key="key" #[key]="{ value }"><span class="whitespace-nowrap tabular-nums">{{ value || '-' }}</span></template>
        <template #left="{ value }"><span class="tabular-nums" :class="value !== '0' && 'font-semibold'">{{ value }}</span></template>
      </BaseTable>
    </BaseTitleCard>
    <BaseTitleCard title="銷貨單">
      <RelatedDocs kind="deliveries" :filter="{ sales_order_id: order.id }" :unsaved="unsaved" />
    </BaseTitleCard>
  </div>
</template>
