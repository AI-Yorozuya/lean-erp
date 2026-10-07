<script setup>
// 儀表板（首頁）：一開始是空的。系統長出來之後，把每天要看的數字、圖表放進來
// （例如報價系統的老闆首頁換成銷售分析）。
import { BasePageTitle } from '@/components/base'
</script>

<template>
  <div>
    <BasePageTitle title="儀表板" />

    <div class="mt-xs grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div v-for="n in 4" :key="n" class="h-28 rounded-lg border border-dashed border-border bg-card/60" />
    </div>
    <div class="mt-4 flex h-72 items-center justify-center rounded-lg border border-dashed border-border bg-card/60 text-sm text-muted-foreground">
      還沒有內容
    </div>
  </div>
</template>
