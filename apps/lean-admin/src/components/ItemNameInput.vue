<script setup>
// 畫面：選品項對話框
import { computed, nextTick, onUnmounted, ref } from 'vue'
import { Search } from '@lucide/vue'
import { AutocompleteAnchor, AutocompleteContent, AutocompleteInput, AutocompleteItem, AutocompletePortal, AutocompleteRoot } from 'reka-ui'
import { listItemCategories, listItems } from '@/api'
import { BaseInput, BaseSelect } from '@/components/base'
import PickerDialog from '@/components/PickerDialog.vue'
import { perText } from '@/lib/pricing'
import { price } from '@/lib/quote'

defineOptions({ inheritAttrs: false })
const props = defineProps({ modelValue: { type: String, default: '' }, pickLabel: { type: String, default: '挑品項' }, picked: Boolean, disabled: Boolean, error: Boolean })
const emit = defineEmits(['update:modelValue', 'select'])

const root = ref(null)
const wanted = ref(false)
const list = ref([])
const total = ref(0)
const failed = ref(false)
const loadedFor = ref(null)
const text = computed(() => props.modelValue.trim())
const open = computed(() => wanted.value && (failed.value || list.value.length > 0))

let seq = 0
let timer = null
let composing = false
async function load() {
  const mine = ++seq
  const search = text.value
  try {
    const res = await listItems({ search, page_size: 20 })
    if (mine !== seq) return
    list.value = res.results
    total.value = res.count
    failed.value = false
  } catch {
    if (mine !== seq) return
    list.value = []
    failed.value = true
  }
  loadedFor.value = search
  await nextTick()
  if (open.value) root.value?.highlightFirstItem()
}
function loadSoon() {
  clearTimeout(timer)
  if (!composing) timer = setTimeout(load, 200)
}
onUnmounted(() => clearTimeout(timer))

function type(value) {
  emit('update:modelValue', value)
  wanted.value = true
  loadSoon()
}
function compose(on) {
  composing = on
  loadSoon()
}
function browse() {
  if (text.value || wanted.value) return
  wanted.value = true
  load()
}
function leave() {
  clearTimeout(timer)
  wanted.value = false
}
function pick(event, item) {
  event.preventDefault()
  if (loadedFor.value !== text.value) return
  emit('select', item)
  leave()
}
const columns = [
  { key: 'name', label: '品名', minWidth: '170px' },
  { key: 'code', label: '料號', width: '120px' },
  { key: 'spec', label: '規格', minWidth: '160px' },
  { key: 'category', label: '分類', width: '100px' },
  { key: 'unit_price_cents', label: '單價', width: '154px', align: 'right' },
  { key: 'unit', label: '單位', width: '70px' },
]
const picking = ref(false)
const filters = ref({ category: '' })
const categories = ref([])
async function openPicker() {
  leave()
  filters.value = { category: '' }
  picking.value = true
  categories.value = await listItemCategories().catch(() => [])
}
const categoryOptions = computed(() => [{ value: '', label: '全部分類' }, ...categories.value.map((c) => ({ value: c, label: c }))])
const detail = (item) => [item.code, item.category, item.spec].filter(Boolean).join('・')
</script>

<template>
  <AutocompleteRoot ref="root" :open="open" :model-value="modelValue" :disabled="disabled" ignore-filter class="min-w-0" @update:open="(v) => (wanted = v)">
    <AutocompleteAnchor class="relative">
      <AutocompleteInput as-child>
        <BaseInput
          v-bind="$attrs"
          :class="{ '[&_input]:pr-9': !disabled }"
          :model-value="modelValue"
          :disabled="disabled"
          :error="error"
          autocomplete="off"
          @update:model-value="type"
          @click="browse"
          @blur="leave"
          @compositionstart="compose(true)"
          @compositionend="compose(false)"
        />
      </AutocompleteInput>
      <button
        v-if="!disabled"
        v-ripple
        type="button"
        :aria-label="pickLabel"
        title="搜尋品項"
        class="state-layer absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer rounded-full p-1.5 text-muted-foreground"
        @click="openPicker"
      >
        <Search class="size-4" />
      </button>
    </AutocompleteAnchor>
    <AutocompletePortal>
      <AutocompleteContent
        position="popper"
        align="start"
        :side-offset="4"
        class="z-50 max-h-72 w-80 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
        @mousedown.prevent
      >
        <AutocompleteItem
          v-for="item in list"
          :key="item.id"
          :value="String(item.id)"
          class="cursor-pointer rounded-sm px-2 py-1.5 text-sm data-[highlighted]:bg-accent"
          @select="pick($event, item)"
        >
          <p class="truncate font-medium">{{ item.name }}</p>
          <p v-if="detail(item)" class="truncate text-xs text-muted-foreground">{{ detail(item) }}</p>
        </AutocompleteItem>
        <p v-if="failed" class="px-2 py-2 text-sm text-muted-foreground">品項載入失敗，可以先直接打</p>
        <p v-else-if="total > list.length" class="px-2 py-1.5 text-xs text-muted-foreground">還有 {{ total - list.length }} 個，多打幾個字縮小範圍</p>
      </AutocompleteContent>
    </AutocompletePortal>
  </AutocompleteRoot>
  <PickerDialog
    v-model:open="picking"
    title="選品項"
    search-label="搜尋品項"
    placeholder="品名、料號、規格、分類"
    empty-text="找不到品項"
    :initial-search="picked ? '' : text"
    :columns="columns"
    :fetcher="listItems"
    :filters="filters"
    @select="emit('select', $event)"
  >
    <template v-if="categories.length" #filters>
      <BaseSelect v-model="filters.category" :options="categoryOptions" aria-label="品項分類" class="w-32 shrink-0" />
    </template>
    <template #unit_price_cents="{ row }">
      <span v-if="row.unit_price_cents" class="tabular-nums"><span class="text-muted-foreground">{{ perText(row.pricing) }}</span> {{ price(row.unit_price_cents) }}</span>
      <span v-else class="text-muted-foreground">-</span>
    </template>
  </PickerDialog>
</template>
