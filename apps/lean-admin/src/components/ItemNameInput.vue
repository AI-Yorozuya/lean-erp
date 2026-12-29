<script setup>
import { computed, nextTick, onUnmounted, ref } from 'vue'
import { AutocompleteAnchor, AutocompleteContent, AutocompleteInput, AutocompleteItem, AutocompletePortal, AutocompleteRoot } from 'reka-ui'
import { listItems } from '@/api'
import { BaseInput } from '@/components/base'

defineOptions({ inheritAttrs: false })
const props = defineProps({ modelValue: { type: String, default: '' }, disabled: Boolean, error: Boolean })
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
const detail = (item) => [item.code, item.category, item.spec].filter(Boolean).join('・')
</script>

<template>
  <AutocompleteRoot ref="root" :open="open" :model-value="modelValue" :disabled="disabled" ignore-filter class="w-full min-w-0" @update:open="(v) => (wanted = v)">
    <AutocompleteAnchor class="relative">
      <AutocompleteInput as-child>
        <BaseInput
          v-bind="$attrs"
          :model-value="modelValue"
          :disabled="disabled"
          :error="error"
          clearable
          autocomplete="off"
          @update:model-value="type"
          @click="browse"
          @blur="leave"
          @compositionstart="compose(true)"
          @compositionend="compose(false)"
        />
      </AutocompleteInput>
    </AutocompleteAnchor>
    <AutocompletePortal>
      <AutocompleteContent
        position="popper"
        align="start"
        :side-offset="4"
        class="z-50 max-h-72 w-(--reka-popper-anchor-width) min-w-72 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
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
</template>
