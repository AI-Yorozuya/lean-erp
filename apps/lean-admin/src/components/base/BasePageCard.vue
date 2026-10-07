<script setup>
import { cn } from '@/lib/utils'

defineProps({ class: String })
</script>

<template>
  <div :class="cn('surface mt-xs p-card', $props.class)">
    <slot />
  </div>
</template>
