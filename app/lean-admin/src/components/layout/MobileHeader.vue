<script setup>
import { RouterLink } from 'vue-router'
import ConnectionStatus from '@/components/ConnectionStatus.vue'
import brandIcon from '@/assets/brand/app-icon.svg'

defineProps({ title: { type: String, default: '' } })
</script>

<template>
  <header class="mobile-header flex shrink-0 items-center gap-3 border-b border-border bg-card px-4">
    <RouterLink v-ripple to="/" aria-label="首頁" class="state-layer relative -ml-2 inline-flex size-11 items-center justify-center">
      <img :src="brandIcon" alt="" class="size-7" />
    </RouterLink>
    <h1 class="min-w-0 flex-1 truncate text-base font-semibold">{{ title }}</h1>
    <ConnectionStatus />
  </header>
</template>

<style scoped>
.mobile-header {
  height: calc(56px + var(--safe-top));
  padding-top: var(--safe-top);
}
</style>
