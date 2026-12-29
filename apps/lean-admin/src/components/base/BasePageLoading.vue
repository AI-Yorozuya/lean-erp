<script setup>
defineProps({ failed: { type: String, default: '' } })
</script>

<template>
  <p v-if="failed" class="py-12 text-center text-sm text-muted-foreground" role="alert">{{ failed }}</p>
  <div v-else class="card-surface p-card" role="status">
    <span class="sr-only">載入中</span>
    <div class="grid gap-x-6 gap-y-[18px] md:grid-cols-3" aria-hidden="true">
      <div v-for="n in 6" :key="n" class="flex h-control items-center gap-3"><span class="skeleton w-14 shrink-0" /><span class="skeleton h-9 flex-1" /></div>
    </div>
  </div>
</template>
