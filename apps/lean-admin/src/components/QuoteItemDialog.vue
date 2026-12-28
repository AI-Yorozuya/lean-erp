<script setup>
// 畫面：報價單品項對話框
import { computed, nextTick, ref, watch } from 'vue'
import { createItem } from '@/api'
import { Button } from '@/components/ui/button'
import { BaseCancelButton, BaseConfirmButton, BaseFormDialog, BaseFormGrid, BaseFormItem, BaseInput, BaseSelect } from '@/components/base'
import ItemNameInput from '@/components/ItemNameInput.vue'
import { useLastPrices } from '@/composables/useLastPrices'
import { day, money, num } from '@/lib/format'
import { PRICING, lineOf, perText, perUnit, pieceText, rateLabel } from '@/lib/pricing'
import { fromCents, price, toCents } from '@/lib/quote'
import { blankItem, itemErrors, itemPayload } from '@/lib/quoteItem'
import { toast } from '@/lib/toast'

const props = defineProps({
  open: Boolean,
  editing: Boolean,
  item: { type: Object, default: null },
  customerId: { type: Number, default: null },
  taxIncluded: Boolean,
  caiMm2: { type: Number, required: true },
})
const emit = defineEmits(['update:open', 'save', 'close-auto-focus'])

const draft = ref(blankItem())
const errors = ref({})
const keeping = ref(false)
const fields = ref(null)
function start(item) {
  draft.value = { ...blankItem(), ...item }
  errors.value = {}
}
watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return
    start(props.item)
    if (props.item) focus('.numbers input')
  },
)

const payload = computed(() => itemPayload(draft.value))
const line = computed(() => lineOf(payload.value, props.caiMm2))
const lastPrices = useLastPrices(
  computed(() => ({ customer_id: props.customerId, items: [draft.value] })),
  computed(() => props.open),
)
const last = computed(() => lastPrices.value[draft.value.item_id])
const sameTax = computed(() => last.value?.tax_included === props.taxIncluded)
const lastText = computed(() => {
  const l = last.value
  if (!l) return ''
  const tax = sameTax.value ? '' : l.tax_included ? '（含稅）' : '（未稅）'
  return `上次報這個客戶 ${price(l.unit_price_cents)} 元${perText(l.pricing)}${tax}，${num(l.quantity_hundredths / 100)} ${l.unit}，${day(l.quote_date)}`
})
const canUseLast = computed(() => sameTax.value && last.value.pricing === draft.value.pricing && toCents(draft.value.unit_price) !== last.value.unit_price_cents)

async function focus(selector) {
  await nextTick()
  const input = fields.value?.querySelector(selector)
  input?.focus()
  input?.select()
}
function rename(name) {
  draft.value.name = name
  draft.value.item_id = 0
}
function pick({ id, name, spec, pricing, min_cai_hundredths, unit, unit_price_cents }) {
  const unit_price = unit_price_cents && !props.taxIncluded ? fromCents(unit_price_cents) : ''
  Object.assign(draft.value, { item_id: id, name, spec, pricing, min_cai_hundredths, unit, unit_price })
  errors.value = {}
  focus('.numbers input')
}
async function keep() {
  const { name, spec, pricing, min_cai_hundredths, unit, unit_price_cents } = payload.value
  keeping.value = true
  try {
    const known = props.taxIncluded ? 0 : unit_price_cents ?? 0
    const created = await createItem({ code: '', name, spec, category: '', pricing, min_cai_hundredths, unit, unit_price_cents: known })
    if (payload.value.name === name) draft.value.item_id = created.id
    toast('已存成品項', 'success', 2500)
  } catch (err) {
    toast(err.response?.data?.detail || '沒有成功，稍後再試一次')
  } finally {
    keeping.value = false
  }
}
function save(again = false) {
  errors.value = itemErrors(payload.value)
  if (Object.keys(errors.value).length) return
  emit('save', { ...draft.value })
  if (!again) return emit('update:open', false)
  start(null)
  focus('input')
}
</script>

<template>
  <BaseFormDialog :open="open" :title="editing ? '編輯品項' : '新增品項'" width="820px" @update:open="emit('update:open', $event)" @confirm="save()" @close-auto-focus="emit('close-auto-focus', $event)">
    <div ref="fields" class="grid gap-x-12 sm:grid-cols-2">
      <BaseFormGrid label-width="68px" class="content-start">
        <BaseFormItem label="品名" required :error="errors.name">
          <ItemNameInput :model-value="draft.name" placeholder="搜尋品名、料號，或直接打" maxlength="100" :error="!!errors.name" @update:model-value="rename" @select="pick" />
        </BaseFormItem>
        <BaseFormItem label="規格"><BaseInput v-model="draft.spec" placeholder="例：5mm、鋁本色" maxlength="200" autocomplete="off" /></BaseFormItem>
        <BaseFormItem label="計價方式"><BaseSelect v-model="draft.pricing" :options="PRICING" /></BaseFormItem>
        <BaseFormItem label="單位"><BaseInput v-model="draft.unit" placeholder="例：個、組、片" maxlength="10" autocomplete="off" /></BaseFormItem>
      </BaseFormGrid>
      <BaseFormGrid label-width="68px" class="numbers relative content-start sm:before:absolute sm:before:inset-y-0 sm:before:-left-6 sm:before:border-l sm:before:border-border">
        <template v-if="draft.pricing === 'AREA'">
          <BaseFormItem label="寬" required :error="errors.width">
            <BaseInput v-model="draft.width" inputmode="numeric" autocomplete="off" :error="!!errors.width"><template #append>公厘</template></BaseInput>
          </BaseFormItem>
          <BaseFormItem label="高" required :error="errors.height">
            <BaseInput v-model="draft.height" inputmode="numeric" autocomplete="off" :error="!!errors.height"><template #append>公厘</template></BaseInput>
          </BaseFormItem>
        </template>
        <BaseFormItem v-else-if="draft.pricing === 'LENGTH'" label="長" required :error="errors.length">
          <BaseInput v-model="draft.length" inputmode="numeric" autocomplete="off" :error="!!errors.length"><template #append>公厘</template></BaseInput>
        </BaseFormItem>
        <BaseFormItem v-else-if="draft.pricing === 'WEIGHT'" label="單件重量" required :error="errors.weight">
          <BaseInput v-model="draft.weight" inputmode="decimal" autocomplete="off" :error="!!errors.weight"><template #append>公斤</template></BaseInput>
        </BaseFormItem>
        <BaseFormItem label="數量" required :error="errors.quantity">
          <BaseInput v-model="draft.quantity" inputmode="decimal" autocomplete="off" :error="!!errors.quantity"><template v-if="draft.unit.trim()" #append>{{ draft.unit }}</template></BaseInput>
        </BaseFormItem>
        <BaseFormItem :label="rateLabel(draft.pricing)" required :error="errors.unit_price">
          <BaseInput v-model="draft.unit_price" inputmode="decimal" autocomplete="off" :error="!!errors.unit_price">
            <template v-if="perUnit(draft.pricing)" #append>{{ perUnit(draft.pricing) }}</template>
          </BaseInput>
        </BaseFormItem>
      </BaseFormGrid>
    </div>
    <p v-if="lastText" class="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
      {{ lastText }}
      <Button v-if="canUseLast" type="button" variant="outline" size="xs" @click="draft.unit_price = fromCents(last.unit_price_cents)">帶入</Button>
    </p>
    <div class="flex min-h-[52px] items-center justify-between gap-4 border-t border-border pt-4 text-sm">
      <span class="text-muted-foreground tabular-nums">{{ line && draft.pricing !== 'COUNT' ? pieceText(payload, line) : '' }}</span>
      <span class="flex shrink-0 items-baseline gap-3 font-semibold">金額<span class="text-lg tabular-nums" data-testid="amount">{{ money(line?.amount) || '-' }}</span></span>
    </div>
    <template #footer>
      <Button v-if="!draft.item_id && draft.name.trim()" type="button" variant="outline" class="mr-auto h-control w-btn" :disabled="keeping" @click="keep">存成品項</Button>
      <BaseCancelButton @click="emit('update:open', false)">取消</BaseCancelButton>
      <Button v-if="!editing" type="button" variant="outline" class="h-control" @click="save(true)">加入，再加一項</Button>
      <BaseConfirmButton @click="save()">{{ editing ? '確定' : '加入' }}</BaseConfirmButton>
    </template>
  </BaseFormDialog>
</template>
