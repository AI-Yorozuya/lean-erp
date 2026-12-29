<script setup>
// 畫面：報價單版本比對對話框
import { computed, ref } from 'vue'
import { BaseCheckbox, BaseFormDialog } from '@/components/base'
import { useDevice } from '@/composables/useDevice'
import { localTime, money, quantity } from '@/lib/format'
import { perUnit, sizeText } from '@/lib/pricing'
import { price } from '@/lib/quote'

const props = defineProps({ open: Boolean, number: { type: String, default: '' }, result: { type: Object, default: null } })
const emit = defineEmits(['update:open'])

const { isMobile } = useDevice()
const onlyChanged = ref(false)

const FIELDS = [
  ['狀態', (q) => q.status_label],
  ['客戶', (q) => q.customer_name],
  ['報價日', (q) => q.quote_date],
  ['有效期', (q) => q.valid_until],
  ['交期', (q) => q.delivery],
  ['付款條件', (q) => q.payment_terms],
  ['單價', (q) => (q.tax_included ? '含稅' : '未稅，另加 5%')],
  ['備註', (q) => q.note],
]
const TOTALS = [
  ['小計', (q) => q.subtotal],
  ['營業稅', (q) => q.tax],
  ['總計', (q) => q.total],
]
const ITEM_HEAD = ['品名', '計價', '數量', '金額']

const quotes = computed(() => [props.result.before.quote, props.result.after.quote])
const fields = computed(() =>
  FIELDS.map(([label, read]) => {
    const [before, after] = quotes.value.map((q) => read(q) || '-')
    return { label, before, after, changed: before !== after }
  }).filter((row) => row.changed || row.before !== '-')
)
function cellsOf(item) {
  if (!item) return null
  const per = perUnit(item.pricing) || item.unit
  const low = item.min_cai_hundredths ? `最低 ${item.min_cai_hundredths / 100} 才` : ''
  const weight = item.pricing === 'WEIGHT' ? `${item.weight_grams / 1000} 公斤` : ''
  return {
    name: item.name,
    detail: [item.spec, sizeText(item), weight, low].filter(Boolean).join('　'),
    numbers: [`${price(item.unit_price_cents)}${per ? `/${per}` : ''}`, `${quantity(item.quantity_hundredths)} ${item.unit}`.trim(), money(item.amount)],
  }
}
const items = computed(() =>
  props.result.items.map((pair, i) => {
    const before = cellsOf(quotes.value[0].items[pair.before])
    const after = cellsOf(quotes.value[1].items[pair.after])
    const both = before && after
    const name = !both || before.name !== after.name || before.detail !== after.detail
    const numbers = [0, 1, 2].map((n) => !both || before.numbers[n] !== after.numbers[n])
    return { id: i, sides: [before, after], name, numbers, changed: name || numbers.includes(true) }
  })
)
const sums = computed(() =>
  TOTALS.map(([label, read]) => {
    const [before, after] = quotes.value.map(read)
    return { label, before, after, changed: before !== after }
  })
)
const shownFields = computed(() => fields.value.filter((row) => row.changed || !onlyChanged.value))
const shownItems = computed(() => items.value.filter((row) => row.changed || !onlyChanged.value))
const same = computed(() => ![...fields.value, ...items.value, ...sums.value].some((row) => row.changed))
const gap = computed(() => quotes.value[1].total - quotes.value[0].total)
</script>

<template>
  <BaseFormDialog :open="open" :title="`版本比對 ${number}`" width="1120px" hide-confirm cancel-text="關閉" @update:open="emit('update:open', $event)">
    <template v-if="result">
      <div class="mb-3 flex items-center justify-between text-sm">
        <span class="text-muted-foreground">{{ same ? '兩版內容相同' : '有改到的欄位以底色標示' }}</span>
        <BaseCheckbox v-model="onlyChanged" label="只看有改的" />
      </div>
      <div class="overflow-hidden rounded-md border border-border">
        <table v-if="isMobile" class="compare stacked">
          <colgroup><col style="width: 80px" /><col /><col /></colgroup>
          <thead>
            <tr>
              <th />
              <th v-for="(version, i) in [result.before, result.after]" :key="i" scope="col">
                {{ i ? '新版' : '舊版' }}<span class="block text-xs font-normal text-muted-foreground tabular-nums">{{ localTime(version.time) }}<br />{{ version.staff_name }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in shownFields" :key="row.label">
              <th scope="row" class="label">{{ row.label }}</th>
              <td v-for="key in ['before', 'after']" :key="key" class="break-words whitespace-pre-line" :class="{ changed: row.changed }">{{ row[key] }}</td>
            </tr>
          </tbody>
          <tbody v-for="row in shownItems" :key="row.id">
            <tr>
              <th colspan="3" scope="rowgroup">{{ (row.sides[1] ?? row.sides[0]).name }}<span v-if="!row.sides[0]" class="tag">新增</span><span v-if="!row.sides[1]" class="tag">已刪除</span></th>
            </tr>
            <tr v-if="row.name && row.sides[0] && row.sides[1]">
              <th scope="row" class="label">品名規格</th>
              <td v-for="(cells, i) in row.sides" :key="i" class="changed break-words">{{ cells.name }}<span class="block text-xs text-muted-foreground">{{ cells.detail }}</span></td>
            </tr>
            <tr v-for="(label, n) in ITEM_HEAD.slice(1)" :key="label">
              <th scope="row" class="label">{{ label }}</th>
              <td v-for="(cells, i) in row.sides" :key="i" class="tabular-nums" :class="{ changed: row.numbers[n] }">{{ cells ? cells.numbers[n] : '-' }}</td>
            </tr>
          </tbody>
          <tbody>
            <tr><th colspan="3" scope="rowgroup">合計</th></tr>
            <tr v-for="row in sums" :key="row.label" :class="{ 'font-semibold': row.label === '總計' }">
              <th scope="row" class="label">{{ row.label }}</th>
              <td v-for="key in ['before', 'after']" :key="key" class="tabular-nums" :class="{ changed: row.changed }">{{ money(row[key]) }}</td>
            </tr>
          </tbody>
        </table>
        <table v-else class="compare">
          <colgroup>
            <template v-for="side in 2" :key="side"><col style="width: 21%" /><col style="width: 10%" /><col style="width: 8%" /><col style="width: 11%" /></template>
          </colgroup>
          <thead>
            <tr>
              <th v-for="(version, i) in [result.before, result.after]" :key="i" colspan="4" scope="colgroup" :class="{ side: i === 1 }">
                {{ i ? '新版' : '舊版' }}<span class="ml-3 font-normal text-muted-foreground tabular-nums">{{ localTime(version.time) }}<span class="ml-3">{{ version.staff_name }}</span></span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in shownFields" :key="row.label">
              <template v-for="key in ['before', 'after']" :key="key">
                <th scope="row" class="label" :class="{ side: key === 'after' }">{{ row.label }}</th>
                <td colspan="3" class="break-words whitespace-pre-line" :class="{ changed: row.changed }">{{ row[key] }}</td>
              </template>
            </tr>
          </tbody>
          <tbody>
            <tr>
              <template v-for="side in 2" :key="side">
                <th v-for="(label, i) in ITEM_HEAD" :key="label" scope="col" :class="[i ? 'text-right' : '', { side: side === 2 && !i }]">{{ label }}</th>
              </template>
            </tr>
            <tr v-for="row in shownItems" :key="row.id">
              <template v-for="(cells, i) in row.sides" :key="i">
                <template v-if="cells">
                  <td :class="{ side: i === 1, changed: row.name }">
                    <span class="font-medium">{{ cells.name }}</span><span v-if="!row.sides[0]" class="tag">新增</span>
                    <span v-if="cells.detail" class="block text-xs text-muted-foreground">{{ cells.detail }}</span>
                  </td>
                  <td v-for="(text, n) in cells.numbers" :key="n" class="text-right tabular-nums" :class="{ changed: row.numbers[n] }">{{ text }}</td>
                </template>
                <td v-else colspan="4" class="empty" :class="{ side: i === 1 }">{{ i ? '已刪除' : '無此品項' }}</td>
              </template>
            </tr>
            <tr v-if="!shownItems.length"><td colspan="8" class="empty">品項沒有異動</td></tr>
          </tbody>
          <tbody>
            <tr v-for="row in sums" :key="row.label" :class="{ 'font-semibold': row.label === '總計' }">
              <template v-for="key in ['before', 'after']" :key="key">
                <td colspan="3" class="text-right" :class="{ side: key === 'after' }">
                  <span v-if="key === 'after' && row.label === '總計' && gap" class="mr-3 font-normal text-muted-foreground tabular-nums">{{ gap > 0 ? '增加' : '減少' }} {{ money(Math.abs(gap)) }}</span>{{ row.label }}
                </td>
                <td class="text-right tabular-nums" :class="{ changed: row.changed }">{{ money(row[key]) }}</td>
              </template>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </BaseFormDialog>
</template>

<style scoped>
.compare {
  width: 100%;
  font-size: var(--text-sm);
  table-layout: fixed;
  border-spacing: 0;
  border-collapse: separate;
}
.compare th,
.compare td {
  padding: 6px 12px;
  vertical-align: middle;
  border-bottom: 1px solid var(--row-line);
}
.compare th {
  font-weight: 600;
  background: var(--table-head);
}
.compare th:not(.text-right) {
  text-align: left;
}
.compare .label {
  font-weight: 400;
  color: var(--muted-foreground);
  background: var(--card);
}
.compare .side {
  border-left: 1px solid var(--input);
}
.compare tbody:last-child tr:last-child td {
  border-bottom: 0;
}
.compare.stacked th,
.compare.stacked td {
  padding: 6px 8px;
}
.compare .changed {
  background: color-mix(in srgb, var(--tag-warning) 60%, var(--card));
}
.compare .empty {
  color: var(--muted-foreground);
  text-align: center;
  background: var(--row-hover);
}
.tag {
  padding: 1px 6px;
  margin-left: 8px;
  font-size: var(--text-xs);
  border: 1px solid var(--input);
  border-radius: var(--radius-sm);
}
</style>
