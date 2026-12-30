<script setup>
import { Button } from '@/components/ui/button'

defineProps({
  icon: { type: [Object, Function], required: true },
  label: { type: String, required: true },
  title: { type: String, default: '' },
  danger: Boolean,
  compact: Boolean,
})
</script>

<template>
  <Button
    variant="ghost"
    size="icon"
    :class="[compact ? 'size-7.5' : 'hit-44 size-8', 'max-md:size-10', danger && 'text-destructive']"
    :title="title || label"
    :aria-label="label"
  >
    <component :is="icon" class="size-4" />
  </Button>
</template>
