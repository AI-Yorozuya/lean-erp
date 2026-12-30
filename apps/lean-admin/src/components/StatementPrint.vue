<script setup>
import { computed } from 'vue'
import { day, money, num } from '@/lib/format'

const props = defineProps({ statement: { type: Object, required: true } })
const company = computed(() => props.statement.company)
const contacts = computed(() =>
  [
    ['統編', company.value.tax_id],
    ['電話', company.value.phone],
    ['地址', company.value.address],
  ].filter(([, value]) => value),
)
const info = computed(() => {
  const s = props.statement
  return [
    ['客戶', s.customer_name, '結帳月份', s.month.replace('-', ' 年 ') + ' 月'],
    ['統編', s.tax_id, '期間', `${day(s.from)} 到 ${day(s.to)}`],
    ['地址', s.address, '付款期限', day(s.due_date) || s.payment_terms],
  ]
})
</script>

<template>
  <Teleport to="body">
    <article class="print-doc" aria-label="對帳單列印">
      <header class="pd-head">
        <p class="pd-company">{{ company.name }}</p>
        <p class="pd-sub"><span v-for="[label, value] in contacts" :key="label">{{ label }}：{{ value }}</span></p>
      </header>
      <h1 class="pd-title">對帳單</h1>
      <table class="pd-info">
        <tbody>
          <tr v-for="[left, leftValue, right, rightValue] in info" :key="left">
            <th>{{ left }}</th><td>{{ leftValue }}</td><th>{{ right }}</th><td>{{ rightValue }}</td>
          </tr>
        </tbody>
      </table>
      <table class="pd-items">
        <thead>
          <tr><th class="pd-no">項次</th><th>出貨日</th><th>銷貨單號</th><th>採購單號</th><th class="r">金額</th><th class="r">已收</th><th class="r">未收</th></tr>
        </thead>
        <tbody>
          <tr v-for="(item, i) in statement.items" :key="item.id">
            <td class="pd-no">{{ i + 1 }}</td><td>{{ day(item.ship_date) }}</td><td>{{ item.number }}</td><td>{{ item.customer_po }}</td>
            <td class="r">{{ num(item.total) }}</td><td class="r">{{ num(item.received + item.short) }}</td><td class="r">{{ num(item.unpaid) }}</td>
          </tr>
          <tr v-if="!statement.items.length"><td colspan="7">這一期沒有出貨</td></tr>
        </tbody>
      </table>
      <section class="pd-end">
        <div class="pd-sum">
          <div class="pd-note"><p class="pd-note-title">說明</p><p>金額含稅。核對後如有不符，請在付款期限前告知。</p></div>
          <dl class="pd-totals">
            <dt>本期金額</dt><dd>{{ money(statement.sums.total) }}</dd>
            <dt>已收</dt><dd>{{ money(statement.sums.received + statement.sums.short) }}</dd>
            <dt class="pd-total">本期未收</dt><dd class="pd-total">{{ money(statement.sums.unpaid) }}</dd>
          </dl>
        </div>
        <div class="pd-sign"><div class="pd-right"><p>客戶簽章</p></div></div>
      </section>
    </article>
  </Teleport>
</template>
