<script setup>
import { Loader2 } from '@lucide/vue'
import { Button } from '@/components/ui/button'

defineProps({
  disabled: Boolean,
  loading: Boolean,
  variant: { type: String, default: 'default' }, // 'default' | 'danger'
})
defineEmits(['click'])
</script>

<template>
  <Button
    class="h-control w-btn"
    :variant="variant === 'danger' ? 'destructive' : 'default'"
    :disabled="disabled || loading"
    @click="$emit('click')"
  >
    <Loader2 v-if="loading" class="size-4 animate-spin" />
    <slot>確定</slot>
  </Button>
</template>
