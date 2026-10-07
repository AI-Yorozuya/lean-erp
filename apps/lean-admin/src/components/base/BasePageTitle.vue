<script setup>
// 列表頁的標題：「員工列表 | 2026年10月06日 | 星期二」（照 top-admin BasePageTitle）
import { cn } from '@/lib/utils'

defineProps({
  title: { type: String, required: true },
  showDate: { type: Boolean, default: true },
  class: String,
})

const today = new Intl.DateTimeFormat('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' })
  .formatToParts(new Date())
  .reduce((s, p) => s + (p.type === 'literal' ? '' : p.value + ({ year: '年', month: '月', day: '日' }[p.type] ?? '')), '')
const weekday = new Intl.DateTimeFormat('zh-TW', { weekday: 'long' }).format(new Date())
</script>

<template>
  <div :class="cn('flex h-[var(--height-row)] items-center gap-3 text-2xl font-bold', $props.class)">
    <h1 class="tracking-tight">{{ title }}</h1>
    <template v-if="showDate">
      <span>|</span>
      <span>{{ today }} | {{ weekday }}</span>
    </template>
    <slot />
  </div>
</template>
