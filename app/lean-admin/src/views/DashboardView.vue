<script setup>
// 畫面：儀表板
import { BasePageTitle } from '@/components/base'
</script>

<template>
  <div>
    <BasePageTitle title="儀表板" />

    <div class="md:mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div v-for="n in 4" :key="n" class="h-28 rounded-lg border border-dashed border-border bg-card/60" />
    </div>
    <div class="mt-4 flex h-72 items-center justify-center rounded-lg border border-dashed border-border bg-card/60 text-sm text-muted-foreground">
      還沒有內容
    </div>
  </div>
</template>
