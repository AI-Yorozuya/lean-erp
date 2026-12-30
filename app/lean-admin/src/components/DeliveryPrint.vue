<script setup>
import { computed } from 'vue'
import { day, money, num, quantity } from '@/lib/format'
import { sizeText } from '@/lib/pricing'
import { price } from '@/lib/quote'

const props = defineProps({ paper: { type: Object, required: true } })
const note = computed(() => props.paper.note)
const company = computed(() => props.paper.company)
const amounts = computed(() => props.paper.amounts)
const sized = computed(() => note.value.items.some((item) => sizeText(item)))
const contacts = computed(() =>
  [
    ['統編', company.value.tax_id],
    ['電話', company.value.phone],
    ['地址', company.value.address],
  ].filter(([, value]) => value),
)
const info = computed(() => [
  ['客戶', note.value.customer_name, '單號', note.value.number],
  ['統編', note.value.customer_tax_id, '出貨日', day(note.value.ship_date)],
  ['聯絡人', note.value.contact, '訂單', note.value.order_number],
  ['電話', note.value.phone, '採購單號', note.value.customer_po],
  ['送貨地址', note.value.ship_address, '業務', note.value.staff_name],
])
</script>

<template>
  <Teleport to="body">
    <article class="print-doc" aria-label="銷貨單列印">
      <header class="pd-head">
        <p class="pd-company">{{ company.name }}</p>
        <p class="pd-sub"><span v-for="[label, value] in contacts" :key="label">{{ label }}：{{ value }}</span></p>
      </header>
      <h1 class="pd-title">銷貨單</h1>
      <table class="pd-info">
        <tbody>
          <tr v-for="[left, leftValue, right, rightValue] in info" :key="left">
            <th>{{ left }}</th><td>{{ leftValue }}</td><th>{{ right }}</th><td>{{ rightValue }}</td>
          </tr>
        </tbody>
      </table>
      <table class="pd-items">
        <thead>
          <tr><th class="pd-no">項次</th><th>品名</th><th>規格</th><th v-if="sized">尺寸（公厘）</th><th class="r">數量</th><th>單位</th><template v-if="amounts"><th class="r">單價</th><th class="r">金額</th></template></tr>
        </thead>
        <tbody>
          <tr v-for="(item, i) in note.items" :key="i">
            <td class="pd-no">{{ i + 1 }}</td><td>{{ item.name }}</td><td>{{ item.spec }}</td><td v-if="sized">{{ sizeText(item) }}</td>
            <td class="r">{{ quantity(item.quantity_hundredths) }}</td><td>{{ item.unit }}</td>
            <template v-if="amounts"><td class="r">{{ price(item.piece_cents) }}</td><td class="r">{{ num(item.amount) }}</td></template>
          </tr>
        </tbody>
      </table>
      <section class="pd-end">
        <div class="pd-sum">
          <div class="pd-note"><template v-if="note.note"><p class="pd-note-title">備註</p><p>{{ note.note }}</p></template></div>
          <dl v-if="amounts" class="pd-totals">
            <template v-if="!note.tax_included">
              <dt>小計</dt><dd>{{ money(note.subtotal) }}</dd>
              <dt>營業稅 5%</dt><dd>{{ money(note.tax) }}</dd>
            </template>
            <dt class="pd-total">{{ note.tax_included ? '總計（含稅）' : '總計' }}</dt><dd class="pd-total">{{ money(note.total) }}</dd>
          </dl>
        </div>
        <div class="pd-sign"><div class="pd-right"><p>客戶簽收</p></div></div>
      </section>
    </article>
  </Teleport>
</template>
