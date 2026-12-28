<script setup>
import { cn } from '@/lib/utils'

defineProps({ class: String })
</script>

<template>
  <div :class="cn('card-surface mt-3 p-card', $props.class)">
    <slot />
  </div>
</template>
