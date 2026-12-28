<script setup>
import { onBeforeUnmount } from 'vue'
import { Search, X } from '@lucide/vue'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

const props = defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: '搜尋' },
  label: { type: String, default: undefined },
  name: { type: String, default: 'q' },
  delay: { type: Number, default: 300 },
  class: String
})
const emit = defineEmits(['update:modelValue', 'search'])

let timer = null
let composing = false

function fire(value) {
  clearTimeout(timer)
  timer = null
  emit('search', value)
}
function schedule(value) {
  clearTimeout(timer)
  timer = setTimeout(() => fire(value), props.delay)
}
function onInput(e) {
  emit('update:modelValue', e.target.value)
  if (!composing) schedule(e.target.value)
}
function onCompositionEnd(e) {
  composing = false
  emit('update:modelValue', e.target.value)
  schedule(e.target.value)
}
function onEnter(e) {
  if (composing || e.isComposing) return
  fire(e.target.value)
}
function clear() {
  emit('update:modelValue', '')
  fire('')
}
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div :class="cn('relative w-80', props.class)" role="search">
    <input
      type="search"
      :name="name"
      :value="modelValue"
      :placeholder="placeholder"
      :aria-label="label"
      autocomplete="off"
      class="h-control w-full rounded-md border border-input bg-card pr-[72px] pl-3 sm:pr-[118px] text-base text-foreground transition-colors placeholder:text-muted-foreground/70 focus:border-ring focus:outline-none sm:text-sm [&::-webkit-search-cancel-button]:hidden"
      @input="onInput"
      @compositionstart="composing = true"
      @compositionend="onCompositionEnd"
      @keydown.enter.prevent="onEnter"
    />
    <button
      v-if="modelValue"
      v-ripple
      type="button"
      tabindex="-1"
      aria-label="清除"
      class="state-layer absolute top-1/2 right-[46px] -translate-y-1/2 sm:right-[92px] cursor-pointer rounded-full p-1 text-muted-foreground"
      @mousedown.prevent="clear"
    >
      <X class="size-3.5" />
    </button>
    <Button type="button" aria-label="搜尋" class="absolute inset-y-0 right-0 h-control w-10 rounded-l-none sm:w-[86px]" @click="fire(modelValue)">
      <Search class="size-4" /><span class="hidden sm:inline">搜尋</span>
    </Button>
  </div>
</template>
