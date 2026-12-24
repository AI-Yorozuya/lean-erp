<script setup>
import { Button } from '@/components/ui/button'

defineProps({
  disabled: Boolean,
  loading: Boolean,
  variant: { type: String, default: 'default' }
})
defineEmits(['click'])
</script>

<template>
  <Button
    class="h-control w-btn"
    :variant="variant === 'danger' ? 'destructive' : 'default'"
    :disabled="disabled"
    :loading="loading"
    @click="$emit('click')"
  >
    <slot>確定</slot>
  </Button>
</template>
