<script setup>
import { cn } from '@/lib/utils'

defineProps({
  title: { type: String, required: true },
  class: String
})
</script>

<template>
  <div :class="cn('flex max-md:hidden min-h-7 items-center gap-3 text-xl font-bold', $props.class)">
    <h1 class="tracking-tight">{{ title }}</h1>
    <slot />
  </div>
</template>
