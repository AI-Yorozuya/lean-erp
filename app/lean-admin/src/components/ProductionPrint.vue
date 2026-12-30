<script setup>
import { computed } from 'vue'
import { encode } from 'uqr'
import { day, quantity } from '@/lib/format'
import { sizeText } from '@/lib/pricing'

const props = defineProps({ production: { type: Object, required: true } })
const sized = computed(() => props.production.items.some((item) => sizeText(item)))
const qr = computed(() => encode(`${window.location.origin}/production/${props.production.id}`, { border: 0 }))
const dots = computed(() => qr.value.data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join(''))
</script>

<template>
  <Teleport to="body">
    <article class="print-doc" aria-label="生產單列印">
      <div class="pd-with-code">
        <div>
          <h1 class="pd-title">生產單</h1>
          <table class="pd-info">
            <tbody>
              <tr><th>訂單</th><td>{{ production.number }}</td><th>交期</th><td>{{ day(production.due_date) }}</td></tr>
              <tr><th>客戶</th><td>{{ production.customer_name }}</td><th>業務</th><td>{{ production.staff_name }}</td></tr>
              <tr><th>站別</th><td colspan="3">{{ production.stations.map((s) => s.station_name).join(' → ') }}</td></tr>
            </tbody>
          </table>
        </div>
        <figure class="pd-code">
          <svg :viewBox="`0 0 ${qr.size} ${qr.size}`" shape-rendering="crispEdges" role="img" aria-label="QR 碼"><path :d="dots" fill="#000" /></svg>
          <figcaption>手機掃描，按完成</figcaption>
        </figure>
      </div>
      <table class="pd-items">
        <thead>
          <tr><th class="pd-no">項次</th><th>品名</th><th>規格</th><th v-if="sized">尺寸（公厘）</th><th class="r">數量</th><th>單位</th><th>交期</th></tr>
        </thead>
        <tbody>
          <tr v-for="(item, i) in production.items" :key="item.sales_order_item_id">
            <td class="pd-no">{{ i + 1 }}</td><td>{{ item.name }}</td><td>{{ item.spec }}</td><td v-if="sized">{{ sizeText(item) }}</td>
            <td class="r">{{ quantity(item.quantity_hundredths) }}</td><td>{{ item.unit }}</td><td>{{ day(item.due_date) }}</td>
          </tr>
        </tbody>
      </table>
    </article>
  </Teleport>
</template>
