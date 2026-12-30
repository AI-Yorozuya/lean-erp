<script setup>
import { computed } from 'vue'
import { ChevronLeft, ChevronRight } from '@lucide/vue'
import { cn } from '@/lib/utils'

const props = defineProps({
  page: { type: Number, required: true },
  pageSize: { type: Number, default: 20 },
  total: { type: Number, required: true },
  class: String
})
const emit = defineEmits(['update:page'])

const totalPages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)))
const visiblePages = computed(() => {
  const total = totalPages.value
  const cur = props.page
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  if (cur <= 4) return [1, 2, 3, 4, 5, '…', total]
  if (cur >= total - 3) return [1, '…', total - 4, total - 3, total - 2, total - 1, total]
  return [1, '…', cur - 1, cur, cur + 1, '…', total]
})
const go = (p) => typeof p === 'number' && p !== props.page && p >= 1 && p <= totalPages.value && emit('update:page', p)
const btn =
  'state-layer relative flex size-10 md:h-7 md:w-auto md:min-w-7 cursor-pointer items-center justify-center rounded px-2 text-sm disabled:cursor-not-allowed disabled:opacity-40'
</script>

<template>
  <nav :class="cn('mt-[13px] flex justify-center', $props.class)" aria-label="分頁">
    <div class="flex items-center md:gap-1">
      <button v-ripple type="button" :class="btn" :disabled="page <= 1" aria-label="上一頁" @click="go(page - 1)">
        <ChevronLeft class="size-4" />
      </button>
      <template v-for="(p, i) in visiblePages" :key="i">
        <span v-if="p === '…'" class="flex h-7 w-5 items-center md:w-7 justify-center text-sm text-muted-foreground">…</span>
        <button
          v-else
          v-ripple
          type="button"
          :class="[btn, p === page ? 'font-bold text-foreground underline underline-offset-4' : 'text-muted-foreground']"
          :aria-current="p === page ? 'page' : undefined"
          @click="go(p)"
        >
          {{ p }}
        </button>
      </template>
      <button v-ripple type="button" :class="btn" :disabled="page >= totalPages" aria-label="下一頁" @click="go(page + 1)">
        <ChevronRight class="size-4" />
      </button>
    </div>
  </nav>
</template>
