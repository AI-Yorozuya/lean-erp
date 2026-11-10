<script setup>
// 搜尋框（.agents/skills/engineering-craft/畫面心法.md 瀏覽與篩選第 3 條）：
//   打字停 300ms 自己查、按 Enter 立刻查、按 ✕ 清掉馬上回到全部。沒有搜尋鈕；左邊的放大鏡只是記號，不能按。
//   注音、倉頡還在選字時不查，選完字才算打了字（不然會拿「ㄨㄤ」去查）。
// 用法不變：<BaseSearchInput v-model="query.q" placeholder="名字或帳號" @search="onSearch" />
import { onBeforeUnmount } from 'vue'
import { Search, X } from '@lucide/vue'
import { cn } from '@/lib/utils'

const props = defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: '搜尋' },
  name: { type: String, default: 'q' },
  delay: { type: Number, default: 300 }, // 停多久才查（毫秒）
  class: String,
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
  if (composing || e.isComposing) return // 這個 Enter 是在選字，不是要查
  fire(e.target.value)
}
function clear() {
  emit('update:modelValue', '')
  fire('')
}
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div :class="cn('relative w-72', props.class)" role="search">
    <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
    <input
      type="search"
      :name="name"
      :value="modelValue"
      :placeholder="placeholder"
      autocomplete="off"
      class="h-control w-full rounded-md border border-input bg-card pr-8 pl-9 text-base text-foreground transition-colors placeholder:text-muted-foreground/70 focus:border-ring focus:outline-none sm:text-sm [&::-webkit-search-cancel-button]:hidden"
      @input="onInput"
      @compositionstart="composing = true"
      @compositionend="onCompositionEnd"
      @keydown.enter.prevent="onEnter"
    />
    <button
      v-if="modelValue"
      type="button"
      tabindex="-1"
      aria-label="清除"
      class="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
      @mousedown.prevent="clear"
    >
      <X class="size-3.5" />
    </button>
  </div>
</template>
