<script setup>
import { cn } from '@/lib/utils'

defineProps({ class: String })
</script>

<template>
  <div :class="cn('card-surface p-card md:mt-3', $props.class)">
    <slot />
  </div>
</template>
