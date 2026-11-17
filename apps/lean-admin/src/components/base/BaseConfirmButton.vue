<script setup>
import { Button } from '@/components/ui/button'

defineProps({
  disabled: Boolean,
  loading: Boolean,
  loadingText: { type: String, default: '送出中…' },
  variant: { type: String, default: 'default' },
})
defineEmits(['click'])
</script>

<template>
  <Button
    class="h-control w-btn"
    :variant="variant === 'danger' ? 'destructive' : 'default'"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
    @click="$emit('click')"
  >
    <template v-if="loading">{{ loadingText }}</template>
    <slot v-else>確定</slot>
  </Button>
</template>
