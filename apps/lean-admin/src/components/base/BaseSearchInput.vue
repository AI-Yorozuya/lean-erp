<script setup>
// 搜尋框：照 ns-erp ns-admin 的 el-input＋#append 搜尋鈕——輸入框右邊接一個實心的放大鏡鈕。
// Enter 或按鈕就搜；按 ✕ 清掉也馬上搜一次（回到全部）。
import { Search, X } from '@lucide/vue'
import { cn } from '@/lib/utils'

const props = defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: '搜尋' },
  name: { type: String, default: 'q' },
  class: String,
})
const emit = defineEmits(['update:modelValue', 'search'])
function clear() {
  emit('update:modelValue', '')
  emit('search', '')
}
</script>

<template>
  <div :class="cn('flex w-72 items-stretch', props.class)" role="search">
    <div class="relative min-w-0 flex-1">
      <input
        type="search"
        :name="name"
        :value="modelValue"
        :placeholder="placeholder"
        autocomplete="off"
        class="h-control w-full rounded-l-md border border-r-0 border-input bg-card px-3 pr-8 text-base text-foreground transition-colors placeholder:text-muted-foreground/70 focus:border-ring focus:outline-none sm:text-sm [&::-webkit-search-cancel-button]:hidden"
        @input="emit('update:modelValue', $event.target.value)"
        @keydown.enter.prevent="emit('search', modelValue)"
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
    <button
      type="button"
      aria-label="搜尋"
      title="搜尋"
      class="flex h-control w-10 shrink-0 cursor-pointer items-center justify-center rounded-r-md bg-primary text-primary-foreground transition-colors hover:bg-primary/85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      @click="emit('search', modelValue)"
    >
      <Search class="size-4" />
    </button>
  </div>
</template>
