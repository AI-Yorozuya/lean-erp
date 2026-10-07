<script setup>
import { Switch } from '@/components/ui/switch'

defineProps({ modelValue: Boolean, label: String, disabled: Boolean })
const emit = defineEmits(['update:modelValue', 'change'])
function set(v) {
  emit('update:modelValue', v)
  emit('change', v)
}
</script>

<template>
  <label class="inline-flex cursor-pointer items-center gap-2" :class="{ 'cursor-not-allowed': disabled }">
    <Switch :model-value="modelValue" :disabled="disabled" @update:model-value="set" />
    <span v-if="label" class="text-sm" :class="disabled ? 'text-muted-foreground' : 'text-foreground'">{{ label }}</span>
  </label>
</template>
