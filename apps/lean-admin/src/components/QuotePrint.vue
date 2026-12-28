<script setup>
import { computed } from 'vue'
import { day, money, num } from '@/lib/format'
import { measureText, perText, sizeText } from '@/lib/pricing'
import { price } from '@/lib/quote'

const props = defineProps({ paper: { type: Object, required: true } })
const quote = computed(() => props.paper.quote)
const company = computed(() => props.paper.company)
const customer = computed(() => props.paper.customer)
const quantity = (hundredths) => (hundredths / 100).toLocaleString('zh-TW')
const sized = computed(() => quote.value.items.some((item) => item.pricing !== 'COUNT'))
const contacts = computed(() =>
  [
    ['統編', company.value.tax_id],
    ['電話', company.value.phone],
    ['地址', company.value.address],
  ].filter(([, value]) => value),
)
const info = computed(() => [
  ['客戶', customer.value.name, '單號', quote.value.number],
  ['統編', customer.value.tax_id, '報價日', day(quote.value.quote_date)],
  ['聯絡人', customer.value.contact, '有效期', day(quote.value.valid_until)],
  ['電話', customer.value.phone, '業務', quote.value.staff_name],
  ['交期', quote.value.delivery, '付款條件', quote.value.payment_terms],
])
</script>

<template>
  <Teleport to="body">
    <article class="print-doc" aria-label="報價單列印">
      <p v-if="quote.status === 'DRAFT'" class="pd-watermark">草稿</p>
      <header class="pd-head">
        <p class="pd-company">{{ company.name }}</p>
        <p class="pd-sub"><span v-for="[label, value] in contacts" :key="label">{{ label }}：{{ value }}</span></p>
      </header>
      <h1 class="pd-title">報價單</h1>
      <table class="pd-info">
        <tbody>
          <tr v-for="[left, leftValue, right, rightValue] in info" :key="left">
            <th>{{ left }}</th><td>{{ leftValue }}</td><th>{{ right }}</th><td>{{ rightValue }}</td>
          </tr>
        </tbody>
      </table>
      <table class="pd-items">
        <thead>
          <tr><th class="pd-no">項次</th><th>品名</th><th>規格</th><template v-if="sized"><th>尺寸（公厘）</th><th class="r">計量</th><th class="r">計價</th></template><th class="r">數量</th><th>單位</th><th class="r">單價</th><th class="r">金額</th></tr>
        </thead>
        <tbody>
          <tr v-for="(item, i) in quote.items" :key="i">
            <td class="pd-no">{{ i + 1 }}</td><td>{{ item.name }}</td><td>{{ item.spec }}</td>
            <template v-if="sized"><td>{{ sizeText(item) }}</td><td class="r">{{ measureText(item, item) }}</td><td class="r"><template v-if="perText(item.pricing)">{{ price(item.unit_price_cents) }}{{ perText(item.pricing) }}</template></td></template>
            <td class="r">{{ quantity(item.quantity_hundredths) }}</td><td>{{ item.unit }}</td><td class="r">{{ price(item.piece_cents) }}</td><td class="r">{{ num(item.amount) }}</td>
          </tr>
        </tbody>
      </table>
      <section class="pd-end">
        <div class="pd-sum">
          <div class="pd-note"><template v-if="quote.note"><p class="pd-note-title">備註</p><p>{{ quote.note }}</p></template></div>
          <dl class="pd-totals">
            <template v-if="!quote.tax_included">
              <dt>小計</dt><dd>{{ money(quote.subtotal) }}</dd>
              <dt>營業稅 5%</dt><dd>{{ money(quote.tax) }}</dd>
            </template>
            <dt class="pd-total">{{ quote.tax_included ? '總計（含稅）' : '總計' }}</dt><dd class="pd-total">{{ money(quote.total) }}</dd>
          </dl>
        </div>
        <p v-if="company.terms" class="pd-terms">{{ company.terms }}</p>
        <div class="pd-sign">
          <div><p>報價公司</p><img v-if="company.stamp" :src="company.stamp" alt="公司章" /></div>
          <div><p>客戶簽回</p></div>
        </div>
      </section>
    </article>
  </Teleport>
</template>
