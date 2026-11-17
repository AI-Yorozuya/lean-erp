<script setup>
import brandMark from '@/assets/brand/mark.svg'

defineProps({
  text: { type: String, default: '載入中…' },
})
</script>

<template>
  <div class="flex min-h-40 flex-1 flex-col items-center justify-center gap-4">
    <div class="relative flex size-16 items-center justify-center">
      <div class="border-muted border-t-primary absolute inset-0 animate-spin rounded-full border-2"></div>
      <img :src="brandMark" alt="" class="size-8 animate-pulse dark:invert" />
    </div>
    <p class="text-muted-foreground text-sm">{{ text }}</p>
  </div>
</template>
