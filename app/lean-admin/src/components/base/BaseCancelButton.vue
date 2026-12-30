<script setup>
import { Button } from '@/components/ui/button'

defineProps({ disabled: Boolean })
defineEmits(['click'])
</script>

<template>
  <Button variant="outline" class="h-control w-btn" :disabled="disabled" @click="$emit('click')">
    <slot>取消</slot>
  </Button>
</template>
