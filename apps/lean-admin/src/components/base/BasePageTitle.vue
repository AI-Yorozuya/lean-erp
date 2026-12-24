<script setup>
import { cn } from '@/lib/utils'

defineProps({
  title: { type: String, required: true },
  class: String
})
</script>

<template>
  <div :class="cn('flex h-[var(--height-row)] items-center gap-3 text-2xl font-bold', $props.class)">
    <h1 class="tracking-tight">{{ title }}</h1>
    <slot />
  </div>
</template>
